export function Skeleton({ className }: { className?: string }) {
  return <div className={className ? `sk ${className}` : "sk"} aria-hidden="true" />;
}
