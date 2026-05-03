import Layout from "@/components/Layout";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mb-12">
      <h2 className="text-xl font-bold mb-4 text-foreground">{title}</h2>
      <div className="text-sm text-muted-foreground leading-relaxed space-y-3">{children}</div>
    </section>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <pre
      className="text-xs p-4 rounded-lg border border-white/8 overflow-x-auto leading-relaxed text-muted-foreground"
      style={{ fontFamily: "'JetBrains Mono', monospace", background: "rgba(0,0,0,0.3)" }}
    >
      {children}
    </pre>
  );
}

const TOC = [
  { id: "abstract", title: "Abstract" },
  { id: "status", title: "Status" },
  { id: "terminology", title: "Terminology" },
  { id: "protocol-overview", title: "Protocol Overview" },
  { id: "state-machine", title: "State Machine" },
  { id: "message-formats", title: "Message Formats" },
  { id: "death-certificate", title: "Death Certificate Format" },
  { id: "verification", title: "Verification Procedure" },
  { id: "security", title: "Security Considerations" },
];

export default function Spec() {
  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-12">
          {/* Sidebar TOC */}
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-4">Contents</p>
              <nav className="space-y-1">
                {TOC.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="block text-sm text-muted-foreground hover:text-foreground transition-colors py-1"
                  >
                    {item.title}
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          {/* Spec body */}
          <article className="lg:col-span-3">
            <div className="mb-10">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-xs font-mono px-2 py-0.5 rounded border border-primary/30 text-primary">UAHP-Beacon v0.1</span>
                <span className="text-xs font-mono px-2 py-0.5 rounded border border-white/15 text-muted-foreground">Reference Implementation</span>
              </div>
              <h1 className="text-4xl font-bold mb-2">UAHP-Beacon Protocol</h1>
              <p className="text-muted-foreground">
                Universal Agent Health Protocol — Beacon Extension<br />
                Author: Paul Raspey
              </p>
            </div>

            <Section id="abstract" title="Abstract">
              <p>
                UAHP-Beacon defines a minimal HTTP-based liveness protocol for AI agents. An agent periodically sends
                heartbeat signals to a Beacon server. If heartbeats stop arriving within the expected window, the server
                transitions the agent through defined states (alive → degraded → dead) and issues a cryptographically
                signed death certificate.
              </p>
              <p>
                The protocol is intentionally minimal: three endpoints, one keypair, one state machine. It is designed
                to be implementable in any language in under 100 lines of code.
              </p>
            </Section>

            <Section id="status" title="Status">
              <p>
                This is the reference implementation of UAHP-Beacon v0.1. The reference implementation is authoritative.
                Where the text and the implementation disagree, the implementation is correct.
              </p>
            </Section>

            <Section id="terminology" title="Terminology">
              <p>The key terms used in this document:</p>
              <dl className="space-y-3 mt-3">
                {[
                  ["Agent", "Any autonomous process that registers with a Beacon server and sends periodic heartbeats."],
                  ["Beacon server", "The server implementing this protocol. It tracks agents and issues death certificates."],
                  ["Heartbeat", "An HTTP request from an agent to the server indicating the agent is still running."],
                  ["Death certificate", "A JSON document signed by the server's Ed25519 private key, attesting to the death of an agent."],
                  ["Issuer", "The Beacon server that signed a given death certificate, identified by its public key."],
                ].map(([term, def]) => (
                  <div key={term as string} className="grid grid-cols-4 gap-3">
                    <dt className="font-mono text-xs text-primary col-span-1">{term}</dt>
                    <dd className="col-span-3">{def as string}</dd>
                  </div>
                ))}
              </dl>
            </Section>

            <Section id="protocol-overview" title="Protocol Overview">
              <p>The protocol lifecycle:</p>
              <ol className="list-decimal list-inside space-y-2 mt-2">
                <li>Agent calls <code className="font-mono text-xs text-primary">POST /v1/agents/register</code> with a name and heartbeat parameters. Server returns an <code className="font-mono text-xs">agent_id</code> and <code className="font-mono text-xs">api_key</code>.</li>
                <li>Agent periodically calls <code className="font-mono text-xs text-primary">POST /v1/agents/{"{agentId}"}/heartbeat</code> with its API key in the <code className="font-mono text-xs">Authorization: Bearer</code> header.</li>
                <li>Server background reaper checks all agents. If <code className="font-mono text-xs">now − last_heartbeat &gt; interval + grace</code>, the agent is declared dead.</li>
                <li>Server issues a death certificate, signs it with Ed25519, stores it, and records a death event.</li>
                <li>Any client can retrieve the certificate and verify the signature using the server's public key from <code className="font-mono text-xs text-primary">GET /v1/server/public-key</code>.</li>
              </ol>
            </Section>

            <Section id="state-machine" title="State Machine">
              <p>An agent transitions through three states:</p>
              <Code>{`
  ALIVE ──────────────────────────────────────→ DEGRADED ──────── → DEAD
         (no heartbeat for interval seconds)             (after grace_period_seconds)

  Transition rules:
  - alive    → alive:     heartbeat received within interval_seconds
  - alive    → degraded:  interval_seconds elapsed with no heartbeat
  - degraded → alive:     heartbeat received (resets the clock)
  - degraded → dead:      interval_seconds + grace_period_seconds elapsed
  - dead     → dead:      terminal state; no transitions out
              `.trim()}</Code>
              <p>
                Once dead, an agent cannot receive heartbeats. Attempting to send one returns HTTP 409.
              </p>
            </Section>

            <Section id="message-formats" title="Message Formats">
              <p className="font-medium text-foreground">Register agent</p>
              <Code>{`POST /v1/agents/register
Content-Type: application/json

{
  "name": "string",                        // required
  "description": "string",                 // optional
  "heartbeat_interval_seconds": 30,        // default: 30
  "grace_period_seconds": 15,              // default: 15
  "metadata": {}                           // optional
}

→ 200 { "agent_id": "agt_...", "api_key": "bk_...", "registered_at": "...", "status": "alive" }`}</Code>

              <p className="font-medium text-foreground mt-6">Send heartbeat</p>
              <Code>{`POST /v1/agents/{agentId}/heartbeat
Authorization: Bearer {api_key}
Content-Type: application/json

{
  "status_note": "string",    // optional
  "metrics": {}               // optional
}

→ 200 { "received_at": "...", "next_expected_by": "..." }
→ 401 Unauthorized
→ 409 Agent is dead`}</Code>

              <p className="font-medium text-foreground mt-6">Get agent status</p>
              <Code>{`GET /v1/agents/{agentId}/status

→ 200 {
  "agent_id": "agt_...",
  "status": "alive" | "degraded" | "dead",
  "last_heartbeat": "ISO8601 | null",
  "seconds_since_last": 4.2,
  "heartbeat_interval_seconds": 30,
  "grace_period_seconds": 15,
  "total_heartbeats": 42,
  "death_certificate_url": "/v1/certificates/cert_..." | null
}`}</Code>
            </Section>

            <Section id="death-certificate" title="Death Certificate Format">
              <Code>{`{
  "certificate_id":       "cert_...",
  "spec_version":         "uahp-beacon-v0.1",
  "agent_id":             "agt_...",
  "agent_name":           "my-agent",
  "time_of_registration": "2026-01-01T00:00:00.000Z",
  "time_of_death":        "2026-01-01T00:05:00.000Z",
  "last_heartbeat":       "2026-01-01T00:04:30.000Z" | null,
  "lifetime_seconds":     300,
  "total_heartbeats":     10,
  "issuer":               "beacon.localhost",
  "issuer_public_key":    "base64url(ed25519_public_key)",
  "signature":            "base64(ed25519_signature)"
}`}</Code>
              <p>
                The <code className="font-mono text-xs text-primary">signature</code> covers the canonical JSON of
                the certificate with the <code className="font-mono text-xs">signature</code> field omitted,
                keys sorted alphabetically, no extra whitespace.
              </p>
            </Section>

            <Section id="verification" title="Verification Procedure">
              <ol className="list-decimal list-inside space-y-2">
                <li>Fetch the certificate from <code className="font-mono text-xs text-primary">GET /v1/certificates/{"{certId}"}</code>.</li>
                <li>Extract the <code className="font-mono text-xs">signature</code> field and decode from base64.</li>
                <li>Remove the <code className="font-mono text-xs">signature</code> field from the certificate object.</li>
                <li>Serialize the remaining fields to JSON with keys sorted alphabetically, no extra whitespace.</li>
                <li>Decode the <code className="font-mono text-xs">issuer_public_key</code> from base64 — this is the raw 32-byte Ed25519 public key.</li>
                <li>Verify the Ed25519 signature over the serialized JSON using the public key.</li>
              </ol>
              <p className="mt-3">
                Or simply: <code className="font-mono text-xs text-primary">POST /v1/certificates/{"{certId}"}/verify</code> and the server does it for you.
              </p>
            </Section>

            <Section id="security" title="Security Considerations">
              <p>
                The API key (<code className="font-mono text-xs text-primary">bk_...</code>) is a bearer token. Treat it as a secret. It is stored as a SHA-256 hash on the server; the plaintext is never persisted.
              </p>
              <p>
                The Ed25519 keypair is generated on first startup and persisted to disk. Rotating the keypair invalidates all existing death certificates — this is by design.
              </p>
              <p>
                Death certificates are tamper-evident but not tamper-proof against a compromised server. The certificate's value is as a portable, verifiable record — not as a security boundary.
              </p>
            </Section>
          </article>
        </div>
      </div>
    </Layout>
  );
}
