type Status = "alive" | "degraded" | "dead" | string;

const STATUS_STYLES: Record<string, string> = {
  alive: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30",
  degraded: "bg-amber-500/15 text-amber-400 border border-amber-500/30",
  dead: "bg-zinc-500/15 text-zinc-400 border border-zinc-500/30",
};

const STATUS_DOT: Record<string, string> = {
  alive: "bg-emerald-400",
  degraded: "bg-amber-400",
  dead: "bg-zinc-500",
};

interface Props {
  status: Status;
  size?: "sm" | "md";
}

export default function StatusBadge({ status, size = "md" }: Props) {
  const style = STATUS_STYLES[status] ?? "bg-zinc-500/15 text-zinc-400 border border-zinc-500/30";
  const dot = STATUS_DOT[status] ?? "bg-zinc-500";
  const textSize = size === "sm" ? "text-xs" : "text-xs";
  const px = size === "sm" ? "px-1.5 py-0.5" : "px-2 py-0.5";

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-mono font-medium uppercase tracking-wider ${textSize} ${px} ${style}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot} ${status === "alive" ? "animate-pulse" : ""}`} />
      {status}
    </span>
  );
}
