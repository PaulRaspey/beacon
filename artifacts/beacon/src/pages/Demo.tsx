import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import Layout from "@/components/Layout";
import StatusBadge from "@/components/StatusBadge";
import { api, type AgentSummary, type DeathCertificate, type RegisterResponse } from "@/api/client";

function secondsFrom(ts: string | null | undefined, base?: string): number {
  const ref = ts ? new Date(ts).getTime() : base ? new Date(base).getTime() : Date.now();
  return (Date.now() - ref) / 1000;
}

export default function Demo() {
  const [session, setSession] = useState<{ agentId: string; apiKey: string; registeredAt: string } | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [autoHb, setAutoHb] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastHbAt, setLastHbAt] = useState<string | null>(null);
  const [certId, setCertId] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; reason: string } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [, setTicker] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Tick every second for live counters
  useEffect(() => {
    const t = setInterval(() => setTicker((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Poll agent status
  const { data: agentData } = useQuery<AgentSummary>({
    queryKey: ["demo-agent", session?.agentId],
    queryFn: () => api.getAgentStatus(session!.agentId),
    enabled: !!session?.agentId,
    refetchInterval: 2000,
  });

  // Fetch cert once agent dies
  const { data: cert } = useQuery<DeathCertificate>({
    queryKey: ["demo-cert", certId],
    queryFn: () => api.getCertificate(certId!),
    enabled: !!certId,
  });

  // Poll webhook deliveries once cert exists
  const { data: deliveryData } = useQuery({
    queryKey: ["demo-deliveries", session?.agentId],
    queryFn: () => api.getWebhookDeliveries(session!.agentId),
    enabled: !!session?.agentId && !!certId,
    refetchInterval: 3000,
  });
  const deliveries = deliveryData?.deliveries ?? [];

  // Watch for death
  useEffect(() => {
    if (agentData?.status === "dead" && agentData.death_certificate_url) {
      const id = agentData.death_certificate_url.split("/").pop();
      if (id) setCertId(id);
      setAutoHb(false);
    }
  }, [agentData?.status, agentData?.death_certificate_url]);

  // Auto-heartbeat loop
  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (autoHb && session) {
      intervalRef.current = setInterval(async () => {
        try {
          await api.sendHeartbeat(session.agentId, session.apiKey);
          setLastHbAt(new Date().toISOString());
        } catch { /* agent may be dead */ }
      }, 5000);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [autoHb, session]);

  async function register() {
    setLoading(true);
    setError(null);
    setCertId(null);
    setVerifyResult(null);
    setLastHbAt(null);
    setAutoHb(false);
    try {
      const trimmedWebhook = webhookUrl.trim();
      const res: RegisterResponse = await api.registerAgent({
        name: `demo-${Date.now().toString(36)}`,
        heartbeat_interval_seconds: 10,
        grace_period_seconds: 5,
        webhook_url: trimmedWebhook || undefined,
      });
      setSession({ agentId: res.agent_id, apiKey: res.api_key, registeredAt: res.registered_at });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  async function sendHeartbeat() {
    if (!session) return;
    try {
      await api.sendHeartbeat(session.agentId, session.apiKey);
      setLastHbAt(new Date().toISOString());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Heartbeat failed");
    }
  }

  async function verify() {
    if (!certId) return;
    setVerifying(true);
    try {
      const res = await api.verifyCertificate(certId);
      setVerifyResult(res);
    } catch {
      setVerifyResult({ valid: false, reason: "Verification failed" });
    } finally {
      setVerifying(false);
    }
  }

  function reset() {
    setSession(null);
    setAutoHb(false);
    setCertId(null);
    setVerifyResult(null);
    setLastHbAt(null);
    setError(null);
  }

  const status = agentData?.status ?? "none";
  const secsSince = session
    ? secondsFrom(agentData?.last_heartbeat ?? lastHbAt, session.registeredAt)
    : null;
  const interval = 10;
  const grace = 5;
  const degradedAt = interval;
  const deadAt = interval + grace;
  const progress = secsSince !== null ? Math.min((secsSince / deadAt) * 100, 100) : 0;

  const progressColor =
    status === "dead" ? "#6B7280"
    : status === "degraded" ? "#F59E0B"
    : "#10B981";

  const hasWebhook = !!agentData?.webhook_url;

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="text-3xl font-bold">Interactive Demo</h1>
          <p className="mt-2 text-muted-foreground">
            Real API calls. Interval: 10s. Grace: 5s. Agent dies if no heartbeat for 15s.
          </p>
        </div>

        {error && (
          <div className="mb-6 px-4 py-3 rounded-lg border border-red-500/30 text-red-400 text-sm">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left: Your agent */}
          <div className="rounded-xl border border-white/8 p-6" style={{ background: "rgba(255,255,255,0.025)" }}>
            <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground mb-6">Your Agent</h2>

            {!session ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1.5">
                    Webhook URL <span className="opacity-50">(optional)</span>
                  </label>
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://your-server.com/hook"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-white/15 bg-white/5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                  />
                  <p className="mt-1 text-xs text-muted-foreground opacity-60">
                    Beacon will POST the death certificate here when the agent dies.
                  </p>
                </div>
                <button
                  onClick={register}
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg text-sm font-semibold transition-all disabled:opacity-50"
                  style={{ background: "hsl(39 100% 57%)", color: "#0A0E1A" }}
                >
                  {loading ? "Registering..." : "Register agent"}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Agent ID</p>
                  <p className="text-xs font-mono text-foreground break-all">{session.agentId}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Status</p>
                  {status !== "none" ? <StatusBadge status={status} /> : <span className="text-xs text-muted-foreground">loading...</span>}
                </div>
                {hasWebhook && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Webhook</p>
                    <div className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                      <p className="text-xs font-mono text-foreground break-all truncate">{agentData?.webhook_url}</p>
                    </div>
                  </div>
                )}
                {secsSince !== null && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Seconds since last signal</p>
                    <p className="text-2xl font-mono font-bold text-foreground">{secsSince.toFixed(1)}s</p>
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-2">
                  <button
                    onClick={sendHeartbeat}
                    disabled={status === "dead"}
                    className="py-2 rounded-lg text-sm font-medium border border-white/15 hover:bg-white/5 transition-all disabled:opacity-40"
                  >
                    Send heartbeat
                  </button>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <div
                      className={`relative w-9 h-5 rounded-full transition-colors ${autoHb && status !== "dead" ? "bg-emerald-500" : "bg-white/15"}`}
                      onClick={() => setAutoHb((v) => !v)}
                    >
                      <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${autoHb && status !== "dead" ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                    </div>
                    <span className="text-xs text-muted-foreground">Auto-heartbeat (5s)</span>
                  </label>
                  <button
                    onClick={reset}
                    className="py-2 rounded-lg text-xs text-muted-foreground hover:text-foreground border border-white/8 hover:bg-white/5 transition-all"
                  >
                    Reset
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Middle: Beacon's view */}
          <div className="rounded-xl border border-white/8 p-6" style={{ background: "rgba(255,255,255,0.025)" }}>
            <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground mb-6">Beacon's View</h2>

            {!session ? (
              <p className="text-sm text-muted-foreground">Register an agent to begin.</p>
            ) : (
              <div className="space-y-6">
                <div className="text-center py-4">
                  {status !== "none" && <StatusBadge status={status} size="md" />}
                </div>

                <div>
                  <div className="flex justify-between text-xs text-muted-foreground mb-2">
                    <span>Time since signal</span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{secsSince?.toFixed(1) ?? "–"}s</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${progress}%`, background: progressColor }}
                    />
                  </div>
                  <div className="flex justify-between text-xs mt-1.5" style={{ fontFamily: "'JetBrains Mono', monospace", color: "hsl(225 20% 60%)" }}>
                    <span>0s</span>
                    <span className="text-amber-400">{degradedAt}s degraded</span>
                    <span className="text-zinc-400">{deadAt}s dead</span>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Heartbeat interval</span>
                    <span className="font-mono text-foreground">{interval}s</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Grace period</span>
                    <span className="font-mono text-foreground">{grace}s</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total heartbeats</span>
                    <span className="font-mono text-foreground">{agentData?.total_heartbeats ?? 0}</span>
                  </div>
                </div>

                {/* Webhook delivery log */}
                {hasWebhook && deliveries.length > 0 && (
                  <div className="border-t border-white/8 pt-4">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Webhook deliveries</p>
                    <div className="space-y-2">
                      {deliveries.slice(0, 5).map((d) => (
                        <div key={d.id} className="flex items-center gap-2 text-xs">
                          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${d.success ? "bg-emerald-400" : "bg-red-400"}`} />
                          <span className="font-mono text-muted-foreground">
                            attempt {d.attempt}
                            {d.http_status > 0 ? ` → ${d.http_status}` : ""}
                          </span>
                          <span className={`ml-auto font-medium ${d.success ? "text-emerald-400" : "text-red-400"}`}>
                            {d.success ? "ok" : "fail"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Death certificate */}
          <div className="rounded-xl border border-white/8 p-6" style={{ background: "rgba(255,255,255,0.025)" }}>
            <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground mb-6">Death Certificate</h2>

            {!cert ? (
              <div className="text-center py-8">
                <div className="w-8 h-8 rounded-full border border-white/15 flex items-center justify-center mx-auto mb-3">
                  <span className="text-muted-foreground text-sm">—</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {session
                    ? status === "dead"
                      ? "Loading certificate..."
                      : "Stop heartbeats and wait 15s"
                    : "Register an agent first"}
                </p>
                {session && status !== "dead" && hasWebhook && (
                  <p className="mt-2 text-xs text-primary opacity-70">
                    Webhook will fire on death
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <pre
                  className="text-xs text-muted-foreground overflow-auto max-h-64 p-3 rounded-lg border border-white/8 leading-relaxed"
                  style={{ fontFamily: "'JetBrains Mono', monospace", background: "rgba(0,0,0,0.3)" }}
                >
                  {JSON.stringify(cert, null, 2)}
                </pre>
                <button
                  onClick={verify}
                  disabled={verifying}
                  className="w-full py-2 rounded-lg text-sm font-medium border border-white/15 hover:bg-white/5 transition-all disabled:opacity-50"
                >
                  {verifying ? "Verifying..." : "Verify signature"}
                </button>
                {verifyResult && (
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm ${verifyResult.valid ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-red-500/30 bg-red-500/10 text-red-400"}`}>
                    <span>{verifyResult.valid ? "✓" : "✗"}</span>
                    <span className="text-xs">{verifyResult.reason}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
