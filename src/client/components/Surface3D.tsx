import React, { useRef } from "react";
import { Leaf } from "lucide-react";

/**
 * Subtle layered 3D botanical emblem using CSS perspective and depth planes.
 */
export function BrandEmblem3D() {
  return (
    <span className="brand-3d-stage" aria-hidden="true">
      <span className="brand-3d-cube">
        <span className="brand-3d-back" />
        <span className="brand-3d-front">
          <Leaf size={17} strokeWidth={2.2} />
        </span>
      </span>
    </span>
  );
}

interface TiltCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: "section" | "main" | "div";
  children: React.ReactNode;
}

/**
 * Card surface with gentle desktop pointer-tracked 3D tilt and specular sheen.
 * Automatically inert on touch pointers and when prefers-reduced-motion is enabled.
 */
export function TiltCard({
  as = "section",
  className = "",
  children,
  style,
  ...rest
}: TiltCardProps) {
  const ref = useRef<HTMLElement | null>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse") return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotateY = (px - 0.5) * 4;
    const rotateX = (0.5 - py) * 4;
    el.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
    el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
  }

  function handlePointerLeave() {
    const el = ref.current;
    if (!el) return;
    el.style.transform = "";
  }

  const Tag = as;
  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={`card tilt-3d-card ${className}`.trim()}
      style={style}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      {...rest}
    >
      <span className="tilt-3d-sheen" aria-hidden="true" />
      {children}
    </Tag>
  );
}

interface CompletionRing3DProps {
  completed: number;
  total: number;
}

/**
 * Tactile 3D-cushioned radial progress ring matching the Quiet Steps aesthetic.
 */
export function CompletionRing3D({ completed, total }: CompletionRing3DProps) {
  const size = 168;
  const stroke = 16;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? Math.min(1, Math.max(0, completed / total)) : 0;
  const offset = circumference * (1 - ratio);

  return (
    <div
      className="ring-3d-wrap"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={Math.max(total, 1)}
      aria-valuenow={completed}
      aria-label={
        total === 0
          ? "No habits scheduled for this day"
          : `${completed} of ${total} scheduled habits complete`
      }
    >
      <div className="ring-3d-shell">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="ring-3d-svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="ring-sage-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#327a5b" />
              <stop offset="100%" stopColor="#21563f" />
            </linearGradient>
          </defs>
          {/* Base clay track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#e7e0d2"
            strokeWidth={stroke}
          />
          {/* Animated sage arc */}
          {total > 0 && completed > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="url(#ring-sage-grad)"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              className="ring-3d-arc"
            />
          )}
        </svg>

        <div className="ring-3d-core">
          {total === 0 ? (
            <>
              <span className="ring-3d-count" style={{ fontSize: "1.1rem" }}>
                Rest day
              </span>
              <span className="ring-3d-sub">0 scheduled</span>
            </>
          ) : (
            <>
              <span className="ring-3d-count">
                {completed} of {total}
              </span>
              <span className="ring-3d-sub">complete</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
