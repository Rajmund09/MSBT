"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePresence } from "framer-motion";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

// Cold season active in Nov (10), Dec (11), Jan (0), Feb (1)
const WINTER_MONTHS = new Set([10, 11, 0, 1]);
const SNOW_SPRITE_PATHS = [
  "/snow/crystal-dendrite.svg",
  "/snow/crystal-plate.svg",
  "/snow/crystal-fern.svg",
  "/snow/crystal-prism.svg",
];

// Pre-bake compact pre-rotated sprite sheets so frames do zero save/translate/rotate calls
const SPRITE_SIZE = 56;
const ANGLE_VARIANTS = 6; // 60deg crystal symmetry -> 6 angles covers full rotation
const spriteCache = {
  light: [],
  dark: [],
  loadingPromise: null,
};

function bakeRotatedSprites(img, isDark) {
  const variants = [];
  const pad = 4;
  const drawSize = SPRITE_SIZE - pad * 2;
  const half = SPRITE_SIZE / 2;

  for (let a = 0; a < ANGLE_VARIANTS; a++) {
    const off = document.createElement("canvas");
    off.width = SPRITE_SIZE;
    off.height = SPRITE_SIZE;
    const octx = off.getContext("2d");
    if (!octx) {
      variants.push(off);
      continue;
    }

    octx.translate(half, half);
    octx.rotate((a * Math.PI) / (3 * ANGLE_VARIANTS));
    octx.translate(-half, -half);

    if (isDark) {
      octx.shadowColor = "rgba(186, 230, 253, 0.48)";
      octx.shadowBlur = 3;
      octx.drawImage(img, pad, pad, drawSize, drawSize);
    } else {
      octx.shadowColor = "rgba(30, 58, 95, 0.36)";
      octx.shadowBlur = 2.5;
      octx.drawImage(img, pad, pad, drawSize, drawSize);
      octx.shadowBlur = 0;
      octx.globalCompositeOperation = "source-atop";
      octx.fillStyle = "rgba(224, 242, 254, 0.2)";
      octx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
      octx.globalCompositeOperation = "source-over";
    }

    variants.push(off);
  }
  return variants;
}

function preloadSnowSprites() {
  if (typeof window === "undefined") return Promise.resolve();
  if (spriteCache.loadingPromise) return spriteCache.loadingPromise;

  spriteCache.loadingPromise = Promise.all(
    SNOW_SPRITE_PATHS.map(
      (src, idx) =>
        new Promise((resolve) => {
          const img = new Image();
          img.decoding = "async";
          img.onload = () => {
            spriteCache.dark[idx] = bakeRotatedSprites(img, true);
            spriteCache.light[idx] = bakeRotatedSprites(img, false);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        })
    )
  );

  return spriteCache.loadingPromise;
}

if (typeof window !== "undefined") {
  preloadSnowSprites();
}

function isColdSeason() {
  return WINTER_MONTHS.has(new Date().getMonth());
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function drawTinyFallbackStar(ctx, x, y, size, isDark) {
  const half = size * 0.42;
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;
  ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.85)" : "rgba(51, 65, 85, 0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - half, cy);
  ctx.lineTo(cx + half, cy);
  ctx.moveTo(cx - half * 0.5, cy - half * 0.86);
  ctx.lineTo(cx + half * 0.5, cy + half * 0.86);
  ctx.moveTo(cx + half * 0.5, cy - half * 0.86);
  ctx.lineTo(cx - half * 0.5, cy + half * 0.86);
  ctx.stroke();
}

export default function PixelTransition() {
  const canvasRef = useRef(null);
  const startTimeRef = useRef(null);
  const prevIsPresent = useRef(true);
  const [isPresent, safeToRemove] = usePresence();

  useIsomorphicLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prevIsPresent.current !== isPresent) {
      startTimeRef.current = performance.now();
      prevIsPresent.current = isPresent;
    } else if (startTimeRef.current === null) {
      startTimeRef.current = performance.now();
    }

    const startTime = startTimeRef.current;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (prefersReduced) {
      ctx.clearRect(0, 0, width, height);
      if (!isPresent) safeToRemove();
      return;
    }

    let animationFrameId;
    const isDark = document.documentElement.classList.contains("dark");

    // ─── COLD SEASON COMPACT CRYSTALLINE SNOW WAVE ───────────────────────────
    if (isColdSeason()) {
      preloadSnowSprites();

      const duration = 1280; // Slow, calm sweep matching classic pixel transition pacing
      const isCompactScreen = width < 640;
      const cellSpan = isCompactScreen ? 36 : 44;
      const cols = Math.max(6, Math.ceil(width / cellSpan));
      const rows = Math.max(6, Math.ceil(height / cellSpan));

      const flakes = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const baseX = ((c + 0.12 + Math.random() * 0.76) / cols) * width;
          const baseY = ((r + 0.12 + Math.random() * 0.76) / rows) * height;
          const roll = Math.random();

          let spriteIdx;
          let size;
          let maxAlpha;

          if (roll < 0.2) {
            // Compact hero macro dendrite / sectored plate
            spriteIdx = Math.random() < 0.62 ? 0 : 1;
            size = (isCompactScreen ? 17 : 19) + Math.random() * 7;
            maxAlpha = 0.72 + Math.random() * 0.2;
          } else if (roll < 0.65) {
            // Delicate mid crystal / fern
            spriteIdx = Math.random() < 0.55 ? 2 : 0;
            size = (isCompactScreen ? 11 : 12) + Math.random() * 5;
            maxAlpha = 0.52 + Math.random() * 0.24;
          } else {
            // Crisp fine ice glint
            spriteIdx = 3;
            size = (isCompactScreen ? 7 : 8) + Math.random() * 4;
            maxAlpha = 0.36 + Math.random() * 0.28;
          }

          // Smooth left-to-right wave with subtle organic noise like the pixel transition
          const waveCoord = (baseX / Math.max(width, 1)) * 0.72 + (baseY / Math.max(height, 1)) * 0.08;
          const threshold = Math.min(0.86, Math.max(0.01, waveCoord * 0.86 + Math.random() * 0.18));

          flakes.push({
            x: baseX - size * 0.5,
            y: baseY - size * 0.5,
            size,
            spriteIdx,
            angleIdx: Math.floor(Math.random() * ANGLE_VARIANTS),
            maxAlpha,
            threshold,
            driftX: 4 + Math.random() * 7,
            driftY: 6 + Math.random() * 10,
          });
        }
      }

      const renderSnow = (time) => {
        const elapsed = Math.max(0, time - startTime);
        const progress = Math.min(elapsed / duration, 1);

        ctx.clearRect(0, 0, width, height);

        // Subtle atmospheric frost glass tint synchronized with sweep
        const veilProgress = isPresent ? 1 - easeInOutCubic(progress) : easeInOutCubic(progress);
        if (veilProgress > 0.01) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = isDark
            ? `rgba(186, 230, 253, ${(veilProgress * 0.045).toFixed(4)})`
            : `rgba(241, 245, 249, ${(veilProgress * 0.16).toFixed(4)})`;
          ctx.fillRect(0, 0, width, height);
        }

        const bank = isDark ? spriteCache.dark : spriteCache.light;
        const waveHead = progress * 1.18;

        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          const localRaw = (waveHead - f.threshold) / 0.32;
          const local = localRaw <= 0 ? 0 : localRaw >= 1 ? 1 : localRaw;

          let alpha;
          let driftFactor;

          if (!isPresent) {
            if (local === 0) continue;
            const eased = easeInOutCubic(local);
            alpha = f.maxAlpha * eased;
            driftFactor = (1 - eased) * -0.5;
          } else {
            if (local === 1) continue;
            const remain = 1 - easeInOutCubic(local);
            alpha = f.maxAlpha * remain;
            driftFactor = local;
          }

          if (alpha <= 0.02) continue;

          const drawX = (f.x + f.driftX * driftFactor) | 0;
          const drawY = (f.y + f.driftY * driftFactor) | 0;
          const variants = bank[f.spriteIdx];
          const sprite = variants && variants[f.angleIdx];

          ctx.globalAlpha = alpha;
          if (sprite) {
            ctx.drawImage(sprite, drawX, drawY, f.size, f.size);
          } else {
            drawTinyFallbackStar(ctx, drawX, drawY, f.size, isDark);
          }
        }

        ctx.globalAlpha = 1;

        if (progress < 1) {
          animationFrameId = requestAnimationFrame(renderSnow);
        } else if (!isPresent) {
          safeToRemove();
        } else {
          ctx.clearRect(0, 0, width, height);
        }
      };

      renderSnow(startTime);

      return () => {
        cancelAnimationFrame(animationFrameId);
      };
    }

    // ─── CLASSIC MSBT PIXEL WAVE (NON-WINTER SEASON FALLBACK) ────────────────
    const duration = 1200;
    const blockSize = 14;
    const cols = Math.ceil(width / blockSize);
    const rows = Math.ceil(height / blockSize);
    const grid = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const waveOffset = (c / cols) * 0.7;
        const noise = Math.random() * 0.3;
        grid.push({
          x: c * blockSize,
          y: r * blockSize,
          threshold: waveOffset + noise,
          char: "MSBT"[c % 4],
          isSolid: Math.random() > 0.7,
          fill: `rgba(255, 255, 255, ${Math.random() * 0.1 + 0.05})`,
          highlight: `rgba(255, 255, 255, ${Math.random() * 0.4 + 0.2})`,
          shadow: `rgba(0, 0, 0, ${Math.random() * 0.3 + 0.1})`,
          isDrawn: false,
        });
      }
    }

    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const drawCell = (cell) => {
      ctx.fillStyle = cell.fill;
      ctx.fillRect(cell.x, cell.y, blockSize, blockSize);
      ctx.fillStyle = cell.highlight;
      ctx.fillRect(cell.x, cell.y, blockSize, 1);
      ctx.fillRect(cell.x, cell.y, 1, blockSize);
      ctx.fillStyle = cell.shadow;
      ctx.fillRect(cell.x, cell.y + blockSize - 1, blockSize, 1);
      ctx.fillRect(cell.x + blockSize - 1, cell.y, 1, blockSize);
      if (!cell.isSolid) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx.fillText(cell.char, cell.x + blockSize / 2, cell.y + blockSize / 2 + 1);
      }
    };

    if (isPresent) {
      for (let i = 0; i < grid.length; i++) {
        drawCell(grid[i]);
        grid[i].isDrawn = true;
      }
    }

    const renderPixels = (time) => {
      const elapsed = time - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const adjustedProgress = progress * 1.3;

      for (let i = 0; i < grid.length; i++) {
        const cell = grid[i];
        if (!isPresent) {
          if (!cell.isDrawn && adjustedProgress > cell.threshold) {
            drawCell(cell);
            cell.isDrawn = true;
          }
        } else if (cell.isDrawn && adjustedProgress > cell.threshold) {
          ctx.clearRect(cell.x, cell.y, blockSize, blockSize);
          cell.isDrawn = false;
        }
      }

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(renderPixels);
      } else if (!isPresent) {
        safeToRemove();
      }
    };

    renderPixels(startTime);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isPresent, safeToRemove]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[10000] pointer-events-none"
      style={{ display: "block" }}
    />
  );
}
