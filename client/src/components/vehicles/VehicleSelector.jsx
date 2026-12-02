"use client";

import React, { useRef, useLayoutEffect } from "react";
import { Check, Settings2, Users } from "lucide-react";
import VehicleIllustration, { resolveVehicleAsset } from "./VehicleIllustration";
import {
  captureFlipState,
  playFlipTransition,
  playVehicleSelectMotion,
  playVehicleHoverMotion,
  prefersReducedMotion,
} from "@/utils/vehicleMotion";

export default function VehicleSelector({
  vehicles = [],
  selectedId,
  onSelect,
  onManageFleet,
  canManageFleet = false,
  error,
}) {
  const containerRef = useRef(null);
  const flipStateRef = useRef(null);
  const prevSelectedRef = useRef(selectedId);
  const cleanupMotionRef = useRef(null);

  const activeVehicles = vehicles.filter((v) => v.status !== "inactive");

  const handleSelect = (vehicle) => {
    if (containerRef.current && !prefersReducedMotion()) {
      const targets = containerRef.current.querySelectorAll("[data-flip-id]");
      flipStateRef.current = captureFlipState(targets);
    }
    onSelect(vehicle);
  };

  useLayoutEffect(() => {
    if (flipStateRef.current) {
      playFlipTransition(flipStateRef.current, { duration: 0.55, ease: "power3.inOut" });
      flipStateRef.current = null;
    }

    const selectionChanged = String(prevSelectedRef.current || "") !== String(selectedId || "");
    prevSelectedRef.current = selectedId;

    if (selectedId && containerRef.current && !prefersReducedMotion() && selectionChanged) {
      const activeCard = containerRef.current.querySelector(`[data-vehicle-card="${selectedId}"]`);
      const selectedVehicle = activeVehicles.find((v) => String(v.id) === String(selectedId));
      if (activeCard && selectedVehicle) {
        if (cleanupMotionRef.current) cleanupMotionRef.current();
        const { kind } = resolveVehicleAsset(selectedVehicle.visual_key, selectedVehicle.name);
        cleanupMotionRef.current = playVehicleSelectMotion(activeCard, kind);
      }
    }

    return () => {
      if (cleanupMotionRef.current) {
        cleanupMotionRef.current();
        cleanupMotionRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return (
    <div ref={containerRef} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] uppercase tracking-widest text-[var(--fg-muted)]">
            Vehicle Selection <span className="text-red-400">*</span>
          </span>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--fg)]/[0.05] border border-[var(--border)] font-mono text-[10px] text-[var(--fg-muted)]">
            {activeVehicles.length} Fleet Active
          </span>
        </div>
        {canManageFleet && onManageFleet && (
          <button
            type="button"
            onClick={onManageFleet}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--fg)]/[0.03] hover:bg-[var(--fg)]/[0.07] font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
            style={{ minHeight: "34px" }}
          >
            <Settings2 size={12} />
            Manage Fleet
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {activeVehicles.map((vehicle) => {
          const isSelected = String(vehicle.id) === String(selectedId);
          return (
            <button
              key={vehicle.id}
              type="button"
              data-vehicle-card={vehicle.id}
              onClick={() => handleSelect(vehicle)}
              onMouseEnter={(e) => playVehicleHoverMotion(e.currentTarget, true, isSelected)}
              onMouseLeave={(e) => playVehicleHoverMotion(e.currentTarget, false, isSelected)}
              className={`group relative overflow-hidden text-left rounded-xl sm:rounded-2xl p-2.5 sm:p-4 border transition-colors duration-200 cursor-pointer flex flex-col justify-between ${isSelected
                ? "border-[var(--fg)] bg-[var(--fg)]/[0.05] shadow-sm sm:shadow-md"
                : error
                  ? "border-red-400/50 bg-white dark:bg-[#111] hover:border-[var(--fg)]/30"
                  : "border-[var(--border)] bg-white dark:bg-[#111] hover:border-[var(--fg)]/25"
                }`}
            >
              {/* GSAP Flip shared active border/pill indicator */}
              {isSelected && (
                <div
                  data-flip-id="vehicle-active-frame"
                  className="pointer-events-none absolute inset-0 rounded-xl sm:rounded-2xl ring-2 ring-[var(--fg)]/80"
                />
              )}

              {/* Subtle corner status bar */}
              <div className="flex items-start justify-between gap-1 sm:gap-2 mb-1.5 sm:mb-3">
                <div className="min-w-0">
                  <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
                    <span
                      className={`w-1.5 h-1.5 rounded-full transition-colors ${isSelected ? "bg-emerald-500" : "bg-[var(--fg)]/25"
                        }`}
                    />
                    {vehicle.vehicle_type || "Vehicle"}
                  </span>
                  <h3 className="font-display text-xs sm:text-xl text-[var(--fg)] tracking-tight sm:mt-0.5 truncate">
                    {vehicle.name}
                  </h3>
                </div>

                <div
                  data-vehicle-check
                  className={`w-4 h-4 sm:w-6 sm:h-6 rounded-full flex items-center justify-center border transition-colors duration-200 shrink-0 ${isSelected
                    ? "bg-[var(--fg)] border-[var(--fg)] text-[var(--bg)]"
                    : "border-[var(--border)] text-transparent group-hover:border-[var(--fg)]/30"
                    }`}
                >
                  <Check size={10} className="sm:w-3 sm:h-3" strokeWidth={3} />
                </div>
              </div>

              {/* Motion-graphic vehicle stage */}
              <div className="my-1 sm:my-2 flex items-center justify-center sm:justify-between gap-2">
                <VehicleIllustration
                  visualKey={vehicle.visual_key || (vehicle.vehicle_type === "Auto" ? "auto" : "sedan")}
                  vehicleName={vehicle.name}
                  active={isSelected}
                  showMotionStage={true}
                  className="w-full h-11 sm:w-36 sm:h-20 shrink-0"
                />
                <div className="hidden sm:flex text-right flex-col items-end gap-1">
                  {vehicle.registration_no ? (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-[var(--fg)]/[0.05] border border-[var(--border)] text-[var(--fg)]">
                      {vehicle.registration_no}
                    </span>
                  ) : null}
                  {vehicle.default_capacity ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--fg-muted)]">
                      <Users size={10} /> Cap: {vehicle.default_capacity}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-[var(--fg-muted)]">Flexible cap.</span>
                  )}
                </div>
              </div>

              <div className="mt-1 sm:mt-2 pt-1.5 sm:pt-2 border-t border-[var(--border)] flex items-center justify-between font-mono text-[9px] sm:text-[10px] text-[var(--fg-muted)]">
                <span className="truncate sm:hidden">{vehicle.default_driver || "Damru"}</span>
                <span className="hidden sm:inline">Default: {vehicle.default_driver || "Damru"}</span>
                <span className="hidden sm:inline">{Number(vehicle.trip_count || 0)} trips</span>
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="text-[11px] text-red-400 font-mono">{error}</p>
      )}
    </div>
  );
}
