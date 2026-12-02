"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Receipt, Check } from "lucide-react";
import VehicleIllustration from "./VehicleIllustration";
import { playPaytmDuolingoCelebration } from "@/utils/vehicleMotion";
import { playSuccessChime } from "@/utils/audio";

const emptySubscribe = () => () => {};

const CONFETTI_ITEMS = [
  "bg-emerald-500 rounded-full w-2 h-2",
  "bg-amber-400 rotate-45 w-2 h-2 rounded-[2px]",
  "bg-sky-500 rounded-full w-1.5 h-1.5",
  "bg-emerald-400 rounded-full w-2.5 h-1",
  "bg-amber-500 rounded-full w-1.5 h-1.5",
  "bg-teal-400 rotate-45 w-2 h-2 rounded-[2px]",
  "bg-emerald-500 rounded-full w-1.5 h-1.5",
  "bg-amber-400 rounded-full w-2.5 h-1",
];

/**
 * Floating-Medallion Editorial Dispatch Card (Paytm + Duolingo motion craft,
 * built in MSBT's Warm Alabaster & Deep Ink ledger aesthetic).
 */
export default function SuccessCelebrationModal({
  isOpen,
  onClose,
  title = "Confirmed",
  headline = "",
  subtitle = "",
  badgeText = "",
  trip = null,
  primaryActionLabel = "",
  onPrimaryAction = null,
  autoCloseMs = 3400,
}) {
  const stageRef = useRef(null);
  const timerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const onPrimaryRef = useRef(onPrimaryAction);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  useEffect(() => {
    onCloseRef.current = onClose;
    onPrimaryRef.current = onPrimaryAction;
  }, [onClose, onPrimaryAction]);

  useEffect(() => {
    if (!isOpen) return;

    playSuccessChime();
    const cleanupMotion = stageRef.current
      ? playPaytmDuolingoCelebration(stageRef.current)
      : () => {};

    if (autoCloseMs > 0) {
      timerRef.current = setTimeout(() => {
        onCloseRef.current?.();
      }, autoCloseMs);
    }

    const onKey = (e) => {
      if (e.key === "Escape") onCloseRef.current?.();
    };
    document.addEventListener("keydown", onKey);

    return () => {
      cleanupMotion();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      document.removeEventListener("keydown", onKey);
    };
  }, [isOpen, autoCloseMs]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div
      ref={stageRef}
      className="fixed inset-0 z-[99995] flex items-center justify-center p-4 pt-14"
      role="status"
      aria-live="polite"
    >
      {/* Clean dimmed backdrop */}
      <div
        data-hero-backdrop
        onClick={() => onCloseRef.current?.()}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
      />

      {/* Wrapper allowing floating medallion to straddle the top edge */}
      <div
        data-hero-card
        className="relative z-10 w-full max-w-[350px] sm:max-w-[385px] mt-8"
      >
        {/* Floating Paytm + Duolingo Medallion straddling top edge */}
        <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-20 w-24 h-24 flex items-center justify-center">
          <span
            data-hero-wave-1
            className="absolute inset-2 rounded-full border-2 border-emerald-500/65 pointer-events-none"
          />
          <span
            data-hero-wave-2
            className="absolute inset-2 rounded-full border border-emerald-500/35 pointer-events-none"
          />

          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="absolute inset-0 flex justify-center"
                style={{ transform: `rotate(${i * 45}deg)` }}
              >
                <span
                  data-burst-ray
                  className="w-[2px] h-3 rounded-full bg-emerald-500 origin-bottom mt-0.5"
                />
              </div>
            ))}
          </div>

          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            {CONFETTI_ITEMS.map((cls, idx) => (
              <span key={idx} data-confetti-dot className={`absolute ${cls}`} />
            ))}
          </div>

          <div
            data-hero-orb
            className="relative z-10 w-[72px] h-[72px] rounded-full bg-emerald-500 border-4 border-[#f6f5f0] dark:border-[#141413] flex items-center justify-center"
          >
            <svg viewBox="0 0 48 48" className="w-9 h-9 text-white" fill="none">
              <path
                data-hero-check
                d="M12.5 24.5L20.5 32.5L35.5 16.5"
                stroke="currentColor"
                strokeWidth="4.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>

        {/* Solid Editorial Paper / Charcoal Card (No transparency, no drop shadows, no duration bar) */}
        <div className="rounded-[24px] bg-[#f6f5f0] dark:bg-[#141413] text-[#161614] dark:text-[#e4e4e7] border border-black/10 dark:border-white/12 overflow-hidden">
          <div className="pt-12 pb-5 px-5 sm:px-6 text-center">
            {badgeText && (
              <div data-hero-text className="font-mono text-[10px] uppercase tracking-[0.22em] opacity-55 mb-1">
                {badgeText}
              </div>
            )}

            <h3 data-hero-text className="font-display text-2xl sm:text-[28px] tracking-tight leading-tight">
              {title}
            </h3>

            {headline && (
              <div data-hero-text className="font-mono text-2xl sm:text-3xl font-bold tracking-tighter mt-1.5 text-emerald-600 dark:text-emerald-400">
                {headline}
              </div>
            )}

            {subtitle && (
              <p data-hero-text className="font-mono text-[11px] opacity-65 mt-1.5 leading-relaxed max-w-[270px] mx-auto">
                {subtitle}
              </p>
            )}
          </div>

          {/* Clean ledger divider + route stub */}
          <div className="border-t border-dashed border-black/12 dark:border-white/12 px-5 sm:px-6 py-4 bg-black/[0.03] dark:bg-white/[0.03] flex flex-col gap-3.5">
            {trip && (
              <div data-hero-vehicle className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 font-mono text-left">
                  <div className="text-[10px] uppercase tracking-widest opacity-55">
                    {trip.vehicle_name} · {trip.driver_name}
                  </div>
                  <div className="text-xs font-medium truncate mt-0.5">
                    {trip.customer_name}
                  </div>
                  <div className="text-[11px] opacity-65 flex items-center gap-1 truncate mt-0.5">
                    <span className="truncate">{trip.from_location}</span>
                    <ArrowRight size={10} className="shrink-0" />
                    <span className="truncate">{trip.to_location}</span>
                  </div>
                </div>

                <div className="shrink-0">
                  <VehicleIllustration
                    visualKey={trip.visual_key}
                    vehicleName={trip.vehicle_name}
                    active={true}
                    className="w-20 h-12"
                  />
                </div>
              </div>
            )}

            <div data-hero-text className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
              {primaryActionLabel && onPrimaryAction ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onCloseRef.current?.();
                      onPrimaryRef.current?.();
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#161614] text-[#f6f5f0] dark:bg-[#f6f5f0] dark:text-[#161614] font-mono text-[11px] uppercase tracking-widest font-medium active:scale-[0.98] transition-all cursor-pointer"
                    style={{ minHeight: "44px" }}
                  >
                    <Receipt size={14} />
                    {primaryActionLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCloseRef.current?.()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/15 dark:border-white/15 bg-transparent hover:bg-black/5 dark:hover:bg-white/5 font-mono text-[11px] uppercase tracking-widest active:scale-[0.98] transition-all cursor-pointer"
                    style={{ minHeight: "44px" }}
                  >
                    <Check size={14} />
                    Done
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onCloseRef.current?.()}
                  className="min-[360px]:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#161614] text-[#f6f5f0] dark:bg-[#f6f5f0] dark:text-[#161614] font-mono text-[11px] uppercase tracking-widest font-medium active:scale-[0.98] transition-all cursor-pointer"
                  style={{ minHeight: "44px" }}
                >
                  <Check size={14} />
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
