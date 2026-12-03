import React from "react";

export const BrandLogo: React.FC<{ size?: number }> = ({ size = 38 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="shrink-0 drop-shadow-sm"
  >
    <defs>
      <linearGradient id="bdh-logo-bg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF5C93" />
        <stop offset="52%" stopColor="#FB7299" />
        <stop offset="100%" stopColor="#00AEEC" />
      </linearGradient>
      <radialGradient id="bdh-logo-glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(18 14) rotate(45) scale(34)">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.35" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
      </radialGradient>
    </defs>
    {/* Squircle Base */}
    <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#bdh-logo-bg)" />
    <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#bdh-logo-glow)" />

    {/* Bili TV Antennae */}
    <path
      d="M21 15L27.5 22.5M43 15L36.5 22.5"
      stroke="#FFFFFF"
      strokeWidth="3.6"
      strokeLinecap="round"
    />

    {/* TV Bezel */}
    <rect
      x="13.5"
      y="22.5"
      width="37"
      height="26.5"
      rx="8"
      fill="rgba(15, 23, 42, 0.14)"
      stroke="#FFFFFF"
      strokeWidth="3.6"
    />

    {/* Glowing 4-point Drop Star inside TV */}
    <path
      d="M32 28.5C32.5 32.5 34.5 34.5 38.5 35.5C34.5 36.5 32.5 38.5 32 42.5C31.5 38.5 29.5 36.5 25.5 35.5C29.5 34.5 31.5 32.5 32 28.5Z"
      fill="#FFFFFF"
    />
    <circle cx="40.5" cy="30.5" r="2.1" fill="#FFFFFF" fillOpacity="0.95" />
  </svg>
);
