export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const box = {
    sm: 'w-7 h-7 rounded-lg',
    md: 'w-10 h-10 rounded-xl',
    lg: 'w-16 h-16 rounded-2xl',
  }[size]

  return (
    <span
      aria-hidden="true"
      className={`${box} inline-flex items-center justify-center flex-shrink-0 overflow-hidden shadow-md ring-1 ring-white/10 apple-interactive`}
      style={{ background: '#080b10' }}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className="w-full h-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="bm-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0f1720" />
            <stop offset="100%" stopColor="#05070a" />
          </linearGradient>
          <radialGradient id="bm-glow" cx="50%" cy="46%" r="54%">
            <stop offset="0%" stopColor="#30d158" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#22d3ee" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="bm-prism" x1="14" y1="14" x2="50" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4ade80" />
            <stop offset="50%" stopColor="#30d158" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#bm-bg)" />
        <rect width="64" height="64" fill="url(#bm-glow)" />
        {/* Broken hexagonal cyber barrier (unchained LLM vibe) */}
        <path
          d="M32 9 L50 19.5 L50 37 M45 47 L32 55 L14 44.5 L14 19.5 L24 13.7"
          stroke="url(#bm-prism)"
          strokeOpacity="0.65"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Core V neural prism */}
        <path
          d="M21 22 L32 45 L43 22"
          stroke="url(#bm-prism)"
          strokeWidth="4.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Inner trace accent */}
        <path
          d="M26.2 22 L32 33.8 L37.8 22"
          stroke="#e2fdf0"
          strokeOpacity="0.92"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Neural circuit nodes */}
        <circle cx="21" cy="22" r="2.2" fill="#080b10" stroke="#4ade80" strokeWidth="1.4" />
        <circle cx="43" cy="22" r="2.2" fill="#080b10" stroke="#22d3ee" strokeWidth="1.4" />
        <circle cx="32" cy="45" r="2.2" fill="#080b10" stroke="#30d158" strokeWidth="1.4" />
        <circle cx="32" cy="17.5" r="1.4" fill="#22d3ee" />
      </svg>
    </span>
  )
}
