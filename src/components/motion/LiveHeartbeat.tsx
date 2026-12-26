import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Heart } from 'lucide-react';

interface HeartbeatBadgeProps {
  bpm: number | null;
  onWrist?: boolean | null;
  className?: string;
}

export const HeartbeatBadge: React.FC<HeartbeatBadgeProps> = ({
  bpm,
  onWrist = true,
  className = '',
}) => {
  const validBpm = bpm && bpm > 30 ? bpm : null;
  const pulseDuration = validBpm ? Math.max(0.35, 60 / validBpm) : 1.2;

  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#181C23] border border-white/10 shadow-sm ${className}`}
    >
      <motion.div
        animate={validBpm ? { scale: [1, 1.22, 1, 1.15, 1] } : { scale: 1 }}
        transition={
          validBpm
            ? {
                duration: pulseDuration,
                repeat: Infinity,
                ease: 'easeInOut',
              }
            : undefined
        }
        className={`flex items-center justify-center ${validBpm ? 'text-[#FF3344]' : 'text-zinc-600'}`}
      >
        <Heart className={`w-3.5 h-3.5 ${validBpm ? 'fill-current' : 'fill-none'}`} />
      </motion.div>

      <span className="text-xs font-black font-condensed tracking-wider text-white" dir="ltr">
        {validBpm ? `${validBpm} BPM` : onWrist === false ? 'OFF WRIST' : '-- BPM'}
      </span>

      {validBpm && (
        <span className="w-1.5 h-1.5 rounded-full bg-[#FF3344] animate-ping" />
      )}
    </div>
  );
};

interface EcgWaveProps {
  bpm: number | null;
  lastRrMs?: number | null;
  onWrist?: boolean | null;
  height?: number;
  className?: string;
  speedPxPerSec?: number;
  color?: string;
  showHud?: boolean;
}

/**
 * Computes physiological millisecond-domain Lead-I P-Q-R-S-T-U voltage (normalized mV, ~ -0.4 to +1.05).
 * Synced strictly to the strap's real beat interval (RR ms or 60000 / BPM).
 */
function computeClinicalEcgMv(elapsedMsInBeat: number, beatMs: number, totalTimeSec: number): number {
  const k = Math.min(1, Math.max(0.45, beatMs / 680));
  const t = elapsedMsInBeat;

  const gaussian = (center: number, sigma: number, amp: number): number => {
    const d = (t - center) / sigma;
    return amp * Math.exp(-0.5 * d * d);
  };

  // P wave (atrial depolarization)
  const p = gaussian(85 * k, 24 * k, 0.13);

  // Q dip (septal depolarization)
  const q = gaussian(162 * k, 6.5 * k, -0.16);

  // R spike (sharp ventricular depolarization peak)
  const r = gaussian(180 * k, 7.2 * k, 1.0);

  // S dip (late ventricular depolarization)
  const s = gaussian(198 * k, 8.0 * k, -0.34);

  // Subtle ST bridge (208*k .. 275*k)
  let st = 0;
  const stStart = 208 * k;
  const stEnd = 275 * k;
  if (t >= stStart && t <= stEnd) {
    const u = (t - stStart) / (stEnd - stStart);
    st = 0.025 * Math.sin(u * Math.PI);
  }

  // Asymmetric T wave (ventricular repolarization: slower upslope, steeper downslope)
  const tCenter = 335 * k;
  const tSigma = t < tCenter ? 42 * k : 28 * k;
  const tWave = gaussian(tCenter, tSigma, 0.29);

  // Subtle U wave (Purkinje fiber repolarization)
  const uWave = gaussian(430 * k, 22 * k, 0.035);

  // Ultra-subtle physiological respiratory baseline wander
  const drift = 0.008 * Math.sin(totalTimeSec * 1.4);

  return p + q + r + s + st + tWave + uWave + drift;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(22, 236, 6, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const EcgWave: React.FC<EcgWaveProps> = ({
  bpm,
  lastRrMs = null,
  onWrist = true,
  height = 88,
  className = '',
  speedPxPerSec = 88,
  color = '#16EC06',
  showHud = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bpmRef = useRef<number | null>(bpm);
  const rrRef = useRef<number | null>(lastRrMs);
  const wristRef = useRef<boolean | null>(onWrist);
  bpmRef.current = bpm;
  rrRef.current = lastRrMs;
  wristRef.current = onWrist;

  const isLive = Boolean(bpm && bpm > 30 && onWrist !== false);
  const effectiveDisplayRr =
    lastRrMs && lastRrMs >= 300 && lastRrMs <= 2000
      ? Math.round(lastRrMs)
      : isLive && bpm
      ? Math.round(60000 / bpm)
      : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const sweepStart = 24;
    const eraseGapPx = 22;

    let width = Math.max(120, Math.ceil(canvas.clientWidth || 320));
    let traceWidth = Math.max(1, width - sweepStart - 2);
    let values = new Float32Array(Math.max(1, width));
    let written = new Uint8Array(Math.max(1, width));
    let sweepX = sweepStart;
    let lastTime = performance.now();
    let totalTimeSec = 0;
    let beatElapsedMs = 0;
    let animId = 0;

    const configureSize = () => {
      if (!canvas) return;
      const nextWidth = Math.max(120, Math.ceil(canvas.clientWidth || 320));
      if (nextWidth === width && canvas.width === Math.round(nextWidth * dpr)) return;
      width = nextWidth;
      traceWidth = Math.max(1, width - sweepStart - 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      values = new Float32Array(Math.max(1, width));
      written = new Uint8Array(Math.max(1, width));
      sweepX = sweepStart;
    };

    // Initial sizing
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => configureSize()) : null;
    if (resizeObserver && canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement);
    }
    window.addEventListener('resize', configureSize);

    const render = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      totalTimeSec += dt;

      const curBpm = bpmRef.current && bpmRef.current > 30 && wristRef.current !== false ? bpmRef.current : null;
      const curRr = rrRef.current && rrRef.current >= 300 && rrRef.current <= 2000 ? rrRef.current : null;
      const beatMs = curRr ?? (curBpm ? 60000 / curBpm : 1000);
      const isActive = curBpm !== null;

      // Advance sweeping write-head left-to-right
      if (isActive) {
        const pxDelta = speedPxPerSec * dt;
        const steps = Math.max(1, Math.ceil(pxDelta));
        const stepPx = pxDelta / steps;
        const stepMs = (dt * 1000) / steps;

        for (let s = 0; s < steps; s++) {
          beatElapsedMs = (beatElapsedMs + stepMs) % beatMs;
          const mv = computeClinicalEcgMv(beatElapsedMs, beatMs, totalTimeSec);
          const col = Math.min(width - 2, Math.max(sweepStart, Math.floor(sweepX)));
          values[col] = mv;
          written[col] = 1;
          sweepX += stepPx;
          if (sweepX >= width - 2) {
            sweepX = sweepStart;
          }
        }
      } else {
        beatElapsedMs = 0;
      }

      // 1. Dark clinical monitor background
      ctx.fillStyle = '#06090C';
      ctx.fillRect(0, 0, width, height);

      // 2. Dual-scale 1mm / 5mm ECG millimeter paper grid
      const minorStep = 8;
      const majorStep = 40;

      ctx.beginPath();
      ctx.strokeStyle = isActive ? hexToRgba(color, 0.045) : 'rgba(255, 255, 255, 0.025)';
      ctx.lineWidth = 0.75;
      for (let x = 0; x <= width; x += minorStep) {
        if (x % majorStep === 0) continue;
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
      }
      for (let y = 0; y <= height; y += minorStep) {
        if (y % majorStep === 0) continue;
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.strokeStyle = isActive ? hexToRgba(color, 0.11) : 'rgba(255, 255, 255, 0.055)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= width; x += majorStep) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
      }
      for (let y = 0; y <= height; y += majorStep) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
      }
      ctx.stroke();

      const midY = Math.round(height * 0.6);
      const scaleY = height * 0.44;

      // 3. Left-edge 1 mV square calibration pulse (x = 4..20)
      ctx.beginPath();
      ctx.strokeStyle = isActive ? hexToRgba(color, 0.35) : 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1.4;
      ctx.lineJoin = 'miter';
      const calTop = midY - scaleY * 0.7;
      ctx.moveTo(4, midY);
      ctx.lineTo(8, midY);
      ctx.lineTo(8, calTop);
      ctx.lineTo(16, calTop);
      ctx.lineTo(16, midY);
      ctx.lineTo(20, midY);
      ctx.stroke();

      // 4. Trace rendering
      if (!isActive) {
        // Strict Zero-Mock Standby: clean flat isoelectric baseline
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(161, 161, 170, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.moveTo(sweepStart, midY);
        ctx.lineTo(width - 6, midY);
        ctx.stroke();
      } else {
        const headCol = Math.min(width - 2, Math.max(sweepStart, Math.floor(sweepX)));
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 1.9;

        // Draw short segments with phosphor afterglow decay and 22px erase-bar gap ahead of sweepX
        const segLen = 6;
        for (let x = sweepStart; x < width - 2; x += segLen) {
          const distAhead = (x - headCol + traceWidth) % traceWidth;
          if (distAhead < eraseGapPx) continue;

          // Age ratio: 0 = oldest (behind erase gap), 1 = freshest (right behind write-head)
          const ageBehind = (headCol - x + traceWidth) % traceWidth;
          const freshness = 1 - Math.min(1, ageBehind / Math.max(1, traceWidth - eraseGapPx));
          const alpha = 0.24 + 0.76 * Math.pow(freshness, 1.35);

          let started = false;
          const xEnd = Math.min(width - 2, x + segLen);
          ctx.beginPath();
          for (let xi = x; xi <= xEnd; xi++) {
            const aheadXi = (xi - headCol + traceWidth) % traceWidth;
            if (aheadXi < eraseGapPx || !written[xi]) {
              started = false;
              continue;
            }
            const y = midY - values[xi] * scaleY;
            if (!started) {
              ctx.moveTo(xi, y);
              started = true;
            } else {
              ctx.lineTo(xi, y);
            }
          }
          if (freshness > 0.75) {
            ctx.shadowColor = hexToRgba(color, 0.75);
            ctx.shadowBlur = 7;
          } else {
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
          }
          ctx.strokeStyle = hexToRgba(color, alpha);
          ctx.stroke();
        }

        // Glowing phosphor write-head dot
        const headY = midY - values[headCol] * scaleY;
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        const glow = ctx.createRadialGradient(headCol, headY, 0.5, headCol, headY, 10);
        glow.addColorStop(0, hexToRgba(color, 0.85));
        glow.addColorStop(0.45, hexToRgba(color, 0.28));
        glow.addColorStop(1, hexToRgba(color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(headCol, headY, 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(headCol, headY, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', configureSize);
    };
  }, [height, speedPxPerSec, color]);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl bg-[#06090C] border border-white/[0.08] ${className}`}>
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height }}
        className="block w-full"
      />
      {showHud && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-2.5 py-1.5 text-[9px] font-mono tracking-wider">
          <span className="text-zinc-500" dir="ltr">
            LEAD I • 25 mm/s • 10 mm/mV
          </span>
          {isLive && effectiveDisplayRr !== null ? (
            <span className="font-bold" style={{ color }} dir="ltr">
              RR {effectiveDisplayRr} ms
            </span>
          ) : (
            <span className="text-zinc-500" dir="ltr">
              {onWrist === false ? 'OFF WRIST' : 'STANDBY'}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const PulsingHeartIcon: React.FC<{
  bpm?: number | null;
  size?: number;
  className?: string;
}> = ({ bpm, size = 16, className = '' }) => {
  const validBpm = bpm && bpm > 30 ? bpm : null;
  const pulseDuration = validBpm ? Math.max(0.35, 60 / validBpm) : 1.1;

  return (
    <motion.div
      animate={
        validBpm
          ? {
              scale: [1, 1.28, 0.95, 1.18, 1],
              filter: [
                'drop-shadow(0 0 2px rgba(255, 51, 68, 0.4))',
                'drop-shadow(0 0 10px rgba(255, 51, 68, 0.95))',
                'drop-shadow(0 0 4px rgba(255, 51, 68, 0.5))',
                'drop-shadow(0 0 9px rgba(255, 51, 68, 0.85))',
                'drop-shadow(0 0 2px rgba(255, 51, 68, 0.4))',
              ],
            }
          : { scale: 1, filter: 'none' }
      }
      transition={
        validBpm
          ? {
              duration: pulseDuration,
              repeat: Infinity,
              ease: 'easeInOut',
            }
          : undefined
      }
      className={`inline-flex items-center justify-center ${validBpm ? 'text-[#FF3344]' : 'text-zinc-600'} ${className}`}
    >
      <Heart style={{ width: size, height: size }} className={`${validBpm ? 'fill-current' : 'fill-none'} stroke-[2]`} />
    </motion.div>
  );
};

export const DynamicSvgEcgWave: React.FC<{
  className?: string;
  strokeColor?: string;
  height?: number;
}> = ({ className = '', strokeColor = '#00F0FF', height = 28 }) => {
  return (
    <div className={`relative w-full overflow-hidden ${className}`} style={{ height }}>
      <svg
        viewBox="0 0 300 40"
        preserveAspectRatio="none"
        className="w-full h-full stroke-current"
        style={{ color: strokeColor }}
      >
        <defs>
          <linearGradient id="ecgWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.2" />
            <stop offset="50%" stopColor={strokeColor} stopOpacity="1" />
            <stop offset="100%" stopColor="#16EC06" stopOpacity="0.8" />
          </linearGradient>
        </defs>
        <motion.path
          d="M 0 20 L 30 20 L 35 15 L 40 25 L 45 20 L 60 20 L 65 6 L 70 34 L 75 14 L 80 20 L 100 20 L 110 12 L 120 20 L 150 20 L 180 20 L 185 15 L 190 25 L 195 20 L 210 20 L 215 6 L 220 34 L 225 14 L 230 20 L 250 20 L 260 12 L 270 20 L 300 20"
          fill="none"
          stroke="url(#ecgWaveGrad)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, pathOffset: 0 }}
          animate={{
            pathLength: [0.6, 1, 0.6],
            pathOffset: [0, 1, 0],
          }}
          transition={{
            duration: 2.5,
            repeat: Infinity,
            ease: 'linear',
          }}
        />
      </svg>
    </div>
  );
};
