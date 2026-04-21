"use client";

import React, {
  memo,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import {
  FaceLandmarker,
  FilesetResolver,
} from "@mediapipe/tasks-vision";

export type StabilityLevel = 0 | 1 | 2;
export type ViewShape = "oval" | "arch-up" | "arch-down";

type Props = {
  videoRef: React.RefObject<HTMLVideoElement>;
  shape?: ViewShape;
  onStabilityChange?: (level: StabilityLevel) => void;
  hint?: string;
};

type FaceState = {
  hasFace: boolean;
  aligned: boolean;
  reason: string;
};

const COLOR_MAP: Record<
  StabilityLevel,
  { ring: string; glow: string; label: string; text: string }
> = {
  0: {
    ring: "stroke-red-500",
    glow: "drop-shadow-[0_0_12px_rgba(239,68,68,0.55)]",
    label: "Position your face",
    text: "text-red-400",
  },
  1: {
    ring: "stroke-amber-400",
    glow: "drop-shadow-[0_0_12px_rgba(251,191,36,0.55)]",
    label: "Center your face",
    text: "text-amber-300",
  },
  2: {
    ring: "stroke-emerald-400",
    glow: "drop-shadow-[0_0_14px_rgba(52,211,153,0.7)]",
    label: "Hold · capture ready",
    text: "text-emerald-300",
  },
};

function avgPoint(points: Array<{ x: number; y: number }>) {
  const sum = points.reduce(
    (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
    { x: 0, y: 0 }
  );
  return {
    x: sum.x / points.length,
    y: sum.y / points.length,
  };
}

function getBounds(points: Array<{ x: number; y: number }>) {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;

  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

function evaluateFaceAlignment(
  landmarks: Array<{ x: number; y: number }>,
  shape: ViewShape
): FaceState {
  if (!landmarks.length) {
    return { hasFace: false, aligned: false, reason: "No face detected" };
  }

  const face = getBounds(landmarks);

  const faceLargeEnough = face.width > 0.22 && face.height > 0.22;
  if (!faceLargeEnough) {
    return { hasFace: true, aligned: false, reason: "Move closer" };
  }

  // MediaPipe Face Mesh landmark indices commonly used around eyes / mouth.
  const leftEye = avgPoint([landmarks[33], landmarks[133]]);
  const rightEye = avgPoint([landmarks[362], landmarks[263]]);
  const mouth = avgPoint([
    landmarks[13],
    landmarks[14],
    landmarks[78],
    landmarks[308],
  ]);

  const eyeMid = {
    x: (leftEye.x + rightEye.x) / 2,
    y: (leftEye.y + rightEye.y) / 2,
  };

  const faceCenterXOk = face.cx > 0.34 && face.cx < 0.66;

  if (shape === "oval") {
    const faceCenterYOk = face.cy > 0.32 && face.cy < 0.62;
    if (!faceCenterXOk || !faceCenterYOk) {
      return { hasFace: true, aligned: false, reason: "Center your face" };
    }
    return { hasFace: true, aligned: true, reason: "Face detected" };
  }

  if (shape === "arch-up") {
    const mouthHighEnough = mouth.y > 0.28 && mouth.y < 0.60;
    const eyeHighEnough = eyeMid.y > 0.18 && eyeMid.y < 0.48;

    if (!faceCenterXOk || !mouthHighEnough || !eyeHighEnough) {
      return { hasFace: true, aligned: false, reason: "Tilt up and center" };
    }
    return { hasFace: true, aligned: true, reason: "Upper view aligned" };
  }

  const mouthLowEnough = mouth.y > 0.40 && mouth.y < 0.78;
  const eyeStillVisible = eyeMid.y > 0.18 && eyeMid.y < 0.58;

  if (!faceCenterXOk || !mouthLowEnough || !eyeStillVisible) {
    return { hasFace: true, aligned: false, reason: "Tilt down and center" };
  }

  return { hasFace: true, aligned: true, reason: "Lower view aligned" };
}

function GuidanceOverlayInner({
  videoRef,
  shape = "oval",
  onStabilityChange,
  hint,
}: Props) {
  const [level, setLevel] = useState<StabilityLevel>(0);
  const [statusText, setStatusText] = useState("Loading face detector");

  const levelRef = useRef<StabilityLevel>(0);
  const rafRef = useRef<number | null>(null);
  const lastSampleAtRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);

  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);

  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const initStartedRef = useRef(false);
  const mountedRef = useRef(true);

  const notifyLevel = useCallback(
    (next: StabilityLevel) => {
      if (levelRef.current !== next) {
        levelRef.current = next;
        setLevel(next);
        onStabilityChange?.(next);
      }
    },
    [onStabilityChange]
  );

useEffect(() => {
  mountedRef.current = true;
  sampleCanvasRef.current = document.createElement("canvas");
  sampleCanvasRef.current.width = 32;
  sampleCanvasRef.current.height = 32;

  async function initFaceLandmarker() {
    try {
      setStatusText("Loading face detector");

      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
      );

      const landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
        },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });

      if (!mountedRef.current) {
        landmarker.close();
        return;
      }

      faceLandmarkerRef.current = landmarker;
      lastVideoTimeRef.current = -1;
      setStatusText("Position your face");
    } catch (err) {
      console.error("Failed to load MediaPipe FaceLandmarker", err);
      setStatusText("Face detector failed");
    }
  }

  void initFaceLandmarker();

  const tick = (ts: number) => {
    rafRef.current = requestAnimationFrame(tick);

    if (ts - lastSampleAtRef.current < 140) return;
    lastSampleAtRef.current = ts;

    const video = videoRef.current;
    const canvas = sampleCanvasRef.current;
    const landmarker = faceLandmarkerRef.current;

    if (!video || !canvas) {
      setStatusText("Waiting for camera");
      notifyLevel(0);
      return;
    }

    if (video.videoWidth === 0 || video.videoHeight === 0) {
      setStatusText("Initializing camera...");
      notifyLevel(0);
      return;
    }

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    try {
      ctx.drawImage(video, 0, 0, 32, 32);
    } catch {
      return;
    }

    const { data } = ctx.getImageData(0, 0, 32, 32);

    let lum = 0;
    for (let i = 0; i < data.length; i += 4) {
      lum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    lum /= data.length / 4;

    let motion = 999;
    if (prevFrameRef.current) {
      const prev = prevFrameRef.current;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) {
        sum += Math.abs(data[i] - prev[i]);
      }
      motion = sum / (data.length / 4);
    }
    prevFrameRef.current = new Uint8ClampedArray(data);

    if (!landmarker) {
      setStatusText("Loading face detector");
      notifyLevel(0);
      return;
    }

    let faceState: FaceState = {
      hasFace: false,
      aligned: false,
      reason: "No face detected",
    };

    try {
      if (video.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = video.currentTime;

        const result = landmarker.detectForVideo(video, performance.now());
        const landmarks = result.faceLandmarks?.[0] ?? [];
        faceState = evaluateFaceAlignment(landmarks, shape);
      }
    } catch (err) {
      console.error("Face landmark detection failed", err);
      faceState = {
        hasFace: false,
        aligned: false,
        reason: "Face check failed",
      };
    }

    let next: StabilityLevel = 0;
    let nextText = faceState.reason;

    if (lum < 25) {
      next = 0;
      nextText = "Too dark";
    } else if (!faceState.hasFace) {
      next = 0;
      nextText = faceState.reason;
    } else if (!faceState.aligned) {
      next = 1;
      nextText = faceState.reason;
    } else if (motion < 4) {
      next = 2;
      nextText = "Hold · capture ready";
    } else if (motion < 10) {
      next = 1;
      nextText = "Hold steady";
    } else {
      next = 0;
      nextText = "Hold steady";
    }

    setStatusText(nextText);
    notifyLevel(next);
  };

  rafRef.current = requestAnimationFrame(tick);

  return () => {
    mountedRef.current = false;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    prevFrameRef.current = null;
    lastVideoTimeRef.current = -1;
    faceLandmarkerRef.current?.close();
    faceLandmarkerRef.current = null;
  };
}, [videoRef, notifyLevel, shape]);

  const colors = COLOR_MAP[level];

  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      aria-live="polite"
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
        className={`h-full w-full ${colors.glow} transition-[filter] duration-300`}
      >
        <defs>
          <radialGradient id="gd-vignette" cx="50%" cy="50%" r="55%">
            <stop offset="60%" stopColor="black" stopOpacity="0" />
            <stop offset="100%" stopColor="black" stopOpacity="0.55" />
          </radialGradient>
        </defs>

        <rect x="0" y="0" width="100" height="100" fill="url(#gd-vignette)" />

        {shape === "oval" && (
          <ellipse
            cx="50"
            cy="50"
            rx="28"
            ry="38"
            fill="none"
            strokeWidth="0.9"
            strokeDasharray="2 2.5"
            className={`${colors.ring} transition-colors duration-300`}
          />
        )}

        {shape === "arch-up" && (
          <path
            d="M 20 30 Q 50 -10 80 30"
            fill="none"
            strokeWidth="1.1"
            strokeDasharray="2.5 2.5"
            className={`${colors.ring} transition-colors duration-300`}
          />
        )}

        {shape === "arch-down" && (
          <path
            d="M 20 70 Q 50 110 80 70"
            fill="none"
            strokeWidth="1.1"
            strokeDasharray="2.5 2.5"
            className={`${colors.ring} transition-colors duration-300`}
          />
        )}

        <circle
          cx="88"
          cy="12"
          r="2.4"
          className={`${colors.ring} fill-current transition-colors duration-300`}
        />
      </svg>

      <div className="absolute bottom-24 left-0 right-0 flex justify-center">
        <span
          className={`rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium tracking-wide uppercase ${colors.text}`}
        >
          {hint ?? statusText ?? colors.label}
        </span>
      </div>
    </div>
  );
}

export const GuidanceOverlay = memo(GuidanceOverlayInner);
export default GuidanceOverlay;