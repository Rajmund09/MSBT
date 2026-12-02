"use client";

import React from "react";

/**
 * Resolves the high-resolution transparent studio vehicle render and motion kind.
 */
export function resolveVehicleAsset(visualKey = "car", vehicleName = "") {
  const name = String(vehicleName || "").toLowerCase();
  const key = String(visualKey || "").toLowerCase();

  if (name.includes("auto") || name.includes("rickshaw") || key === "auto") {
    return { src: "/vehicles/auto.png", alt: vehicleName || "Auto Rickshaw", kind: "auto" };
  }
  if (name.includes("alto") || key === "hatchback") {
    return { src: "/vehicles/alto.png", alt: vehicleName || "Alto Car", kind: "hatchback" };
  }
  if (name.includes("ertiga") || name.includes("rta") || key === "sedan" || key === "suv" || key === "van" || key === "car") {
    return { src: "/vehicles/ertiga.png", alt: vehicleName || "Ertiga Car", kind: "sedan" };
  }
  return { src: "/vehicles/ertiga.png", alt: vehicleName || "Vehicle", kind: "sedan" };
}

export default function VehicleIllustration({
  visualKey = "car",
  vehicleName = "",
  active = false,
  showMotionStage = false,
  className = "w-28 h-16",
}) {
  const { src, alt } = resolveVehicleAsset(visualKey, vehicleName);

  return (
    <div className={`relative flex items-center justify-center select-none pointer-events-none ${className}`}>
      {showMotionStage && (
        <>
          {/* Road lane dashed track beneath wheels */}
          <div className="absolute inset-x-0 bottom-0.5 h-2 overflow-hidden pointer-events-none">
            <div
              data-road-dashes
              className="w-[200%] h-[2px] mt-1 opacity-20"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(to right, currentColor 0, currentColor 10px, transparent 10px, transparent 20px)",
              }}
            />
          </div>

          {/* Ground contact shadow */}
          <div
            data-vehicle-shadow
            className="absolute bottom-1 left-1/2 -translate-x-1/2 w-[78%] h-2 rounded-full bg-black/25 dark:bg-black/60 blur-[3px] opacity-20"
          />

          {/* Speed streaks behind the vehicle */}
          <div className="absolute left-0 top-1/2 -translate-y-1/2 flex flex-col gap-1.5 pointer-events-none">
            <span data-speed-line className="block w-8 h-[2px] rounded-full bg-gradient-to-r from-transparent via-emerald-500/70 to-emerald-500 opacity-0" />
            <span data-speed-line className="block w-11 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[var(--fg)]/45 to-[var(--fg)]/70 opacity-0 ml-2" />
            <span data-speed-line className="block w-7 h-[1.5px] rounded-full bg-gradient-to-r from-transparent via-emerald-500/50 to-emerald-500/80 opacity-0 ml-1" />
          </div>

          {/* Subtle headlight beam cone at front nose */}
          <div
            data-headlight-glow
            className="absolute right-[-10px] top-[52%] -translate-y-1/2 w-12 h-6 rounded-r-full bg-gradient-to-r from-amber-300/45 via-amber-200/20 to-transparent blur-[4px] opacity-0 origin-left pointer-events-none"
          />
        </>
      )}

      {/* Vehicle Render (driven by GSAP on selection/hover) */}
      <div data-vehicle-mover className="relative z-10 w-full h-full flex items-center justify-center will-change-transform">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          loading="eager"
          className={`w-full h-full object-contain ${
            active
              ? "opacity-100 drop-shadow-[0_8px_14px_rgba(0,0,0,0.18)]"
              : "opacity-90 drop-shadow-[0_4px_8px_rgba(0,0,0,0.10)]"
          }`}
        />
      </div>
    </div>
  );
}
