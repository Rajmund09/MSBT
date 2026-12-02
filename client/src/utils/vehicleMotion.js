"use client";

import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { Observer } from "gsap/Observer";

let pluginsRegistered = false;

export function ensureGsapPlugins() {
  if (typeof window === "undefined") return;
  if (!pluginsRegistered) {
    gsap.registerPlugin(Flip, ScrollTrigger, SplitText, MotionPathPlugin, Observer);
    pluginsRegistered = true;
  }
}

export function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Controlled Matrix-inspired digital character scramble for telemetry/bill numbers.
 * Runs purely via requestAnimationFrame and cleans up via the returned cancel function.
 */
export function runCipherReveal(targetText, onUpdate, { durationMs = 460, charset = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-" } = {}) {
  const target = String(targetText ?? "");
  if (!target || prefersReducedMotion()) {
    onUpdate(target);
    return () => { };
  }

  let rafId = null;
  const start = performance.now();

  const frame = (now) => {
    const progress = Math.min((now - start) / durationMs, 1);
    const lockCount = Math.floor(progress * target.length);

    let out = "";
    for (let i = 0; i < target.length; i++) {
      const ch = target[i];
      if (i < lockCount || ch === " " || ch === "₹" || ch === "-" || ch === ":" || ch === "→") {
        out += ch;
      } else {
        out += charset[Math.floor(Math.random() * charset.length)];
      }
    }
    onUpdate(out);

    if (progress < 1) {
      rafId = requestAnimationFrame(frame);
    } else {
      onUpdate(target);
    }
  };

  rafId = requestAnimationFrame(frame);
  return () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}

/**
 * Choreographed entrance timeline for the /vehicles workspace.
 */
export function playVehicleWorkspaceEntrance(rootEl) {
  if (!rootEl) return () => { };
  ensureGsapPlugins();

  if (prefersReducedMotion()) {
    gsap.set(rootEl.querySelectorAll("[data-gsap-stage]"), { opacity: 1, y: 0, clipPath: "none" });
    return () => { };
  }

  const ctx = gsap.context(() => {
    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

    const titleEl = rootEl.querySelector("[data-gsap-hero-title]");
    let split = null;
    if (titleEl) {
      try {
        split = new SplitText(titleEl, { type: "chars,words" });
        tl.from(split.chars, {
          yPercent: 90,
          opacity: 0,
          duration: 0.55,
          stagger: 0.018,
          ease: "power4.out",
        }, 0);
      } catch {
        tl.from(titleEl, { y: 20, opacity: 0, duration: 0.45 }, 0);
      }
    }

    const stages = rootEl.querySelectorAll("[data-gsap-stage]");
    if (stages.length > 0) {
      tl.from(stages, {
        y: 22,
        opacity: 0,
        duration: 0.55,
        stagger: 0.08,
        clearProps: "transform",
      }, 0.1);
    }

    const metricCards = rootEl.querySelectorAll("[data-gsap-metric]");
    if (metricCards.length > 0) {
      tl.from(metricCards, {
        y: 16,
        scale: 0.97,
        opacity: 0,
        duration: 0.45,
        stagger: 0.05,
        clearProps: "transform",
      }, 0.16);
    }
  }, rootEl);

  return () => ctx.revert();
}

/**
 * GSAP Flip state helper for moving an active highlight frame between selectable elements.
 */
export function captureFlipState(elements) {
  if (typeof window === "undefined" || prefersReducedMotion()) return null;
  ensureGsapPlugins();
  if (!elements || elements.length === 0) return null;
  return Flip.getState(elements);
}

export function playFlipTransition(state, { duration = 0.36, ease = "power3.out" } = {}) {
  if (!state || prefersReducedMotion()) return;
  ensureGsapPlugins();
  Flip.from(state, {
    duration,
    ease,
    absolute: false,
    prune: true,
    onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.25 }),
  });
}

/**
 * Big-app vehicle selection motion graphic:
 * Ignition anticipation -> forward launch -> speed streaks + road track + headlight flare -> suspension settle.
 */
export function playVehicleSelectMotion(cardEl, kind = "sedan") {
  if (!cardEl || prefersReducedMotion()) return () => { };
  ensureGsapPlugins();

  const ctx = gsap.context(() => {
    const mover = cardEl.querySelector("[data-vehicle-mover]");
    const shadow = cardEl.querySelector("[data-vehicle-shadow]");
    const speedLines = cardEl.querySelectorAll("[data-speed-line]");
    const roadDashes = cardEl.querySelector("[data-road-dashes]");
    const headlight = cardEl.querySelector("[data-headlight-glow]");
    const check = cardEl.querySelector("[data-vehicle-check]");

    gsap.killTweensOf([cardEl, mover, shadow, roadDashes, headlight, check, ...speedLines].filter(Boolean));

    const tl = gsap.timeline();

    // 1. Tactile card anticipation -> squash-stretch settle (slow in, slow out)
    tl.fromTo(
      cardEl,
      { scaleX: 1.015, scaleY: 0.975 },
      { scaleX: 1, scaleY: 1, duration: 0.52, ease: "power2.inOut" },
      0
    );

    if (check) {
      // Secondary action: checkmark badge squash & pop
      tl.fromTo(
        check,
        { scaleX: 0.6, scaleY: 0.6, rotate: -18 },
        { scaleX: 1.08, scaleY: 0.93, rotate: 4, duration: 0.24, ease: "power2.out" },
        0.1
      ).to(
        check,
        { scaleX: 1, scaleY: 1, rotate: 0, duration: 0.24, ease: "power2.inOut" },
        0.34
      );
    }

    if (mover) {
      // Keep tires anchored on ground line during squash/stretch
      gsap.set(mover, { transformOrigin: "50% 88%" });

      if (kind === "auto") {
        // 2. Anticipation (wind-up + subtle squash) -> 3. Arc surge (stretch) -> 4. Slow-in/slow-out settle
        tl.to(mover, {
          x: -15,
          y: 1.5,
          rotation: -3.2,
          scaleX: 1.04,
          scaleY: 0.95,
          duration: 0.26,
          ease: "power2.inOut",
        }, 0)
          .to(mover, {
            motionPath: {
              path: [
                { x: -15, y: 1.5 },
                { x: 9, y: -7 },
                { x: 26, y: -1.5 },
              ],
              curviness: 1.35,
            },
            rotation: 2.0,
            scaleX: 0.97,
            scaleY: 1.03,
            duration: 0.54,
            ease: "power2.inOut",
          }, 0.26)
          .to(mover, {
            x: 3,
            y: 0,
            rotation: -0.6,
            scaleX: 1.06,
            scaleY: 1.01,
            duration: 0.24,
            ease: "power2.out",
          }, 0.8)
          .to(mover, {
            rotation: 0,
            scaleX: 1.04,
            scaleY: 1.04,
            duration: 0.28,
            ease: "power2.inOut",
          }, 1.04);
      } else if (kind === "hatchback") {
        tl.to(mover, {
          x: -13,
          y: 1.2,
          rotation: -2.0,
          scaleX: 1.03,
          scaleY: 0.96,
          duration: 0.24,
          ease: "power2.inOut",
        }, 0)
          .to(mover, {
            motionPath: {
              path: [
                { x: -13, y: 1.2 },
                { x: 8, y: -4.5 },
                { x: 24, y: -1 },
              ],
              curviness: 1.3,
            },
            rotation: 1.2,
            scaleX: 0.98,
            scaleY: 1.02,
            duration: 0.52,
            ease: "power2.inOut",
          }, 0.24)
          .to(mover, {
            x: 3,
            y: 0,
            rotation: -0.4,
            scaleX: 1.05,
            scaleY: 1.02,
            duration: 0.24,
            ease: "power2.out",
          }, 0.76)
          .to(mover, {
            rotation: 0,
            scaleX: 1.04,
            scaleY: 1.04,
            duration: 0.26,
            ease: "power2.inOut",
          }, 1.0);
      } else {
        tl.to(mover, {
          x: -12,
          y: 1,
          rotation: -1.4,
          scaleX: 1.03,
          scaleY: 0.97,
          duration: 0.26,
          ease: "power2.inOut",
        }, 0)
          .to(mover, {
            motionPath: {
              path: [
                { x: -12, y: 1 },
                { x: 8, y: -3.2 },
                { x: 23, y: -0.5 },
              ],
              curviness: 1.25,
            },
            rotation: 0.8,
            scaleX: 0.99,
            scaleY: 1.02,
            duration: 0.54,
            ease: "power2.inOut",
          }, 0.26)
          .to(mover, {
            x: 3,
            y: 0,
            rotation: 0,
            scaleX: 1.04,
            scaleY: 1.04,
            duration: 0.44,
            ease: "power3.inOut",
          }, 0.8);
      }
    }

    // 5. Secondary actions: ground shadow, wind streaks, road dashes, headlight beam
    if (shadow) {
      tl.fromTo(
        shadow,
        { scaleX: 1.04, opacity: 0.26 },
        { scaleX: 0.82, opacity: 0.14, duration: 0.42, ease: "power2.inOut" },
        0.22
      ).to(shadow, { scaleX: 1.0, opacity: 0.22, duration: 0.52, ease: "power2.inOut" }, 0.66);
    }

    if (speedLines.length > 0) {
      tl.fromTo(
        speedLines,
        { x: 20, scaleX: 0.35, opacity: 0 },
        {
          x: -36,
          scaleX: 1.25,
          opacity: 0.85,
          duration: 0.48,
          stagger: 0.08,
          ease: "power2.inOut",
        },
        0.26
      ).to(
        speedLines,
        {
          x: -60,
          scaleX: 0.2,
          opacity: 0,
          duration: 0.42,
          stagger: 0.06,
          ease: "power2.inOut",
        },
        0.72
      );
    }

    if (roadDashes) {
      tl.fromTo(
        roadDashes,
        { x: 0, opacity: 0.25 },
        { x: -84, opacity: 0.92, duration: 0.88, ease: "power2.inOut" },
        0.2
      ).to(roadDashes, { opacity: 0.4, duration: 0.38, ease: "power2.inOut" }, 1.02);
    }

    if (headlight) {
      tl.fromTo(
        headlight,
        { opacity: 0, scaleX: 0.5 },
        { opacity: 0.8, scaleX: 1.15, duration: 0.44, ease: "power2.inOut" },
        0.26
      ).to(headlight, { opacity: 0.24, scaleX: 1, duration: 0.56, ease: "power2.inOut" }, 0.72);
    }
  }, cardEl);

  return () => ctx.revert();
}

export function playVehicleHoverMotion(cardEl, entering, isSelected) {
  if (!cardEl || prefersReducedMotion() || isSelected) return;
  ensureGsapPlugins();
  const mover = cardEl.querySelector("[data-vehicle-mover]");
  const roadDashes = cardEl.querySelector("[data-road-dashes]");
  if (mover) {
    gsap.to(mover, {
      x: entering ? 7 : 0,
      scale: entering ? 1.03 : 1,
      rotation: entering ? 0.5 : 0,
      duration: 0.24,
      ease: "power2.out",
      overwrite: "auto",
    });
  }
  if (roadDashes) {
    gsap.to(roadDashes, {
      opacity: entering ? 0.55 : 0.18,
      x: entering ? -10 : 0,
      duration: 0.24,
      ease: "power2.out",
      overwrite: "auto",
    });
  }
}

/**
 * Duolingo + Matrix inspired completion confirmation:
 * Layered unfold -> emerald scanline sweep -> stroke-drawn emblem + ripple + vehicle glide -> action stagger.
 */
export function playConfirmationBurst(containerEl) {
  if (!containerEl || prefersReducedMotion()) return () => { };
  ensureGsapPlugins();

  const ctx = gsap.context(() => {
    const circle = containerEl.querySelector("[data-confirm-ring]");
    const check = containerEl.querySelector("[data-confirm-check]");
    const ripple = containerEl.querySelector("[data-confirm-ripple]");
    const sparks = containerEl.querySelectorAll("[data-confirm-spark]");
    const card = containerEl.querySelector("[data-confirm-card]");
    const sweep = containerEl.querySelector("[data-confirm-sweep]");
    const vehicle = containerEl.querySelector("[data-confirm-vehicle]");
    const actions = containerEl.querySelectorAll("[data-confirm-action]");

    const tl = gsap.timeline();

    if (card) {
      tl.fromTo(
        card,
        { opacity: 0, y: 20, scale: 0.96, clipPath: "inset(0% 0% 25% 0% round 24px)" },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          clipPath: "inset(0% 0% 0% 0% round 24px)",
          duration: 0.48,
          ease: "back.out(1.4)",
          clearProps: "clipPath",
        },
        0
      );
    }

    if (sweep) {
      tl.fromTo(
        sweep,
        { xPercent: -110, opacity: 0.8 },
        { xPercent: 220, opacity: 0, duration: 0.85, ease: "power2.inOut" },
        0.08
      );
    }

    if (circle) {
      const len = circle.getTotalLength ? circle.getTotalLength() : 140;
      tl.fromTo(
        circle,
        { strokeDasharray: len, strokeDashoffset: len },
        { strokeDashoffset: 0, duration: 0.46, ease: "power2.out" },
        0.08
      );
    }

    if (check) {
      const len = check.getTotalLength ? check.getTotalLength() : 40;
      tl.fromTo(
        check,
        { strokeDasharray: len, strokeDashoffset: len },
        { strokeDashoffset: 0, duration: 0.34, ease: "power3.out" },
        0.32
      );
    }

    if (ripple) {
      tl.fromTo(
        ripple,
        { scale: 0.7, opacity: 0.75 },
        { scale: 1.55, opacity: 0, duration: 0.7, ease: "power2.out" },
        0.3
      );
    }

    if (sparks.length > 0) {
      tl.fromTo(
        sparks,
        { scale: 0, opacity: 1 },
        {
          scale: 1.45,
          opacity: 0,
          duration: 0.6,
          stagger: 0.035,
          ease: "power2.out",
        },
        0.34
      );
    }

    if (vehicle) {
      tl.fromTo(
        vehicle,
        { x: -26, opacity: 0, scale: 0.92 },
        { x: 0, opacity: 1, scale: 1, duration: 0.55, ease: "power3.out" },
        0.18
      );
    }

    if (actions.length > 0) {
      tl.fromTo(
        actions,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.32, stagger: 0.06, ease: "power2.out" },
        0.34
      );
    }
  }, containerEl);

  return () => ctx.revert();
}

/**
 * Cinematic Bill Generation Timeline:
 * Scanline sweep -> layered paper unfold -> detail stagger -> verification stamp draw.
 */
export function playBillGenerationSequence(stageEl) {
  if (!stageEl) return () => { };
  ensureGsapPlugins();

  if (prefersReducedMotion()) {
    gsap.set(stageEl.querySelectorAll("[data-bill-sheet], [data-bill-row], [data-bill-actions]"), {
      opacity: 1,
      y: 0,
      clipPath: "none",
    });
    return () => { };
  }

  const ctx = gsap.context(() => {
    const scanline = stageEl.querySelector("[data-bill-scanline]");
    const sheet = stageEl.querySelector("[data-bill-sheet]");
    const rows = stageEl.querySelectorAll("[data-bill-row]");
    const stamp = stageEl.querySelector("[data-bill-stamp]");
    const actions = stageEl.querySelectorAll("[data-bill-action]");

    const tl = gsap.timeline();

    if (sheet) {
      tl.fromTo(
        sheet,
        { opacity: 0, y: 24, clipPath: "inset(0% 0% 100% 0% round 16px)" },
        {
          opacity: 1,
          y: 0,
          clipPath: "inset(0% 0% 0% 0% round 16px)",
          duration: 0.65,
          ease: "power3.inOut",
          clearProps: "clipPath",
        },
        0
      );
    }

    if (scanline) {
      tl.fromTo(
        scanline,
        { yPercent: -10, opacity: 0.85 },
        { yPercent: 1100, opacity: 0, duration: 0.72, ease: "power2.inOut" },
        0.05
      );
    }

    if (rows.length > 0) {
      tl.fromTo(
        rows,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.35, stagger: 0.045, ease: "power2.out" },
        0.3
      );
    }

    if (stamp) {
      tl.fromTo(
        stamp,
        { scale: 1.6, opacity: 0, rotate: -12 },
        { scale: 1, opacity: 1, rotate: -4, duration: 0.35, ease: "back.out(2)" },
        0.52
      );
    }

    if (actions.length > 0) {
      tl.fromTo(
        actions,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.3, stagger: 0.05, ease: "power2.out" },
        0.48
      );
    }
  }, stageEl);

  return () => ctx.revert();
}

/**
 * Paytm + Duolingo Hero Celebration Stage:
 * Spring card pop -> concentric shockwave ripples -> elastic emerald orb -> bold check draw
 * -> 8 burst rays + radial geometric confetti -> hero metric & vehicle glide.
 */
export function playPaytmDuolingoCelebration(stageEl) {
  if (!stageEl || prefersReducedMotion()) return () => {};
  ensureGsapPlugins();

  const ctx = gsap.context(() => {
    const backdrop = stageEl.querySelector("[data-hero-backdrop]");
    const card = stageEl.querySelector("[data-hero-card]");
    const orb = stageEl.querySelector("[data-hero-orb]");
    const wave1 = stageEl.querySelector("[data-hero-wave-1]");
    const wave2 = stageEl.querySelector("[data-hero-wave-2]");
    const check = stageEl.querySelector("[data-hero-check]");
    const rays = stageEl.querySelectorAll("[data-burst-ray]");
    const confetti = stageEl.querySelectorAll("[data-confetti-dot]");
    const textEls = stageEl.querySelectorAll("[data-hero-text]");
    const vehicleEl = stageEl.querySelector("[data-hero-vehicle]");

    const tl = gsap.timeline();

    if (backdrop) {
      tl.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: "power2.out" }, 0);
    }

    if (card) {
      // Squash & stretch entrance with slow-in / slow-out
      tl.fromTo(
        card,
        { opacity: 0, scaleX: 1.04, scaleY: 0.92, y: 30 },
        { opacity: 1, scaleX: 0.985, scaleY: 1.02, y: -3, duration: 0.28, ease: "power2.out" },
        0.02
      ).to(
        card,
        { scaleX: 1, scaleY: 1, y: 0, duration: 0.24, ease: "power2.inOut" },
        0.3
      );
    }

    if (orb) {
      // Anticipation coil -> squash-stretch landing
      tl.fromTo(
        orb,
        { scaleX: 0.2, scaleY: 0.2, rotate: -14 },
        { scaleX: 1.07, scaleY: 0.94, rotate: 4, duration: 0.28, ease: "power2.out" },
        0.1
      ).to(
        orb,
        { scaleX: 1, scaleY: 1, rotate: 0, duration: 0.28, ease: "power2.inOut" },
        0.38
      );
    }

    if (wave1) {
      tl.fromTo(
        wave1,
        { scale: 0.45, opacity: 0.8 },
        { scale: 2.2, opacity: 0, duration: 0.85, ease: "power2.inOut" },
        0.16
      );
    }

    if (wave2) {
      tl.fromTo(
        wave2,
        { scale: 0.45, opacity: 0.65 },
        { scale: 2.55, opacity: 0, duration: 0.95, ease: "power2.inOut" },
        0.26
      );
    }

    if (check) {
      const len = check.getTotalLength ? check.getTotalLength() : 64;
      tl.fromTo(
        check,
        { strokeDasharray: len, strokeDashoffset: len },
        { strokeDashoffset: 0, duration: 0.36, ease: "power2.inOut" },
        0.26
      );
    }

    if (rays.length > 0) {
      tl.fromTo(
        rays,
        { scaleY: 0, opacity: 0 },
        { scaleY: 1, opacity: 1, duration: 0.25, stagger: 0.015, ease: "power2.out" },
        0.26
      ).to(
        rays,
        { y: -16, scaleY: 0.2, opacity: 0, duration: 0.34, stagger: 0.012, ease: "power2.inOut" },
        0.48
      );
    }

    if (confetti.length > 0) {
      // Moving in curved parabolic arcs
      confetti.forEach((dot, idx) => {
        const angle = (idx / confetti.length) * Math.PI * 2 + (idx % 2 === 0 ? 0.14 : -0.14);
        const radius = 56 + (idx % 3) * 16;
        const tx = Math.cos(angle) * radius;
        const ty = Math.sin(angle) * radius;
        tl.fromTo(
          dot,
          { x: 0, y: 0, scale: 0, opacity: 1, rotation: 0 },
          {
            motionPath: {
              path: [
                { x: 0, y: 0 },
                { x: tx * 0.55, y: ty * 0.55 - 14 },
                { x: tx, y: ty + 8 },
              ],
              curviness: 1.4,
            },
            scale: 1.08,
            rotation: (idx % 2 === 0 ? 1 : -1) * 120,
            opacity: 0,
            duration: 0.8,
            ease: "power2.inOut",
          },
          0.26 + (idx % 3) * 0.03
        );
      });
    }

    if (textEls.length > 0) {
      tl.fromTo(
        textEls,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.36, stagger: 0.06, ease: "power2.inOut" },
        0.34
      );
    }

    if (vehicleEl) {
      // Secondary action: gentle arc entry + settle
      tl.fromTo(
        vehicleEl,
        { x: -28, y: 6, opacity: 0 },
        {
          motionPath: {
            path: [
              { x: -28, y: 6 },
              { x: -12, y: -3 },
              { x: 0, y: 0 },
            ],
            curviness: 1.2,
          },
          opacity: 1,
          duration: 0.55,
          ease: "power2.inOut",
        },
        0.38
      );
    }
  }, stageEl);

  return () => ctx.revert();
}

export { gsap, Flip, ScrollTrigger, MotionPathPlugin, Observer, SplitText };
