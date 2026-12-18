import React, { useId } from "react";

export default function EasePayLogo({className="",compact=false,inverse=false}:{className?:string;compact?:boolean;inverse?:boolean}) {
  const id="easepay-brand-"+useId().replace(/:/g,"");
  const emblem=<>
    <rect x="2" y="2" width="96" height="96" rx="24" fill={`url(#${id}-tile)`}/>
    <path d="M73 20H39C26 20 19 27 16 41L9 80H77L81 62H33L36 54H69L73 38H40L42 35H69L73 20Z" fill="#FFFFFF"/>
    <path d="M8 67C25 52 45 45 68 45H77L71 36L96 41L79 65L78 54H68C45 54 27 61 10 78Z" fill={`url(#${id}-swoosh)`}/>
  </>;
  return <svg className={className+" easepay-logo"+(inverse?" easepay-logo-inverse":"")} viewBox={compact?"0 0 100 100":"0 0 500 112"} role="img" aria-label="EasePay" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id={id+"-tile"} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#087BFF"/><stop offset="55%" stopColor="#0649E8"/><stop offset="100%" stopColor="#06C8E8"/></linearGradient>
      <linearGradient id={id+"-swoosh"} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#08DDF2"/><stop offset="58%" stopColor="#078BFF"/><stop offset="100%" stopColor="#27E5F0"/></linearGradient>
      <linearGradient id={id+"-pay"} x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#1684FF"/><stop offset="100%" stopColor="#08C9E8"/></linearGradient>
    </defs>
    {compact?emblem:<><svg x="0" y="6" width="100" height="100" viewBox="0 0 100 100">{emblem}</svg><text x="124" y="76" fontFamily="Inter, Manrope, Arial, sans-serif" fontSize="57" fontWeight="950" letterSpacing="-2" fill={inverse?"#FFFFFF":"#101B32"}>EASE<tspan fill={`url(#${id}-pay)`}>PAY</tspan></text></>}
  </svg>;
}
