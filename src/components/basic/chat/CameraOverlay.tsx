"use client";

import { Button } from "@/components/ui/button";
import type { RefObject } from "react";
import { Icon } from "./icons";

type Props = {
  imageB64: string | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  onCapture: () => void;
  onClose: () => void;
};

/** Full-screen live camera overlay; capture attaches the frame to the composer. */
export function CameraOverlay({ imageB64, videoRef, onCapture, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-6 pb-10">
        {imageB64 && (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageB64}
              alt="Captured frame"
              className="h-16 w-16 rounded-2xl border-2 border-knob/60 object-cover shadow-lg"
            />
            <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-knob text-on-knob shadow-md">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3">
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
        )}
        <div className="pointer-events-auto flex items-center gap-5">
          <Button variant="bare" size="none"
            onClick={onCapture}
            data-tip="Capture frame and attach"
            aria-label="Capture frame and attach"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-knob text-on-knob hover:bg-knob/80"
          >
            <Icon.Camera className="h-6 w-6" />
          </Button>
          <Button variant="bare" size="none"
            onClick={onClose}
            data-tip="Close camera"
            aria-label="Close camera"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-knob/20 text-on-brand backdrop-blur hover:bg-knob/30"
          >
            <Icon.Close className="h-6 w-6" />
          </Button>
        </div>
      </div>
    </div>
  );
}
