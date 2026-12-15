export function SoundHistory({ points, label }: { points: string; label: string }) {
  return (
    <>
      <div
        className="relative mt-5 h-20 overflow-hidden rounded-2xl border bg-card/50"
        aria-hidden="true"
      >
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-primary/25" />
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <polyline
            points={points}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">{label}</p>
    </>
  );
}
