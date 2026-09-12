"use client";

import { useEffect, useRef } from "react";

export type OrbState = "idle" | "thinking" | "talking" | "happy" | "calm" | "alert";

const STATE_CONFIG: Record<
  OrbState,
  {
    hue: number;
    secondHue: number;
    warmHue: number;
    glowIntensity: number;
    rotationSpeed: number;
    pulseSpeed: string;
    label: string;
  }
> = {
  idle: {
    hue: 172,
    secondHue: 246,
    warmHue: 38,
    glowIntensity: 0.72,
    rotationSpeed: 1,
    pulseSpeed: "4.8s",
    label: "Ready",
  },
  thinking: {
    hue: 192,
    secondHue: 286,
    warmHue: 52,
    glowIntensity: 0.92,
    rotationSpeed: 1.75,
    pulseSpeed: "2.6s",
    label: "Thinking",
  },
  talking: {
    hue: 34,
    secondHue: 174,
    warmHue: 18,
    glowIntensity: 1,
    rotationSpeed: 1.45,
    pulseSpeed: "1.15s",
    label: "Speaking",
  },
  happy: {
    hue: 138,
    secondHue: 32,
    warmHue: 64,
    glowIntensity: 0.95,
    rotationSpeed: 1.15,
    pulseSpeed: "3.3s",
    label: "Happy",
  },
  calm: {
    hue: 168,
    secondHue: 212,
    warmHue: 78,
    glowIntensity: 0.56,
    rotationSpeed: 0.68,
    pulseSpeed: "6.4s",
    label: "Calm",
  },
  alert: {
    hue: 18,
    secondHue: 350,
    warmHue: 52,
    glowIntensity: 1,
    rotationSpeed: 2.25,
    pulseSpeed: "1.6s",
    label: "Alert",
  },
};

export function Orb({
  size = 260,
  state = "idle",
  className,
}: {
  size?: number;
  state?: OrbState;
  className?: string;
}) {
  const config = STATE_CONFIG[state];

  return (
    <div
      className={`orb-root ${className ?? ""}`}
      data-state={state}
      style={{
        width: size,
        height: size,
        ["--orb-hue" as string]: config.hue,
        ["--orb-second-hue" as string]: config.secondHue,
        ["--orb-warm-hue" as string]: config.warmHue,
        ["--orb-glow" as string]: config.glowIntensity,
        ["--orb-rotate-speed" as string]: config.rotationSpeed,
        ["--orb-pulse-speed" as string]: config.pulseSpeed,
      }}
      role="img"
      aria-label={`Solen - ${config.label}`}
    >
      <div className="orb-aura" />
      <div className="orb-ring orb-ring-outer" />
      <div className="orb-ring orb-ring-inner" />
      <div className="orb-sphere">
        <LiquidParticleField state={state} hue={config.hue} secondHue={config.secondHue} />
        <div className="orb-shadow-volume" />
        <div className="orb-core" />
        <div className="orb-current orb-current-a" />
        <div className="orb-current orb-current-b" />
        <div className="orb-current orb-current-c" />
        <div className="orb-nebula orb-nebula-a" />
        <div className="orb-nebula orb-nebula-b" />
        <div className="orb-particle-field orb-particle-field-a" />
        <div className="orb-particle-field orb-particle-field-b" />
        <div className="orb-liquid-beads orb-liquid-beads-a" />
        <div className="orb-liquid-beads orb-liquid-beads-b" />
        <div className="orb-depth" />
        <div className="orb-flecks" />
        <div className="orb-caustic" />
        <div className="orb-glass" />
        <div className="orb-highlight" />
        <div className="orb-rim" />
      </div>
      <div className="orb-signal orb-signal-a" />
      <div className="orb-signal orb-signal-b" />

      <style>{`
        .orb-root {
          position: relative;
          display: grid;
          place-items: center;
          aspect-ratio: 1;
          border-radius: 50%;
          isolation: isolate;
          flex-shrink: 0;
        }

        .orb-aura {
          position: absolute;
          inset: -34%;
          border-radius: 50%;
          background:
            radial-gradient(circle at 50% 50%, oklch(0.78 0.15 var(--orb-hue) / calc(24% * var(--orb-glow))), transparent 52%),
            conic-gradient(from 160deg, transparent, oklch(0.72 0.14 var(--orb-warm-hue) / calc(24% * var(--orb-glow))), transparent, oklch(0.7 0.14 var(--orb-second-hue) / calc(22% * var(--orb-glow))), transparent);
          filter: blur(22px) saturate(1.25);
          animation: orb-aura-turn calc(22s / var(--orb-rotate-speed)) linear infinite;
          z-index: -3;
        }

        .orb-aura::after {
          content: "";
          position: absolute;
          inset: 24%;
          border-radius: 50%;
          background: radial-gradient(circle, oklch(0.82 0.14 var(--orb-hue) / 18%), transparent 62%);
          filter: blur(18px);
        }

        .orb-ring {
          position: absolute;
          border-radius: 50%;
          pointer-events: none;
        }

        .orb-ring-outer {
          inset: -9%;
          border: 1px solid oklch(0.84 0.1 var(--orb-hue) / 22%);
          box-shadow:
            0 0 30px oklch(0.74 0.15 var(--orb-hue) / calc(26% * var(--orb-glow))),
            0 0 96px oklch(0.64 0.14 var(--orb-second-hue) / calc(22% * var(--orb-glow))),
            inset 0 0 24px oklch(1 0 0 / 8%);
          animation: orb-breathe var(--orb-pulse-speed) ease-in-out infinite;
          z-index: -1;
        }

        .orb-ring-inner {
          inset: 1.5%;
          border: 1px solid oklch(1 0 0 / 14%);
          box-shadow: inset 0 0 26px oklch(1 0 0 / 7%);
          opacity: 0.8;
          z-index: 3;
        }

        .orb-sphere {
          position: relative;
          width: 100%;
          height: 100%;
          overflow: hidden;
          border-radius: 50%;
          background:
            radial-gradient(circle at 31% 21%, oklch(0.98 0.03 96 / 90%) 0 5%, transparent 18%),
            radial-gradient(circle at 38% 29%, oklch(0.88 0.15 var(--orb-hue) / 92%) 0%, transparent 31%),
            radial-gradient(circle at 63% 42%, oklch(0.65 0.16 var(--orb-second-hue) / 46%) 0%, transparent 27%),
            radial-gradient(circle at 72% 76%, oklch(0.08 0.06 var(--orb-second-hue) / 78%) 0%, transparent 52%),
            linear-gradient(145deg, oklch(0.39 0.15 var(--orb-hue)), oklch(0.17 0.09 var(--orb-second-hue)) 58%, oklch(0.075 0.04 240));
          box-shadow:
            inset 22px 18px 38px oklch(1 0 0 / 16%),
            inset -42px -34px 62px oklch(0.02 0.03 245 / 78%),
            inset 0 0 0 1px oklch(1 0 0 / 14%),
            0 42px 88px oklch(0 0 0 / 46%);
          transform: translateZ(0);
        }

        .orb-core,
        .orb-current,
        .orb-nebula,
        .orb-flecks,
        .orb-particle-field,
        .orb-liquid-beads,
        .orb-particle-canvas,
        .orb-depth,
        .orb-caustic,
        .orb-glass,
        .orb-highlight,
        .orb-rim,
        .orb-shadow-volume {
          position: absolute;
          inset: 0;
          border-radius: 50%;
        }

        .orb-particle-canvas {
          width: 100%;
          height: 100%;
          z-index: 5;
          opacity: 0.9;
          filter: saturate(1.18) contrast(1.05);
          pointer-events: none;
        }

        .orb-shadow-volume {
          background:
            radial-gradient(ellipse at 28% 20%, transparent 0 18%, oklch(1 0 0 / 9%) 25%, transparent 38%),
            radial-gradient(ellipse at 77% 84%, oklch(0 0 0 / 34%), transparent 58%),
            radial-gradient(circle at 50% 54%, transparent 0 56%, oklch(0 0 0 / 18%) 78%, oklch(0 0 0 / 44%) 100%);
          z-index: 8;
          pointer-events: none;
        }

        .orb-core {
          inset: 18%;
          background:
            radial-gradient(circle at 55% 47%, oklch(0.98 0.13 var(--orb-warm-hue) / 58%) 0 8%, transparent 30%),
            radial-gradient(ellipse at 44% 42%, oklch(0.82 0.18 var(--orb-hue) / 55%), transparent 58%),
            radial-gradient(circle at 62% 61%, oklch(0.74 0.15 var(--orb-second-hue) / 36%), transparent 55%);
          filter: blur(14px) saturate(1.28);
          animation: orb-core-pulse var(--orb-pulse-speed) ease-in-out infinite, orb-core-float calc(9s / var(--orb-rotate-speed)) ease-in-out infinite;
          mix-blend-mode: screen;
        }

        .orb-current {
          inset: -18%;
          mix-blend-mode: screen;
          filter: blur(0.3px);
        }

        .orb-current-a {
          background:
            radial-gradient(ellipse at 41% 30%, oklch(0.9 0.11 var(--orb-hue) / 35%), transparent 38%),
            conic-gradient(from 22deg, transparent 0 14%, oklch(0.82 0.16 var(--orb-hue) / 28%) 20%, transparent 30% 52%, oklch(0.72 0.13 var(--orb-warm-hue) / 24%) 62%, transparent 74% 100%);
          clip-path: ellipse(45% 62% at 47% 46%);
          animation: orb-current-turn-a calc(18s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-current-b {
          background:
            radial-gradient(ellipse at 64% 46%, oklch(0.76 0.14 var(--orb-second-hue) / 32%), transparent 34%),
            conic-gradient(from 210deg, transparent 0 18%, oklch(0.76 0.14 var(--orb-second-hue) / 24%) 28%, transparent 38% 64%, oklch(0.8 0.12 var(--orb-hue) / 18%) 74%, transparent 86% 100%);
          clip-path: ellipse(58% 42% at 56% 53%);
          animation: orb-current-turn-b calc(22s / var(--orb-rotate-speed)) ease-in-out infinite reverse;
        }

        .orb-current-c {
          background:
            linear-gradient(120deg, transparent 10%, oklch(0.93 0.06 100 / 18%) 32%, transparent 44%),
            linear-gradient(300deg, transparent 18%, oklch(0.77 0.13 var(--orb-warm-hue) / 20%) 44%, transparent 58%);
          opacity: 0.78;
          animation: orb-current-drift calc(8s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-nebula {
          inset: 7%;
          mix-blend-mode: screen;
          filter: blur(16px) saturate(1.35);
          opacity: 0.72;
        }

        .orb-nebula-a {
          background:
            radial-gradient(ellipse at 33% 32%, oklch(0.9 0.12 var(--orb-hue) / 35%), transparent 38%),
            radial-gradient(ellipse at 70% 62%, oklch(0.74 0.13 var(--orb-warm-hue) / 20%), transparent 44%);
          animation: orb-nebula-float-a calc(12s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-nebula-b {
          background:
            radial-gradient(ellipse at 62% 28%, oklch(0.82 0.12 var(--orb-second-hue) / 28%), transparent 36%),
            radial-gradient(ellipse at 43% 72%, oklch(0.88 0.1 var(--orb-hue) / 20%), transparent 42%);
          animation: orb-nebula-float-b calc(15s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-particle-field {
          inset: 9%;
          mix-blend-mode: screen;
          pointer-events: none;
        }

        .orb-particle-field-a {
          background-image:
            radial-gradient(circle at 25% 36%, oklch(0.98 0.04 96 / 72%) 0 1.8%, transparent 2.7%),
            radial-gradient(circle at 42% 29%, oklch(0.86 0.16 var(--orb-hue) / 58%) 0 1.3%, transparent 2.2%),
            radial-gradient(circle at 55% 45%, oklch(0.92 0.08 var(--orb-warm-hue) / 45%) 0 1.4%, transparent 2.4%),
            radial-gradient(circle at 67% 32%, oklch(0.82 0.13 var(--orb-second-hue) / 48%) 0 1.1%, transparent 2%),
            radial-gradient(circle at 39% 70%, oklch(0.88 0.11 var(--orb-hue) / 44%) 0 1.5%, transparent 2.6%);
          filter: blur(0.7px);
          animation: orb-particles-drift-a calc(10s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-particle-field-b {
          background-image:
            radial-gradient(circle at 71% 61%, oklch(0.98 0.03 96 / 50%) 0 2.1%, transparent 3%),
            radial-gradient(circle at 31% 55%, oklch(0.82 0.13 var(--orb-second-hue) / 38%) 0 1.2%, transparent 2.2%),
            radial-gradient(circle at 51% 78%, oklch(0.94 0.08 var(--orb-warm-hue) / 34%) 0 1.4%, transparent 2.4%),
            radial-gradient(circle at 78% 43%, oklch(0.8 0.14 var(--orb-hue) / 38%) 0 1%, transparent 1.9%);
          filter: blur(1.2px);
          opacity: 0.86;
          animation: orb-particles-drift-b calc(14s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-liquid-beads {
          inset: 4%;
          mix-blend-mode: screen;
          pointer-events: none;
        }

        .orb-liquid-beads-a {
          background-image:
            radial-gradient(circle at 31% 27%, oklch(0.99 0.03 98 / 82%) 0 3.6%, oklch(0.86 0.12 var(--orb-hue) / 30%) 4.8%, transparent 6.3%),
            radial-gradient(circle at 54% 43%, oklch(0.88 0.15 var(--orb-hue) / 70%) 0 2.9%, oklch(1 0 0 / 18%) 4.1%, transparent 5.8%),
            radial-gradient(circle at 69% 56%, oklch(0.76 0.13 var(--orb-second-hue) / 58%) 0 3.2%, oklch(0.96 0.04 98 / 16%) 4.4%, transparent 6%),
            radial-gradient(circle at 42% 68%, oklch(0.9 0.1 var(--orb-warm-hue) / 62%) 0 2.8%, oklch(1 0 0 / 14%) 4%, transparent 5.6%);
          filter: blur(0.5px) drop-shadow(0 0 7px oklch(0.78 0.15 var(--orb-hue) / 32%));
          animation: orb-liquid-beads-a calc(8.5s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-liquid-beads-b {
          background-image:
            radial-gradient(circle at 22% 51%, oklch(0.78 0.14 var(--orb-second-hue) / 52%) 0 2.5%, transparent 4.6%),
            radial-gradient(circle at 61% 25%, oklch(0.96 0.05 96 / 54%) 0 2.1%, transparent 4%),
            radial-gradient(circle at 76% 37%, oklch(0.82 0.14 var(--orb-hue) / 48%) 0 1.9%, transparent 3.8%),
            radial-gradient(circle at 56% 77%, oklch(0.95 0.08 var(--orb-warm-hue) / 42%) 0 2.3%, transparent 4.2%),
            radial-gradient(circle at 37% 42%, oklch(0.9 0.12 var(--orb-hue) / 40%) 0 1.7%, transparent 3.5%);
          filter: blur(1px) drop-shadow(0 0 5px oklch(0.8 0.13 var(--orb-warm-hue) / 24%));
          opacity: 0.88;
          animation: orb-liquid-beads-b calc(11s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-depth {
          background:
            radial-gradient(ellipse at 32% 18%, oklch(1 0 0 / 28%), transparent 24%),
            radial-gradient(ellipse at 48% 64%, transparent 28%, oklch(0 0 0 / 28%) 74%),
            linear-gradient(115deg, oklch(1 0 0 / 16%), transparent 22% 58%, oklch(0 0 0 / 22%));
          mix-blend-mode: soft-light;
        }

        .orb-caustic {
          inset: -8%;
          background:
            conic-gradient(from 48deg, transparent 0 12%, oklch(1 0 0 / 18%) 14%, transparent 18% 42%, oklch(0.9 0.12 var(--orb-hue) / 22%) 48%, transparent 56% 100%),
            linear-gradient(68deg, transparent 18%, oklch(0.98 0.04 92 / 18%) 39%, transparent 47%);
          filter: blur(1px);
          mix-blend-mode: screen;
          opacity: 0.72;
          animation: orb-caustic-turn calc(13s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-flecks {
          background-image:
            radial-gradient(circle at 27% 38%, oklch(0.98 0.03 95 / 38%) 0 1%, transparent 1.6%),
            radial-gradient(circle at 63% 28%, oklch(0.84 0.14 var(--orb-hue) / 30%) 0 0.9%, transparent 1.4%),
            radial-gradient(circle at 43% 73%, oklch(0.82 0.11 var(--orb-warm-hue) / 25%) 0 1.2%, transparent 1.9%),
            radial-gradient(circle at 74% 58%, oklch(0.82 0.12 var(--orb-second-hue) / 22%) 0 0.9%, transparent 1.5%),
            radial-gradient(circle at 52% 48%, oklch(0.96 0.04 92 / 16%) 0 0.7%, transparent 1.3%);
          animation: orb-flecks-drift calc(24s / var(--orb-rotate-speed)) ease-in-out infinite;
          mix-blend-mode: screen;
        }

        .orb-glass {
          background:
            radial-gradient(ellipse at 28% 18%, oklch(1 0 0 / 46%), transparent 0 18%, transparent 55%),
            radial-gradient(ellipse at 72% 80%, oklch(0 0 0 / 38%), transparent 54%),
            linear-gradient(135deg, oklch(1 0 0 / 18%), transparent 34%, oklch(1 0 0 / 7%) 64%, transparent);
          mix-blend-mode: screen;
          opacity: 0.76;
        }

        .orb-highlight {
          top: 9%;
          left: 18%;
          width: 44%;
          height: 30%;
          background: radial-gradient(ellipse at 42% 42%, oklch(1 0 0 / 52%), oklch(1 0 0 / 12%) 42%, transparent 72%);
          filter: blur(6px);
          animation: orb-highlight-shift calc(var(--orb-pulse-speed) * 1.5) ease-in-out infinite;
        }

        .orb-rim {
          box-shadow:
            inset 0 0 0 1px oklch(1 0 0 / 18%),
            inset -12px -14px 28px oklch(0 0 0 / 38%),
            inset 16px 12px 30px oklch(1 0 0 / 10%),
            0 0 0 1px oklch(0.9 0.08 var(--orb-hue) / 18%);
        }

        .orb-signal {
          position: absolute;
          border-radius: 999px;
          pointer-events: none;
          z-index: 4;
          opacity: 0.55;
        }

        .orb-signal-a {
          inset: 12% -2% auto;
          height: 34%;
          border-top: 1px solid oklch(0.9 0.08 var(--orb-hue) / 28%);
          transform: rotate(-16deg);
          animation: orb-signal-sweep calc(6s / var(--orb-rotate-speed)) ease-in-out infinite;
        }

        .orb-signal-b {
          inset: auto 5% 11%;
          height: 30%;
          border-bottom: 1px solid oklch(0.86 0.08 var(--orb-warm-hue) / 24%);
          transform: rotate(18deg);
          animation: orb-signal-sweep calc(7.4s / var(--orb-rotate-speed)) ease-in-out infinite reverse;
        }

        .orb-root[data-state="thinking"] .orb-sphere {
          animation: orb-thinking 2.2s ease-in-out infinite;
        }

        .orb-root[data-state="talking"] .orb-sphere {
          animation: orb-talking 0.74s ease-in-out infinite;
        }

        .orb-root[data-state="alert"] .orb-ring-outer {
          animation: orb-alert 1.4s ease-in-out infinite;
        }

        @keyframes orb-aura-turn {
          from { transform: rotate(0deg) scale(1); }
          50% { transform: rotate(180deg) scale(1.05); }
          to { transform: rotate(360deg) scale(1); }
        }

        @keyframes orb-breathe {
          0%, 100% { opacity: 0.72; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.035); }
        }

        @keyframes orb-core-pulse {
          0%, 100% { opacity: 0.68; transform: scale(0.96); }
          50% { opacity: 1; transform: scale(1.08); }
        }

        @keyframes orb-current-turn-a {
          0%, 100% { transform: translate3d(-2%, 1%, 0) rotate(-12deg) scale(1.04); }
          50% { transform: translate3d(3%, -3%, 0) rotate(18deg) scale(1.1); }
        }

        @keyframes orb-current-turn-b {
          0%, 100% { transform: translate3d(2%, -1%, 0) rotate(10deg) scale(1.02); }
          50% { transform: translate3d(-4%, 3%, 0) rotate(-20deg) scale(1.08); }
        }

        @keyframes orb-current-drift {
          0%, 100% { transform: translate3d(-2%, 1%, 0) rotate(-5deg); }
          50% { transform: translate3d(3%, -2%, 0) rotate(8deg); }
        }

        @keyframes orb-caustic-turn {
          0%, 100% { transform: rotate(-8deg) scale(1.02); opacity: 0.58; }
          50% { transform: rotate(14deg) scale(1.08); opacity: 0.86; }
        }

        @keyframes orb-flecks-drift {
          0%, 100% { transform: translate3d(-1%, 1%, 0) scale(1); }
          50% { transform: translate3d(2%, -2%, 0) scale(1.04); }
        }

        @keyframes orb-highlight-shift {
          0%, 100% { opacity: 0.72; transform: translate3d(0, 0, 0); }
          50% { opacity: 0.95; transform: translate3d(4%, 2%, 0); }
        }

        @keyframes orb-core-float {
          0%, 100% { transform: translate3d(-1%, 1%, 0) scale(0.98); }
          50% { transform: translate3d(2%, -2%, 0) scale(1.05); }
        }

        @keyframes orb-nebula-float-a {
          0%, 100% { transform: translate3d(-4%, 2%, 0) rotate(-8deg) scale(1); }
          50% { transform: translate3d(5%, -3%, 0) rotate(9deg) scale(1.08); }
        }

        @keyframes orb-nebula-float-b {
          0%, 100% { transform: translate3d(3%, -2%, 0) rotate(11deg) scale(1.02); }
          50% { transform: translate3d(-5%, 4%, 0) rotate(-7deg) scale(1.1); }
        }

        @keyframes orb-particles-drift-a {
          0%, 100% { transform: translate3d(-3%, 2%, 0) scale(0.98); opacity: 0.74; }
          45% { transform: translate3d(4%, -3%, 0) scale(1.08); opacity: 1; }
        }

        @keyframes orb-particles-drift-b {
          0%, 100% { transform: translate3d(4%, -2%, 0) scale(1.02); opacity: 0.58; }
          50% { transform: translate3d(-4%, 4%, 0) scale(1.12); opacity: 0.92; }
        }

        @keyframes orb-liquid-beads-a {
          0%, 100% { transform: translate3d(-2%, 3%, 0) scale(0.98); opacity: 0.82; }
          35% { transform: translate3d(3%, -4%, 0) scale(1.08); opacity: 1; }
          70% { transform: translate3d(5%, 1%, 0) scale(1.02); opacity: 0.9; }
        }

        @keyframes orb-liquid-beads-b {
          0%, 100% { transform: translate3d(4%, -3%, 0) scale(1.04); opacity: 0.68; }
          50% { transform: translate3d(-5%, 4%, 0) scale(1.14); opacity: 0.96; }
        }

        @keyframes orb-signal-sweep {
          0%, 100% { opacity: 0.24; transform: rotate(-16deg) translateY(0); }
          50% { opacity: 0.72; transform: rotate(-10deg) translateY(4%); }
        }

        @keyframes orb-thinking {
          0%, 100% { transform: scale(1) rotate(0deg); }
          35% { transform: scale(1.018) rotate(0.7deg); }
          70% { transform: scale(0.99) rotate(-0.45deg); }
        }

        @keyframes orb-talking {
          0%, 100% { transform: scale(1); }
          45% { transform: scale(1.028); }
        }

        @keyframes orb-alert {
          0%, 100% { opacity: 0.64; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.07); }
        }

        @media (max-width: 640px) {
          .orb-root {
            width: min(74vw, 280px) !important;
            height: min(74vw, 280px) !important;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .orb-aura,
          .orb-ring-outer,
          .orb-core,
          .orb-current-a,
          .orb-current-b,
          .orb-current-c,
          .orb-nebula-a,
          .orb-nebula-b,
          .orb-particle-field-a,
          .orb-particle-field-b,
          .orb-liquid-beads-a,
          .orb-liquid-beads-b,
          .orb-caustic,
          .orb-flecks,
          .orb-highlight,
          .orb-signal-a,
          .orb-signal-b,
          .orb-root[data-state="thinking"] .orb-sphere,
          .orb-root[data-state="talking"] .orb-sphere,
          .orb-root[data-state="alert"] .orb-ring-outer {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}

function LiquidParticleField({
  state,
  hue,
  secondHue,
}: {
  state: OrbState;
  hue: number;
  secondHue: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext("2d", { alpha: true });
    if (!context) return;

    const canvasEl = canvas;
    const ctx = context;
    let animationFrame = 0;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const particleCount = reduceMotion ? 20 : 46;
    const speedMultiplier =
      state === "thinking" ? 1.35 : state === "talking" ? 1.55 : state === "alert" ? 1.75 : 1;
    const particles = Array.from({ length: particleCount }, (_, index) => {
      const angle = (Math.PI * 2 * index) / particleCount;
      const radius = 0.12 + ((index * 37) % 100) / 100 * 0.34;
      return {
        x: 0.5 + Math.cos(angle) * radius,
        y: 0.5 + Math.sin(angle) * radius,
        vx: Math.sin(index * 2.17) * 0.0009,
        vy: Math.cos(index * 1.83) * 0.0009,
        radius: 3.6 + ((index * 19) % 100) / 100 * 7.5,
        phase: index * 0.43,
        hue: index % 3 === 0 ? hue : index % 3 === 1 ? secondHue : 92,
      };
    });

    function resize() {
      const rect = canvasEl.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvasEl.width = Math.max(1, Math.floor(rect.width * dpr));
      canvasEl.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw(time: number) {
      const rect = canvasEl.getBoundingClientRect();
      const displayWidth = rect.width;
      const displayHeight = rect.height;
      ctx.clearRect(0, 0, displayWidth, displayHeight);
      ctx.globalCompositeOperation = "lighter";

      const centerX = 0.5;
      const centerY = 0.5;
      const t = time * 0.001;

      for (const particle of particles) {
        if (!reduceMotion) {
          const swirlX = Math.sin(t * 0.55 + particle.phase) * 0.00065 * speedMultiplier;
          const swirlY = Math.cos(t * 0.48 + particle.phase * 1.2) * 0.00065 * speedMultiplier;
          particle.vx += swirlX;
          particle.vy += swirlY;

          const dx = particle.x - centerX;
          const dy = particle.y - centerY;
          const distance = Math.max(0.001, Math.hypot(dx, dy));
          if (distance > 0.43) {
            particle.vx -= dx * 0.0017;
            particle.vy -= dy * 0.0017;
          }

          particle.vx *= 0.985;
          particle.vy *= 0.985;
          particle.x += particle.vx * speedMultiplier;
          particle.y += particle.vy * speedMultiplier;
        }

        const px = particle.x * displayWidth;
        const py = particle.y * displayHeight;
        const beadRadius =
          particle.radius * (0.85 + Math.sin(t * 1.4 + particle.phase) * 0.18);
        const gradient = ctx.createRadialGradient(
          px - beadRadius * 0.35,
          py - beadRadius * 0.35,
          beadRadius * 0.15,
          px,
          py,
          beadRadius * 1.9
        );
        gradient.addColorStop(0, `hsla(${particle.hue}, 100%, 94%, 0.88)`);
        gradient.addColorStop(0.28, `hsla(${particle.hue}, 100%, 68%, 0.52)`);
        gradient.addColorStop(1, `hsla(${particle.hue}, 100%, 52%, 0)`);

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(px, py, beadRadius * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < particles.length; i += 1) {
        for (let j = i + 1; j < particles.length; j += 1) {
          const a = particles[i];
          const b = particles[j];
          const dx = (a.x - b.x) * displayWidth;
          const dy = (a.y - b.y) * displayHeight;
          const distance = Math.hypot(dx, dy);
          if (distance > displayWidth * 0.16) continue;

          ctx.strokeStyle = `hsla(${hue}, 100%, 76%, ${0.11 * (1 - distance / (displayWidth * 0.16))})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x * displayWidth, a.y * displayHeight);
          ctx.lineTo(b.x * displayWidth, b.y * displayHeight);
          ctx.stroke();
        }
      }

      animationFrame = requestAnimationFrame(draw);
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvasEl);
    animationFrame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animationFrame);
      observer.disconnect();
    };
  }, [hue, secondHue, state]);

  return <canvas ref={canvasRef} className="orb-particle-canvas" aria-hidden="true" />;
}
