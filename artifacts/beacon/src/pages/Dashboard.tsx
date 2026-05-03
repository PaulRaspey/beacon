import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import Layout from "@/components/Layout";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/api/client";

function relTime(ts: string | null): string {
  if (!ts) return "—";
  const diff = Math.round((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  return `${Math.round(diff / 3600)}h ago`;
}

function StatTile({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <div className="rounded-xl border border-white/8 p-5" style={{ background: "rgba(255,255,255,0.025)" }}>
      <p className="text-xs text-muted-foreground uppercase tracking-widest mb-2">{label}</p>
      <p className="text-3xl font-bold font-mono" style={{ color: color ?? "hsl(42 12% 89%)" }}>{value}</p>
    </div>
  );
}

export default function Dashboard() {
  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => api.getHealth(),
    refetchInterval: 3000,
  });

  const { data: agentList } = useQuery({
    queryKey: ["agents"],
    queryFn: () => api.listAgents({ limit: 100 }),
    refetchInterval: 3000,
  });

  const agents = agentList?.agents ?? [];

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold">Dashboard</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Live agent status — refreshes every 3s
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs text-muted-foreground font-mono">
              {health ? `uptime ${Math.round((health.uptime_seconds ?? 0) / 60)}m` : "connecting..."}
            </span>
          </div>
        </div>

        {/* Stat tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-8">
          <StatTile label="Total" value={health?.agents_total ?? 0} />
          <StatTile label="Alive" value={health?.alive_count ?? 0} color="#10B981" />
          <StatTile label="Degraded" value={health?.degraded_count ?? 0} color="#F59E0B" />
          <StatTile label="Dead" value={health?.dead_count ?? 0} color="#6B7280" />
          <StatTile label="Certificates" value={health?.certificates_issued ?? 0} color="hsl(39 100% 57%)" />
        </div>

        {/* Agent table */}
        <div className="rounded-xl border border-white/8 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/8" style={{ background: "rgba(255,255,255,0.03)" }}>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground hidden sm:table-cell">Last heartbeat</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground hidden md:table-cell">Interval</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {agents.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center py-12 text-muted-foreground text-sm">
                    No agents registered yet.{" "}
                    <Link href="/demo" className="text-primary underline underline-offset-2">Try the demo</Link>
                  </td>
                </tr>
              )}
              {agents.map((agent, i) => (
                <tr
                  key={agent.agent_id}
                  className="border-b border-white/5 last:border-0 hover:bg-white/3 transition-colors"
                >
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-foreground">{agent.name}</p>
                    <p className="text-xs font-mono text-muted-foreground mt-0.5">{agent.agent_id}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={agent.status} size="sm" />
                  </td>
                  <td className="px-4 py-3.5 text-muted-foreground hidden sm:table-cell font-mono text-xs">
                    {relTime(agent.last_heartbeat)}
                  </td>
                  <td className="px-4 py-3.5 text-muted-foreground hidden md:table-cell font-mono text-xs">
                    {agent.heartbeat_interval_seconds}s
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <Link
                      href={`/dashboard/agents/${agent.agent_id}`}
                      className="text-xs text-primary hover:underline"
                    >
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}
