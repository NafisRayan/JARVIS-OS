"use client";

import type { RefObject } from "react";
import { Camera, Check, X } from "lucide-react";
import { IconButton } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";

type Props = {
  imageB64: string | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  onCapture: () => void;
  onClose: () => void;
};

/** Full-screen live camera overlay; capture attaches the frame to the composer. */
export function CameraOverlay({ imageB64, videoRef, onCapture, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 pb-10">
        {imageB64 && (
          <div className="flex flex-col items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageB64} alt="Captured frame" className="size-16 rounded-md border object-cover" />
            <Badge>
              <Check aria-hidden /> Attached
            </Badge>
          </div>
        )}
        <div className="flex items-center gap-3">
          <IconButton label="Capture frame and attach" variant="default" size="icon-lg" onClick={onCapture}>
            <Camera aria-hidden />
          </IconButton>
          <IconButton label="Close camera" variant="secondary" size="icon-lg" onClick={onClose}>
            <X aria-hidden />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
