import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { ScatterChart, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import Layout from "@/components/Layout";
import StatusBadge from "@/components/StatusBadge";
import { api, type WebhookDelivery } from "@/api/client";

function relTime(ts: string): string {
  const diff = Math.round((Date.now() - new Date(ts).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  return new Date(ts).toLocaleTimeString();
}

function absTime(ts: string): string {
  return new Date(ts).toLocaleString();
}

function DeliveryRow({ d }: { d: WebhookDelivery }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-white/5 last:border-0 text-xs">
      <span className={`w-2 h-2 rounded-full flex-shrink-0 ${d.success ? "bg-emerald-400" : "bg-red-400"}`} />
      <span className="font-mono text-muted-foreground w-16 flex-shrink-0">attempt {d.attempt}</span>
      <span className={`font-mono w-10 flex-shrink-0 ${d.success ? "text-emerald-400" : "text-red-400"}`}>
        {d.http_status > 0 ? d.http_status : "err"}
      </span>
      <span className="font-mono text-muted-foreground flex-1 truncate">{d.webhook_url}</span>
      <span className="font-mono text-muted-foreground flex-shrink-0">{relTime(d.delivered_at)}</span>
      {d.error && (
        <span className="text-red-400 truncate max-w-32" title={d.error}>{d.error}</span>
      )}
    </div>
  );
}

function WebhookEditor({ agentId, currentUrl }: { agentId: string; currentUrl: string | null }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(currentUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api.patchAgent(agentId, { webhook_url: value.trim() || null });
      await qc.invalidateQueries({ queryKey: ["agent", agentId] });
      setEditing(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    setError(null);
    try {
      await api.patchAgent(agentId, { webhook_url: null });
      await qc.invalidateQueries({ queryKey: ["agent", agentId] });
      setValue("");
      setEditing(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {currentUrl ? (
            <>
              <p className="text-xs font-mono text-foreground break-all">{currentUrl}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                POST · JSON body · <code className="font-mono text-primary">X-Beacon-Signature: sha256=...</code>
              </p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">No webhook configured.</p>
          )}
        </div>
        <button
          onClick={() => { setValue(currentUrl ?? ""); setEditing(true); setError(null); }}
          className="flex-shrink-0 text-xs px-3 py-1.5 rounded border border-white/15 text-muted-foreground hover:text-foreground hover:bg-white/5 transition-all"
        >
          {currentUrl ? "Edit" : "Add"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <input
        type="url"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="https://your-server.com/hook"
        autoFocus
        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-white/15 bg-white/5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="px-4 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50"
          style={{ background: "hsl(39 100% 57%)", color: "#0A0E1A" }}
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          onClick={() => setEditing(false)}
          className="px-3 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground border border-white/15 hover:bg-white/5 transition-all"
        >
          Cancel
        </button>
        {currentUrl && (
          <button
            onClick={remove}
            disabled={saving}
            className="ml-auto px-3 py-1.5 rounded-lg text-xs text-red-400 hover:text-red-300 border border-red-500/20 hover:bg-red-500/10 transition-all disabled:opacity-50"
          >
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

export default function AgentDetail() {
  const { id } = useParams<{ id: string }>();

  const { data: agent, isLoading } = useQuery({
    queryKey: ["agent", id],
    queryFn: () => api.getAgentStatus(id!),
    enabled: !!id,
    refetchInterval: 3000,
  });

  const { data: hbData } = useQuery({
    queryKey: ["heartbeats", id],
    queryFn: () => api.getHeartbeats(id!),
    enabled: !!id,
    refetchInterval: 5000,
  });

  const { data: deliveryData } = useQuery({
    queryKey: ["deliveries", id],
    queryFn: () => api.getWebhookDeliveries(id!),
    enabled: !!id,
    refetchInterval: 5000,
  });

  const heartbeats = (hbData as { heartbeats: Array<{ received_at: string; id: number }> } | undefined)?.heartbeats ?? [];
  const deliveries = deliveryData?.deliveries ?? [];

  const chartData = heartbeats
    .slice()
    .reverse()
    .map((h, i) => ({ x: i, y: 1, time: h.received_at }));

  if (isLoading) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto px-6 py-12">
          <p className="text-muted-foreground text-sm">Loading...</p>
        </div>
      </Layout>
    );
  }

  if (!agent) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto px-6 py-12">
          <p className="text-muted-foreground text-sm">Agent not found.</p>
          <Link href="/dashboard" className="text-primary text-sm mt-2 block">Back to dashboard</Link>
        </div>
      </Layout>
    );
  }

  const certId = agent.death_certificate_url?.split("/").pop();

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-6 py-12">
        <div className="mb-2">
          <Link href="/dashboard" className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            ← Dashboard
          </Link>
        </div>

        {/* Header */}
        <div className="flex items-start justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold">{agent.name}</h1>
            <p className="text-xs font-mono text-muted-foreground mt-1">{agent.agent_id}</p>
          </div>
          <StatusBadge status={agent.status} />
        </div>

        {/* Death certificate link */}
        {certId && (
          <div className="mb-6 px-4 py-3 rounded-lg border border-zinc-500/30 bg-zinc-500/10 flex items-center justify-between">
            <span className="text-sm text-zinc-400">This agent has a death certificate.</span>
            <Link href={`/dashboard/certificates/${certId}`} className="text-sm text-primary hover:underline">
              View certificate
            </Link>
          </div>
        )}

        {/* Metadata grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: "Registered", value: relTime(agent.registered_at) },
            { label: "Total heartbeats", value: String(agent.total_heartbeats) },
            { label: "Interval", value: `${agent.heartbeat_interval_seconds}s` },
            { label: "Grace period", value: `${agent.grace_period_seconds}s` },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-xl border border-white/8 p-4" style={{ background: "rgba(255,255,255,0.025)" }}>
              <p className="text-xs text-muted-foreground uppercase tracking-widest mb-1">{label}</p>
              <p className="text-base font-mono font-semibold text-foreground">{value}</p>
            </div>
          ))}
        </div>

        {/* Webhook config — always visible, editable */}
        <div className="mb-6 rounded-xl border border-white/8 p-5" style={{ background: "rgba(255,255,255,0.025)" }}>
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Webhook</p>
            {deliveries.length > 0 && (
              <span className={`text-xs font-mono px-2 py-0.5 rounded border ${deliveries[0]?.success ? "border-emerald-500/30 text-emerald-400" : "border-red-500/30 text-red-400"}`}>
                last: {deliveries[0]?.success ? "delivered" : "failed"}
              </span>
            )}
            {agent.webhook_url && deliveries.length === 0 && agent.status !== "dead" && (
              <span className="text-xs font-mono px-2 py-0.5 rounded border border-white/15 text-muted-foreground">
                fires on death
              </span>
            )}
          </div>
          <WebhookEditor agentId={agent.agent_id} currentUrl={agent.webhook_url} />
        </div>

        {/* Heartbeat timeline */}
        <div className="rounded-xl border border-white/8 p-6 mb-4" style={{ background: "rgba(255,255,255,0.025)" }}>
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground mb-6">
            Heartbeat timeline (last {heartbeats.length})
          </h2>

          {chartData.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No heartbeats recorded yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height={120}>
              <ScatterChart margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                <XAxis dataKey="x" type="number" hide />
                <YAxis dataKey="y" type="number" hide domain={[0, 2]} />
                <Tooltip
                  cursor={false}
                  content={({ payload }) => {
                    if (!payload?.length) return null;
                    return (
                      <div className="px-2 py-1 rounded border border-white/15 text-xs font-mono" style={{ background: "#0A0E1A" }}>
                        {absTime(payload[0]?.payload?.time)}
                      </div>
                    );
                  }}
                />
                <ReferenceLine y={1} stroke="rgba(255,255,255,0.05)" />
                <Scatter data={chartData} fill="#10B981" opacity={0.8} r={4} />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Webhook delivery log */}
        {deliveries.length > 0 && (
          <div className="rounded-xl border border-white/8 overflow-hidden mb-4">
            <div className="px-5 py-3 border-b border-white/8" style={{ background: "rgba(255,255,255,0.03)" }}>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Webhook delivery log ({deliveries.length})
              </p>
            </div>
            <div className="px-5 divide-y divide-white/5">
              {deliveries.map((d) => <DeliveryRow key={d.id} d={d} />)}
            </div>
          </div>
        )}

        {/* Registration detail */}
        <div className="rounded-xl border border-white/8 p-4 text-xs font-mono text-muted-foreground" style={{ background: "rgba(0,0,0,0.2)" }}>
          <p>registered_at: {absTime(agent.registered_at)}</p>
          {agent.last_heartbeat && <p>last_heartbeat: {absTime(agent.last_heartbeat)}</p>}
          {agent.description && <p>description: {agent.description}</p>}
        </div>
      </div>
    </Layout>
  );
}
