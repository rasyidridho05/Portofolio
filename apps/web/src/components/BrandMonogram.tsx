import { useId } from "react";

const PATH = "M145 117H736L927 406 737 670 934 963H736L426 521H627L727 406 628 282 266 289Z";

/** Monogram R hasil trace dari Logo.png, tanpa drop shadow light-mode. */
export function BrandMonogram({ className, sheen = false, label }: { className?: string; sheen?: boolean; label?: string }) {
  const id = useId();
  return (
    <svg
      viewBox="119 100 840 890"
      className={`group overflow-visible drop-shadow-[0_0_18px_rgba(236,238,240,0.08)] ${className ?? ""}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <defs>
        <linearGradient id={`${id}m`} gradientUnits="userSpaceOnUse" x1="145" y1="0" x2="934" y2="0">
          <stop offset="0" stopColor="#52555c" />
          <stop offset="0.57" stopColor="#eceef0" />
          <stop offset="0.8" stopColor="#8a8d94" />
          <stop offset="1" stopColor="#52555c" />
        </linearGradient>
        <linearGradient id={`${id}s`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <path d={PATH} />
        </clipPath>
      </defs>
      <path d={PATH} fill={`url(#${id}m)`} stroke="rgba(236,238,240,0.28)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      {sheen && (
        <g clipPath={`url(#${id}c)`}>
          <rect x="-200" y="100" width="180" height="900" fill={`url(#${id}s)`} className="transition-transform duration-700 group-hover:translate-x-[1300px] motion-reduce:hidden" />
        </g>
      )}
    </svg>
  );
}
