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
  const icon = (
    <>
      <defs>
        <linearGradient id={id + "-tile"} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#145BFF" />
          <stop offset="55%" stopColor="#087BFA" />
          <stop offset="100%" stopColor="#08C8E8" />
        </linearGradient>
        <linearGradient id={id + "-arrow"} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#08D9F2" />
          <stop offset="100%" stopColor="#28A8FF" />
        </linearGradient>
        <linearGradient id={id + "-pay"} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#147BFF" />
          <stop offset="100%" stopColor="#08BFEA" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="94" height="94" rx="25" fill={`url(#${id}-tile)`} />
      <path
        d="M69 25H43c-8 0-13 5-15 13l-3 10h39c-3 7-8 11-16 11H22l-4 13c-2 7 2 11 9 11h27c17 0 28-8 34-23l9-24H69Z"
        fill="#FFFFFF"
      />
      <path
        d="M13 65c15-14 32-20 52-20h9l-8-9 29 3-17 24-1-10h-9c-20 0-37 5-55 17Z"
        fill={`url(#${id}-arrow)`}
      />
    </>
  );

  return (
    <svg
      className={className + " easepay-logo" + (inverse ? " easepay-logo-inverse" : "")}
      viewBox={compact ? "0 0 100 100" : "0 0 470 112"}
      role="img"
      aria-label="EasePay"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid meet"
    >
      {compact ? (
        icon
      ) : (
        <>
          <svg x="0" y="6" width="100" height="100" viewBox="0 0 100 100">
            {icon}
          </svg>
          <text
            x="119"
            y="74"
            fontFamily="Manrope, Inter, Arial, sans-serif"
            fontSize="51"
            fontWeight="850"
            letterSpacing="-2.2"
            fill={inverse ? "#FFFFFF" : "#101B32"}
          >
            EASE<tspan fill={`url(#${id}-pay)`}>PAY</tspan>
          </text>
        </>
      )}
    </svg>
  );
}
