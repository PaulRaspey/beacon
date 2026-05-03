import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import Layout from "@/components/Layout";
import { api } from "@/api/client";

export default function CertificateViewer() {
  const { id } = useParams<{ id: string }>();
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; reason: string } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);

  const { data: cert, isLoading } = useQuery({
    queryKey: ["cert", id],
    queryFn: () => api.getCertificate(id!),
    enabled: !!id,
  });

  async function verify() {
    if (!id) return;
    setVerifying(true);
    try {
      const res = await api.verifyCertificate(id);
      setVerifyResult(res);
    } catch {
      setVerifyResult({ valid: false, reason: "Verification request failed" });
    } finally {
      setVerifying(false);
    }
  }

  function download() {
    if (!cert) return;
    const blob = new Blob([JSON.stringify(cert, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyJson() {
    if (!cert) return;
    navigator.clipboard.writeText(JSON.stringify(cert, null, 2)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (isLoading) {
    return <Layout><div className="max-w-3xl mx-auto px-6 py-12 text-muted-foreground text-sm">Loading...</div></Layout>;
  }

  if (!cert) {
    return (
      <Layout>
        <div className="max-w-3xl mx-auto px-6 py-12">
          <p className="text-muted-foreground text-sm">Certificate not found.</p>
          <Link href="/dashboard" className="text-primary text-sm mt-2 block">Back to dashboard</Link>
        </div>
      </Layout>
    );
  }

  const curlVerify = `curl -X POST /v1/certificates/${id}/verify`;

  return (
    <Layout>
      <div className="max-w-3xl mx-auto px-6 py-12">
        <div className="mb-2">
          <Link href={`/dashboard/agents/${cert.agent_id}`} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
            ← {cert.agent_name}
          </Link>
        </div>

        <div className="flex items-start justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold">Death Certificate</h1>
            <p className="text-xs font-mono text-muted-foreground mt-1">{id}</p>
          </div>
          <span className="text-xs font-mono px-2 py-1 rounded border border-zinc-500/30 text-zinc-400">
            {cert.spec_version}
          </span>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          {[
            { label: "Agent", value: cert.agent_name },
            { label: "Time of death", value: new Date(cert.time_of_death).toLocaleString() },
            { label: "Lifetime", value: `${cert.lifetime_seconds}s` },
            { label: "Total heartbeats", value: String(cert.total_heartbeats) },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-xl border border-white/8 p-4" style={{ background: "rgba(255,255,255,0.025)" }}>
              <p className="text-xs text-muted-foreground uppercase tracking-widest mb-1">{label}</p>
              <p className="text-sm font-mono font-semibold text-foreground">{value}</p>
            </div>
          ))}
        </div>

        {/* JSON */}
        <div className="rounded-xl border border-white/8 overflow-hidden mb-4">
          <div className="flex items-center justify-between px-4 py-2 border-b border-white/8" style={{ background: "rgba(255,255,255,0.03)" }}>
            <span className="text-xs font-mono text-muted-foreground">certificate.json</span>
            <button onClick={copyJson} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          <pre
            className="text-xs p-4 overflow-auto max-h-72 leading-relaxed text-muted-foreground"
            style={{ fontFamily: "'JetBrains Mono', monospace", background: "rgba(0,0,0,0.3)" }}
          >
            {JSON.stringify(cert, null, 2)}
          </pre>
        </div>

        {/* Actions */}
        <div className="flex gap-3 mb-6">
          <button
            onClick={verify}
            disabled={verifying}
            className="flex-1 py-2.5 rounded-lg text-sm font-medium transition-all border border-white/15 hover:bg-white/5 disabled:opacity-50"
          >
            {verifying ? "Verifying..." : "Verify signature"}
          </button>
          <button
            onClick={download}
            className="flex-1 py-2.5 rounded-lg text-sm font-medium transition-all border border-white/15 hover:bg-white/5"
          >
            Download JSON
          </button>
        </div>

        {verifyResult && (
          <div className={`mb-6 flex items-start gap-3 px-4 py-3 rounded-lg border text-sm ${verifyResult.valid ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-red-500/30 bg-red-500/10 text-red-400"}`}>
            <span className="text-base">{verifyResult.valid ? "✓" : "✗"}</span>
            <div>
              <p className="font-semibold">{verifyResult.valid ? "Valid" : "Invalid"}</p>
              <p className="text-xs opacity-80 mt-0.5">{verifyResult.reason}</p>
            </div>
          </div>
        )}

        {/* Offline verification */}
        <div className="rounded-xl border border-white/8 p-5" style={{ background: "rgba(255,255,255,0.02)" }}>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Verify offline</p>
          <pre
            className="text-xs text-muted-foreground leading-relaxed"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            {curlVerify}
          </pre>
        </div>
      </div>
    </Layout>
  );
}
