import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dispatchSmsToClinic } from "@/lib/notifier";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      images?: unknown;
      patientId?: string;
      clinicId?: string;
    };

    const images = Array.isArray(body.images)
      ? body.images.filter((img): img is string => typeof img === "string" && img.startsWith("data:image/"))
      : [];

    if (images.length < 1) {
      return NextResponse.json(
        { error: "images array is required and must contain at least 1 base64 image" },
        { status: 400 }
      );
    }

    const patientId = body.patientId ?? "demo-patient";
    const clinicId = body.clinicId ?? "demo-clinic";

    const scan = await prisma.scan.create({
      data: {
        patientId,
        clinicId,
        status: "completed",
        images: JSON.stringify(images),
      },
      select: { id: true, clinicId: true, patientId: true },
    });

    void triggerScanCompletedNotification(scan.id, scan.clinicId).catch((err) => {
      console.error("[/api/scan] background notify failed", err);
    });

    return NextResponse.json({ ok: true, scanId: scan.id });
  } catch (err) {
    console.error("[/api/scan] POST error", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}

async function triggerScanCompletedNotification(
  scanId: string,
  clinicId: string
) {
  const notif = await prisma.notification.create({
    data: {
      userId: clinicId,
      scanId,
      type: "scan_completed",
      title: "New Discovery Scan uploaded",
      message: "A patient just finished a 5-angle scan. Tap to review.",
    },
    select: { id: true, title: true, message: true },
  });

  const dispatch = await dispatchSmsToClinic({
    toClinicId: clinicId,
    title: notif.title,
    message: notif.message,
    scanId,
  });

  if (dispatch.ok === false) {
    console.warn("[notifier] dispatch failed, will retry later", dispatch.error);
  }
}