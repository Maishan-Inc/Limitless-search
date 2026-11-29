type SkeletonShape = "cloud" | "manga" | "novel" | "text" | "detail" | "catalog";

export function ContentSkeleton({ shape = "text", label, count }: { shape?: SkeletonShape; label: string; count?: number }) {
  const rows = count ?? (shape === "manga" ? 6 : shape === "detail" ? 1 : 3);
  return <div className={`content-skeleton skeleton-${shape}${shape === "manga" ? " manga-results-grid manga-unified-results" : ""}`} role="status" aria-busy="true" aria-label={label}>
    {Array.from({ length: rows }, (_, index) => <div key={index} className="skeleton-item" aria-hidden="true">
      <i className="skeleton-image" /><div className="skeleton-copy"><i /><i /><i /></div>
    </div>)}
  </div>;
}
