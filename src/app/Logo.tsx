/** A knight's-move glyph: an L of three squares on a 3×3 grid. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect x="2" y="2" width="20" height="20" rx="2" fill="currentColor" opacity="0.12" />
      <rect x="4" y="4" width="5" height="5" fill="currentColor" />
      <rect x="4" y="9.5" width="5" height="5" fill="currentColor" opacity="0.55" />
      <rect x="4" y="15" width="5" height="5" fill="currentColor" opacity="0.55" />
      <rect x="9.5" y="15" width="5" height="5" fill="currentColor" />
    </svg>
  );
}
