/** lucide-react v1 移除了品牌图标，GitHub 标志用官方 SVG path 内联 */
export function GithubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.2.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

/** AIRobotSim 品牌标识：左侧像素代表真实世界采样，右侧光路代表仿真世界。 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id="airs-twin"
          x1="48"
          y1="115"
          x2="211"
          y2="125"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#A78BFA" />
          <stop offset="0.48" stopColor="#818CF8" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient
          id="airs-flow"
          x1="80"
          y1="150"
          x2="179"
          y2="150"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#C4B5FD" />
          <stop offset="1" stopColor="#67E8F9" />
        </linearGradient>
      </defs>
      <path
        d="M53 194 112 57C120 38 136 38 144 57L203 194"
        stroke="url(#airs-twin)"
        strokeWidth="23"
        strokeLinecap="square"
        strokeLinejoin="round"
      />
      <path
        d="M80 150H175M160 136 176 150 160 164"
        stroke="url(#airs-flow)"
        strokeWidth="13"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <g fill="#A78BFA">
        <rect x="25" y="182" width="13" height="13" rx="2" />
        <rect x="41" y="207" width="10" height="10" rx="1.5" opacity=".72" />
        <rect x="19" y="207" width="7" height="7" rx="1" opacity=".38" />
      </g>
      <g fill="#22D3EE">
        <rect x="218" y="182" width="13" height="13" rx="2" />
        <rect x="205" y="207" width="10" height="10" rx="1.5" opacity=".72" />
        <rect x="230" y="207" width="7" height="7" rx="1" opacity=".38" />
      </g>
    </svg>
  );
}
