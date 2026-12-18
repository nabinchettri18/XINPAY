import React from "react";

type EasePayLogoProps = {
  className?: string;
  compact?: boolean;
  inverse?: boolean;
};

/**
 * Uses the approved transparent EASEPAY artwork rather than a hand-drawn SVG.
 * The source image includes the complete icon and wordmark; compact mode keeps
 * the same artwork and lets the caller size/crop it with its own layout.
 */
export default function EasePayLogo({
  className = "",
  compact = false,
}: EasePayLogoProps) {
  return (
    <img
      className={className + " easepay-logo"}
      src="/images/easepay-logo.png"
      alt="EASEPAY"
      role="img"
      decoding="async"
      draggable={false}
      style={{
        display: "block",
        width: compact ? "100%" : "100%",
        height: "auto",
        objectFit: "contain",
        objectPosition: "center",
      }}
    />
  );
}
