import React, { useId } from "react";

export default function EasePayLogo({
  className = "",
  compact = false,
  inverse = false,
}: {
  className?: string;
  compact?: boolean;
  inverse?: boolean;
}) {
  const id = "easepay-brand-" + useId().replace(/:/g, "");
  return (
    <svg
      className={className + " easepay-logo" + (inverse ? " easepay-logo-inverse" : "")}
      viewBox={compact ? "0 0 100 100" : "0 0 470 112"}
      role="img"
      aria-label="EasePay"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id={id + "-tile"} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#087BFF" />
          <stop offset="55%" stopColor="#0649E8" />
          <stop offset="100%" stopColor="#06C8E8" />
        </linearGradient>
        <linearGradient id={id + "-swoosh"} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#08DDF2" />
          <stop offset="58%" stopColor="#078BFF" />
          <stop offset="100%" stopColor="#27E5F0" />
        </linearGradient>
        <linearGradient id={id + "-pay"} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1684FF" />
          <stop offset="100%" stopColor="#08C9E8" />
        </linearGradient>
      </defs>
      {compact ? (
        <>
          <rect x="2" y="2" width="96" height="96" rx="25" fill={`url(#${id}-tile)`} />
          <path d="M70 23H39C28 23 21 30 18 42L10 77H31L37 52C38 47 41 44 47 44H70L75 23Z" fill="#fff"/>
          <path d="M29 58H70L65 78H24L29 58Z" fill="#fff"/>
          <path d="M12 70C29 53 47 46 70 46H78L72 37L94 42L79 63L78 55H70C49 55 31 61 12 78Z" fill={`url(#${id}-swoosh)`}/>
        </>
      ) : (
        <>
          <svg x="0" y="6" width="100" height="100" viewBox="0 0 100 100">
            <rect x="2" y="2" width="96" height="96" rx="25" fill={`url(#${id}-tile)`} />
            <path d="M70 23H39C28 23 21 30 18 42L10 77H31L37 52C38 47 41 44 47 44H70L75 23Z" fill="#fff"/>
            <path d="M29 58H70L65 78H24L29 58Z" fill="#fff"/>
            <path d="M12 70C29 53 47 46 70 46H78L72 37L94 42L79 63L78 55H70C49 55 31 61 12 78Z" fill={`url(#${id}-swoosh)`}/>
          </svg>
          <text
            x="116"
            y="75"
            fontFamily="Inter, Manrope, Arial, sans-serif"
            fontSize="53"
            fontWeight="900"
            letterSpacing="-2.5"
            fill={inverse ? "#FFFFFF" : "#101B32"}
          >
            EASE<tspan fill={`url(#${id}-pay)`}>PAY</tspan>
          </text>
        </>
      )}
    </svg>
  );
}
