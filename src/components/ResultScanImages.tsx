"use client";

import { useEffect, useState } from "react";
import { readScanImages } from "@/lib/scanImages";

type Props = {
  scanId: string;
  initialImages?: string[];
  labels?: string[];
  fallbackCount?: number;
};

const DEFAULT_LABELS = ["Front", "Left", "Right", "Upper", "Lower"];

export default function ResultsScanImages({
  scanId,
  initialImages = [],
  labels = DEFAULT_LABELS,
  fallbackCount = 5,
}: Props) {
  const [images, setImages] = useState<string[]>(initialImages);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const localImages = readScanImages(scanId);
    if (localImages.length > 0) {
      setImages(localImages);
    } else {
      setImages(initialImages);
    }
    setHydrated(true);
  }, [scanId, initialImages]);

  const slots = Math.max(labels.length, images.length, fallbackCount);

  return (
    <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {Array.from({ length: slots }).map((_, i) => {
        const label = labels[i] ?? `View ${i + 1}`;
        const src = images[i];

        return (
          <div
            key={label}
            className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/60"
          >
            <p className="px-3 py-3 text-[10px] uppercase tracking-widest text-zinc-500">
              {label}
            </p>

            <div className="aspect-[3/4] overflow-hidden bg-zinc-950">
              {hydrated && src ? (
                <img
                  src={src}
                  alt={`${label} capture`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-600">
                  {hydrated ? "—" : "Loading…"}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}