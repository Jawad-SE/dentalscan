import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, FileText, Shield } from "lucide-react";
import { prisma } from "@/lib/prisma";
import QuickMessageSidebar from "@/components/QuickMessageSidebar";
import ResultsScanImages from "@/components/ResultScanImages";

type Params = { scanId: string };

function parseStoredImages(raw: string): string[] {
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is string =>
        typeof item === "string" &&
        (item.startsWith("data:image/") || item.startsWith("http"))
    );
  } catch {
    return [];
  }
}

export default async function ResultsPage({
  params,
}: {
  params: Params;
}) {
  const scan = await prisma.scan.findUnique({
    where: { id: params.scanId },
    select: {
      id: true,
      status: true,
      images: true,
      createdAt: true,
      patientId: true,
      clinicId: true,
    },
  });

  if (!scan) notFound();

  const storedImages = parseStoredImages(scan.images);

  return (
    <main className="min-h-screen bg-black text-white">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <Link
          href="/"
          className="text-xs uppercase tracking-widest text-zinc-500 hover:text-white"
        >
          ← New scan
        </Link>

        <header className="mt-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 size={28} className="text-emerald-400" />
            <h1 className="text-2xl font-bold">Scan Submitted</h1>
          </div>
          <p className="mt-2 max-w-xl text-sm text-zinc-400">
            Your 5-angle Discovery Scan has been sent to your clinic. A
            clinician will review it and follow up shortly — you'll see their
            reply here and in the message panel.
          </p>
        </header>

        <ResultsScanImages scanId={scan.id} initialImages={storedImages} />

        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          <InfoCard
            icon={<FileText size={18} className="text-blue-400" />}
            title="Clinical summary"
            body="Your clinic is reviewing the images now. Expect a plain-language summary within 24 hours."
          />
          <InfoCard
            icon={<Shield size={18} className="text-emerald-400" />}
            title="HIPAA-compliant"
            body="Your scans are encrypted in transit and at rest. Only authorised clinicians can view them."
          />
        </section>

        <section className="mt-8 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 text-xs text-zinc-400">
          <p>
            <span className="text-zinc-500">Scan ID:</span>{" "}
            <code className="text-zinc-200">{scan.id}</code>
          </p>
          <p className="mt-1">
            <span className="text-zinc-500">Submitted:</span>{" "}
            {new Date(scan.createdAt).toLocaleString()}
          </p>
        </section>
      </div>

      <QuickMessageSidebar scanId={scan.id} sender="patient" />
    </main>
  );
}

function InfoCard({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-zinc-400">{body}</p>
    </div>
  );
}