"use client";

import React, {
  useState,
  useRef,
  useCallback,
  useEffect,
  useMemo,
} from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import GuidanceOverlay, { StabilityLevel, ViewShape } from "./GuidanceOverlay";
import { stashScanImages } from "@/lib/scanImages";

type ViewDef = {
  label: string;
  instruction: string;
  shape: ViewShape;
};

const VIEWS: ViewDef[] = [
  {
    label: "Front View",
    instruction: "Smile and look straight at the camera.",
    shape: "oval",
  },
  {
    label: "Left View",
    instruction: "Turn your head to the left, mouth slightly open.",
    shape: "oval",
  },
  {
    label: "Right View",
    instruction: "Turn your head to the right, mouth slightly open.",
    shape: "oval",
  },
  {
    label: "Upper Teeth",
    instruction: "Tilt your head back and open wide — align the upper arch.",
    shape: "arch-up",
  },
  {
    label: "Lower Teeth",
    instruction: "Tilt your head down and open wide — align the lower arch.",
    shape: "arch-down",
  },
];

type CameraError = "denied" | "unavailable" | null;

export default function ScanningFlow() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [camReady, setCamReady] = useState(false);
  const [camError, setCamError] = useState<CameraError>(null);
  const [capturedImages, setCapturedImages] = useState<string[]>([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [stability, setStability] = useState<StabilityLevel>(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  /** Monotonic nonce — bumped to trigger a manual retry after a failure. */
  const [retryNonce, setRetryNonce] = useState(0);

  /**
   * Guard against React StrictMode double-invocation of the submit effect.
   * It's reset inside retrySubmit so the user can explicitly try again.
   */
  const submitOnceRef = useRef(false);

  // Initialize camera (idempotent).
  useEffect(() => {
    let cancelled = false;
    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setCamReady(true);
        }
      } catch (err) {
        console.error("Camera access denied / unavailable", err);
        setCamError(
          (err as DOMException)?.name === "NotAllowedError"
            ? "denied"
            : "unavailable",
        );
      }
    }
    startCamera();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleStability = useCallback((level: StabilityLevel) => {
    setStability(level);
  }, []);

  const currentView = VIEWS[currentStep];

  const handleCapture = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const rawWidth = video.videoWidth;
    const rawHeight = video.videoHeight;

    const maxWidth = 720;
    const scale = Math.min(1, maxWidth / rawWidth);

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(rawWidth * scale);
    canvas.height = Math.round(rawHeight * scale);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.7);

    setCapturedImages((prev) => [...prev, dataUrl]);
    setCurrentStep((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (currentStep < VIEWS.length) return;
    if (submitOnceRef.current) return;
    submitOnceRef.current = true;

    let cancelled = false;
    async function submit() {
      setSubmitting(true);
      setSubmitError(null);
      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            images: capturedImages,
            patientId: "demo-patient",
            clinicId: "demo-clinic",
          }),
        });
        if (!res.ok) {
          const detail = await res.text().catch(() => "");
          throw new Error(`Upload failed: ${res.status} ${detail}`.trim());
        }
        const data = (await res.json()) as { scanId: string };
        if (cancelled) return;

        streamRef.current?.getTracks().forEach((t) => t.stop());

        stashScanImages(data.scanId, capturedImages);

        router.push(`/results/${data.scanId}`);
      } catch (err) {
        console.error("Scan submit failed", err);
        if (!cancelled) {
          setSubmitting(false);
          setSubmitError((err as Error).message || "Upload failed");
        }
      }
    }
    submit();
    return () => {
      cancelled = true;
    };

  }, [currentStep, retryNonce]);

  const retrySubmit = useCallback(() => {
    submitOnceRef.current = false;
    setSubmitError(null);
    setRetryNonce((n) => n + 1);
  }, []);

  const captureDisabled = !camReady || stability < 2 || submitting;

  const overlayShape = useMemo(
    () => currentView?.shape ?? "oval",
    [currentView?.shape],
  );

  return (
    <div className="flex min-h-screen flex-col items-center bg-black text-white">
      {/* Header */}
      <div className="flex w-full justify-between border-b border-zinc-800 bg-zinc-900 p-4">
        <h1 className="font-bold text-blue-400">DentalScan AI</h1>
        <span className="text-xs text-zinc-500">
          Step {Math.min(currentStep + 1, VIEWS.length)}/{VIEWS.length}
        </span>
      </div>

      {/* Main Viewport */}
      <div className="relative flex aspect-[3/4] w-full max-w-md items-center justify-center overflow-hidden bg-zinc-950">
        {currentStep < VIEWS.length ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />

            {camError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 p-6 text-center">
                <p className="text-sm font-medium text-red-400">
                  {camError === "denied"
                    ? "Camera permission was blocked."
                    : "We can't reach your camera."}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Enable camera access in your browser settings and reload.
                </p>
              </div>
            )}

            {camReady && !camError && (
              <GuidanceOverlay
                videoRef={videoRef}
                shape={overlayShape}
                onStabilityChange={handleStability}
                hint={stability === 2 ? "Hold · capture ready" : undefined}
              />
            )}

            {/* Instruction band */}
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black via-black/60 to-transparent p-6 pt-12 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-300">
                {currentView.label}
              </p>
              <p className="mt-1 text-sm font-medium">
                {currentView.instruction}
              </p>
            </div>
          </>
        ) : (
          <div className="p-10 text-center">
            {submitting ? (
              <>
                <Loader2
                  size={48}
                  className="mx-auto mb-4 animate-spin text-blue-400"
                />
                <h2 className="text-xl font-bold">Uploading your scan…</h2>
                <p className="mt-2 text-zinc-400">
                  Notifying your clinic — this only takes a moment.
                </p>
              </>
            ) : submitError ? (
              <>
                <h2 className="text-xl font-bold text-red-400">
                  Upload failed
                </h2>
                <p className="mt-2 text-xs text-zinc-400">{submitError}</p>
                <button
                  onClick={retrySubmit}
                  className="mt-4 rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-400"
                >
                  Try again
                </button>
              </>
            ) : (
              <>
                <CheckCircle2
                  size={48}
                  className="mx-auto mb-4 text-green-500"
                />
                <h2 className="text-xl font-bold">Scan Complete</h2>
                <p className="mt-2 text-zinc-400">Redirecting to results…</p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex w-full justify-center p-10">
        {currentStep < VIEWS.length && (
          <button
            onClick={handleCapture}
            disabled={captureDisabled}
            aria-label="Capture frame"
            aria-disabled={captureDisabled}
            className={`flex h-20 w-20 items-center justify-center rounded-full border-4 transition-transform active:scale-90
              ${
                stability === 2
                  ? "border-emerald-400"
                  : stability === 1
                    ? "border-amber-400"
                    : "border-white/60"
              }
              ${captureDisabled ? "opacity-50" : "opacity-100"}`}
          >
            <div
              className={`flex h-16 w-16 items-center justify-center rounded-full
                ${
                  stability === 2
                    ? "bg-emerald-400"
                    : stability === 1
                      ? "bg-amber-300"
                      : "bg-white"
                }`}
            >
              <Camera className="text-black" />
            </div>
          </button>
        )}
      </div>

      {/* Thumbnails */}
      <div className="flex w-full gap-2 overflow-x-auto p-4">
        {VIEWS.map((v, i) => (
          <div
            key={v.label}
            className={`h-20 w-16 shrink-0 overflow-hidden rounded border-2
              ${
                i === currentStep
                  ? "border-blue-500 bg-blue-500/10"
                  : "border-zinc-800"
              }`}
            title={v.label}
          >
            {capturedImages[i] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={capturedImages[i]}
                alt={`${v.label} capture`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-700">
                {i + 1}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
