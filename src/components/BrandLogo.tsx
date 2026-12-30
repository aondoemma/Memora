interface BrandLogoProps {
  size?: number;
  withWordmark?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 28,
  withWordmark = false,
  className = "",
}: BrandLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="512" height="512" rx="116" fill="#2563EB" />
        <rect
          x="132"
          y="96"
          width="248"
          height="200"
          rx="44"
          transform="rotate(-7 256 196)"
          fill="#93C5FD"
          opacity="0.65"
        />
        <rect x="116" y="148" width="280" height="236" rx="48" fill="#FFFFFF" />
        <path
          d="M116 322L198 242C206 234 218 234 226 242L284 298L326 258C334 250 346 250 354 258L396 298V336C396 362.51 374.51 384 348 384H164C137.49 384 116 362.51 116 336V322Z"
          fill="#1D4ED8"
        />
        <circle cx="322" cy="212" r="24" fill="#FDE047" />
      </svg>
      {withWordmark && (
        <span className="font-display text-[17px] md:text-lg font-bold tracking-tight text-zinc-900">
          Memora
        </span>
      )}
    </span>
  );
}
