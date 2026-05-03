import { useEffect, useRef } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import Layout from "@/components/Layout";
import { api, type RecentEvent } from "@/api/client";

function BeaconHero() {
  return (
    <div className="relative w-24 h-24 flex items-center justify-center mx-auto">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="absolute rounded-full border"
          style={{
            width: `${(i + 1) * 40}px`,
            height: `${(i + 1) * 40}px`,
            borderColor: `hsl(39 100% 57% / ${0.4 - i * 0.12})`,
            animation: `beacon-ring 2.4s ease-out infinite`,
            animationDelay: `${i * 0.6}s`,
          }}
        />
      ))}
      <div className="w-4 h-4 rounded-full" style={{ background: "hsl(39 100% 57%)", boxShadow: "0 0 12px 4px hsl(39 100% 57% / 0.4)" }} />
    </div>
  );
}

function EventTicker() {
  const { data } = useQuery({
    queryKey: ["recent-events"],
    queryFn: () => api.getRecentEvents(30),
    refetchInterval: 3000,
  });

  const events = data?.events ?? [];
  const tickerRef = useRef<HTMLDivElement>(null);

  function relTime(ts: string) {
    const diff = Math.round((Date.now() - new Date(ts).getTime()) / 1000);
    if (diff < 60) return `${diff}s ago`;
    return `${Math.round(diff / 60)}m ago`;
  }

  function label(e: RecentEvent) {
    if (e.type === "registered") return `${e.agent_name} registered ${relTime(e.timestamp)}`;
    if (e.type === "heartbeat") return `${e.agent_name} heartbeat ${relTime(e.timestamp)}`;
    if (e.type === "death") return `${e.agent_name} died ${relTime(e.timestamp)}`;
    return `${e.agent_name} ${e.type} ${relTime(e.timestamp)}`;
  }

  function dotColor(e: RecentEvent) {
    if (e.type === "death") return "#6B7280";
    if (e.type === "registered") return "#FFB627";
    return "#10B981";
  }

  if (!events.length) return null;

  return (
    <div className="overflow-hidden border-t border-white/6 py-3">
      <div
        ref={tickerRef}
        className="flex gap-8 items-center"
        style={{
          animation: "ticker-scroll 30s linear infinite",
          whiteSpace: "nowrap",
        }}
      >
        {[...events, ...events].map((e, i) => (
          <span key={i} className="flex items-center gap-2 text-xs font-mono text-muted-foreground flex-shrink-0">
            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: dotColor(e) }} />
            {label(e)}
          </span>
        ))}
      </div>
    </div>
  );
}

const CODE_SAMPLES = [
  {
    title: "Register",
    code: `curl -X POST /v1/agents/register \\
  -d '{"name":"my-agent",
       "heartbeat_interval_seconds":30}'`,
  },
  {
    title: "Heartbeat",
    code: `curl -X POST /v1/agents/{id}/heartbeat \\
  -H "Authorization: Bearer {api_key}"`,
  },
  {
    title: "Status",
    code: `curl /v1/agents/{id}/status
# → {"status":"alive","seconds_since_last":4}`,
  },
];

const WHY_ITEMS = [
  {
    heading: "Cryptographic proof",
    body: "Every death certificate is signed with Ed25519 — verifiable by anyone with the server's public key, long after the fact.",
  },
  {
    heading: "Protocol-first",
    body: "Beacon implements UAHP-Beacon v0.1, an open liveness protocol for AI agents. Not a vendor lock-in, a primitive.",
  },
  {
    heading: "Dead simple API",
    body: "Three endpoints. Register, heartbeat, query. No agents, no SDKs, no dependencies. Just HTTP.",
  },
  {
    heading: "Built for production",
    body: "Background reaper loop, grace periods, degraded state. Knows the difference between a slow agent and a dead one.",
  },
];

export default function Landing() {
  return (
    <Layout>
      <style>{`
        @keyframes beacon-ring {
          0% { transform: scale(0.6); opacity: 0.8; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        @keyframes ticker-scroll {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
      `}</style>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-24 pb-16 text-center">
        <BeaconHero />
        <h1 className="mt-10 text-5xl sm:text-6xl font-bold tracking-tight text-foreground">
          Know when your agents stop.
        </h1>
        <p className="mt-5 text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
          The reference implementation of UAHP-Beacon — a liveness primitive for the agent era.
        </p>
        <div className="mt-8 flex items-center justify-center gap-4">
          <Link
            href="/demo"
            className="px-5 py-2.5 rounded-lg text-sm font-semibold transition-all"
            style={{ background: "hsl(39 100% 57%)", color: "#0A0E1A" }}
          >
            Try the demo
          </Link>
          <Link
            href="/spec"
            className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-white/15 text-foreground hover:bg-white/5 transition-all"
          >
            Read the spec
          </Link>
        </div>

        {/* Event ticker */}
        <div className="mt-12 rounded-xl border border-white/8 overflow-hidden" style={{ background: "rgba(255,255,255,0.02)" }}>
          <EventTicker />
        </div>
      </section>

      {/* What it does */}
      <section className="border-t border-white/8 py-20">
        <div className="max-w-6xl mx-auto px-6">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground mb-12 text-center">
            Three calls. That's the whole protocol.
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {CODE_SAMPLES.map((s) => (
              <div key={s.title} className="rounded-xl border border-white/8 p-6" style={{ background: "rgba(255,255,255,0.025)" }}>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary mb-3">{s.title}</p>
                <pre className="text-xs text-muted-foreground overflow-x-auto leading-relaxed" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                  <code>{s.code}</code>
                </pre>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Why Beacon */}
      <section className="border-t border-white/8 py-20">
        <div className="max-w-6xl mx-auto px-6">
          <h2 className="text-3xl font-bold text-center mb-12">Why Beacon</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {WHY_ITEMS.map((item) => (
              <div key={item.heading} className="rounded-xl border border-white/8 p-6" style={{ background: "rgba(255,255,255,0.02)" }}>
                <h3 className="text-sm font-semibold text-foreground mb-2">{item.heading}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-white/8 py-20">
        <div className="max-w-xl mx-auto px-6 text-center">
          <h2 className="text-3xl font-bold mb-4">Ready to ship?</h2>
          <p className="text-muted-foreground mb-8 leading-relaxed">
            Register an agent, send heartbeats, watch the dashboard. All real. No mocks.
          </p>
          <Link
            href="/quickstart"
            className="inline-block px-6 py-3 rounded-lg text-sm font-semibold transition-all border border-white/15 text-foreground hover:bg-white/5"
          >
            Quickstart guide
          </Link>
        </div>
      </section>
    </Layout>
  );
}
