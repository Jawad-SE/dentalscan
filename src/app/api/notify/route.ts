import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { dispatchSmsToClinic } from "@/lib/notifier";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  const unreadOnly = searchParams.get("unreadOnly") === "true";
  const limit = Math.min(Number(searchParams.get("limit") ?? 50), 200);

  if (!userId) {
    return NextResponse.json({ error: "Missing userId" }, { status: 400 });
  }

  const notifications = await prisma.notification.findMany({
    where: { userId, ...(unreadOnly ? { read: false } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return NextResponse.json({ notifications });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      // Legacy shape (from the original starter): a scan transition.
      scanId?: string;
      status?: string;
      // New direct shape:
      userId?: string;
      type?: string;
      title?: string;
      message?: string;
    };

    // Branch 1 — legacy scan-completion trigger.
    if (body.status === "completed" && body.scanId) {
      const scan = await prisma.scan.findUnique({
        where: { id: body.scanId },
        select: { id: true, clinicId: true },
      });
      if (!scan) {
        return NextResponse.json(
          { error: "scan not found" },
          { status: 404 }
        );
      }
      const notif = await prisma.notification.create({
        data: {
          userId: scan.clinicId,
          scanId: scan.id,
          type: "scan_completed",
          title: "Scan completed",
          message: "A patient has just finished a Discovery Scan.",
        },
      });
      void dispatchSmsToClinic({
        toClinicId: scan.clinicId,
        title: notif.title,
        message: notif.message,
        scanId: scan.id,
      });
      return NextResponse.json({ ok: true, notificationId: notif.id });
    }

    // Branch 2 — direct notification creation.
    if (body.userId && body.title && body.message) {
      const notif = await prisma.notification.create({
        data: {
          userId: body.userId,
          type: body.type ?? "system",
          title: body.title,
          message: body.message,
          scanId: null,
        },
      });
      return NextResponse.json({ ok: true, notificationId: notif.id });
    }

    return NextResponse.json(
      { error: "Missing required fields" },
      { status: 400 }
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[/api/notify] POST error", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const { id, read } = (await req.json()) as { id?: string; read?: boolean };
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }
    const updated = await prisma.notification.update({
      where: { id },
      data: {
        read: read ?? true,
        readAt: read === false ? null : new Date(),
      },
    });
    return NextResponse.json({ ok: true, notification: updated });
  } catch (err) {
    // Prisma throws P2025 when the row doesn't exist.
    if ((err as { code?: string })?.code === "P2025") {
      return NextResponse.json(
        { error: "notification not found" },
        { status: 404 }
      );
    }
    // eslint-disable-next-line no-console
    console.error("[/api/notify] PATCH error", err);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
