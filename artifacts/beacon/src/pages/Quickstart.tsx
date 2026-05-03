import { useState } from "react";
import Layout from "@/components/Layout";

const BASE = typeof window !== "undefined" ? window.location.origin : "https://your-beacon.replit.app";

const TABS = ["cURL", "Python", "JavaScript", "Webhook"] as const;
type Tab = typeof TABS[number];

const CODE: Record<Tab, string> = {
  cURL: `# 1. Register your agent (optionally with a webhook)
REG=$(curl -s -X POST ${BASE}/v1/agents/register \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "my-agent",
    "heartbeat_interval_seconds": 30,
    "grace_period_seconds": 15,
    "webhook_url": "https://your-server.com/hook"
  }')

AGENT_ID=$(echo $REG | grep -o '"agent_id":"[^"]*"' | cut -d'"' -f4)
API_KEY=$(echo $REG | grep -o '"api_key":"[^"]*"' | cut -d'"' -f4)

echo "Agent: $AGENT_ID"
echo "Key: $API_KEY"

# 2. Send heartbeats (run this in a loop)
while true; do
  curl -s -X POST ${BASE}/v1/agents/$AGENT_ID/heartbeat \\
    -H "Authorization: Bearer $API_KEY" \\
    -H "Content-Type: application/json" \\
    -d '{}' > /dev/null
  echo "Heartbeat sent at $(date)"
  sleep 25
done

# 3. Check status
curl -s ${BASE}/v1/agents/$AGENT_ID/status | python3 -m json.tool

# 4. Get death certificate (after agent dies)
curl -s ${BASE}/v1/certificates/{cert_id} | python3 -m json.tool

# 5. Verify signature
curl -s -X POST ${BASE}/v1/certificates/{cert_id}/verify

# 6. Check webhook delivery log
curl -s ${BASE}/v1/agents/$AGENT_ID/webhook-deliveries`,

  Python: `import time
import requests

BASE = "${BASE}/v1"

# 1. Register (with optional webhook)
resp = requests.post(f"{BASE}/agents/register", json={
    "name": "my-python-agent",
    "heartbeat_interval_seconds": 30,
    "grace_period_seconds": 15,
    "webhook_url": "https://your-server.com/hook",  # optional
}).json()

agent_id = resp["agent_id"]
api_key = resp["api_key"]
print(f"Registered: {agent_id}")

# 2. Heartbeat loop
try:
    while True:
        hb = requests.post(
            f"{BASE}/agents/{agent_id}/heartbeat",
            headers={"Authorization": f"Bearer {api_key}"},
            json={}
        ).json()
        print(f"Heartbeat: next expected by {hb['next_expected_by']}")
        time.sleep(25)

except KeyboardInterrupt:
    print("Stopped — agent will be marked dead after grace period")
    print("Beacon will POST the death certificate to your webhook_url")

# 3. Check webhook delivery log
deliveries = requests.get(f"{BASE}/agents/{agent_id}/webhook-deliveries").json()
for d in deliveries["deliveries"]:
    print(f"attempt {d['attempt']}: {d['http_status']} {'ok' if d['success'] else 'fail'}")`,

  JavaScript: `const BASE = "${BASE}/v1";

// 1. Register (with optional webhook)
const { agent_id, api_key } = await fetch(\`\${BASE}/agents/register\`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "my-js-agent",
    heartbeat_interval_seconds: 30,
    grace_period_seconds: 15,
    webhook_url: "https://your-server.com/hook",  // optional
  }),
}).then((r) => r.json());

console.log("Registered:", agent_id);

// 2. Heartbeat loop
const sendHeartbeat = async () => {
  const res = await fetch(\`\${BASE}/agents/\${agent_id}/heartbeat\`, {
    method: "POST",
    headers: {
      Authorization: \`Bearer \${api_key}\`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  }).then((r) => r.json());
  console.log("Heartbeat. Next expected:", res.next_expected_by);
};

setInterval(sendHeartbeat, 25_000);

// 3. Check webhook deliveries
const { deliveries } = await fetch(
  \`\${BASE}/agents/\${agent_id}/webhook-deliveries\`
).then((r) => r.json());
deliveries.forEach((d) =>
  console.log(\`attempt \${d.attempt}: \${d.http_status} \${d.success ? "ok" : "fail"}\`)
);`,

  Webhook: `# Beacon fires a POST when your agent is declared dead.
# The request looks like this:

POST https://your-server.com/hook
Content-Type: application/json
X-Beacon-Signature: sha256=<hmac-sha256-hex>
X-Beacon-Event: agent.death
User-Agent: Beacon/0.1

{
  "event": "agent.death",
  "server_public_key": "<base64-ed25519-public-key>",
  "certificate": {
    "certificate_id": "cert_...",
    "agent_id": "agt_...",
    "agent_name": "my-agent",
    "time_of_registration": "2026-01-01T00:00:00.000Z",
    "time_of_death": "2026-01-01T00:05:00.000Z",
    "last_heartbeat": "2026-01-01T00:04:30.000Z",
    "lifetime_seconds": 300,
    "total_heartbeats": 10,
    "issuer": "beacon.localhost",
    "issuer_public_key": "<base64-ed25519-key>",
    "signature": "<base64-ed25519-signature>",
    "spec_version": "uahp-beacon-v0.1"
  }
}

# Verify the X-Beacon-Signature header in Python:
import hmac, hashlib

def verify_beacon_signature(body: bytes, sig_header: str, public_key_b64: str) -> bool:
    expected = "sha256=" + hmac.new(
        public_key_b64.encode(),
        body,
        hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, sig_header)

# In Express (Node.js):
app.post("/hook", (req, res) => {
  const sig = req.headers["x-beacon-signature"];
  const body = JSON.stringify(req.body);
  const expected = "sha256=" + crypto
    .createHmac("sha256", PUBLIC_KEY_B64)
    .update(body)
    .digest("hex");
  if (sig !== expected) return res.status(401).send("bad signature");

  const { certificate } = req.body;
  console.log(\`Agent \${certificate.agent_name} died at \${certificate.time_of_death}\`);
  res.sendStatus(200);
});

# Beacon retries 3 times with exponential backoff (1s, 2s, 4s) if your
# endpoint returns a non-2xx status or times out (10s).
# Check the delivery log: GET /v1/agents/{id}/webhook-deliveries`,
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
      className="text-xs font-mono text-muted-foreground hover:text-foreground transition-colors"
    >
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}

export default function Quickstart() {
  const [tab, setTab] = useState<Tab>("cURL");

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="text-3xl font-bold">Quickstart</h1>
          <p className="mt-2 text-muted-foreground">
            Register an agent, send heartbeats, query status. Copy and run.
          </p>
        </div>

        {/* Steps */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-10">
          {[
            { n: 1, label: "Register", desc: "Get an agent_id and api_key" },
            { n: 2, label: "Heartbeat", desc: "POST every interval_seconds" },
            { n: 3, label: "Monitor", desc: "GET status from anywhere" },
            { n: 4, label: "Certificate", desc: "Cryptographic proof of death" },
          ].map((step) => (
            <div key={step.n} className="rounded-xl border border-white/8 p-4" style={{ background: "rgba(255,255,255,0.025)" }}>
              <p className="text-2xl font-bold text-primary mb-1">{step.n}</p>
              <p className="text-sm font-semibold text-foreground">{step.label}</p>
              <p className="text-xs text-muted-foreground mt-1">{step.desc}</p>
            </div>
          ))}
        </div>

        {/* Webhook callout */}
        <div className="mb-6 rounded-xl border border-primary/20 p-5" style={{ background: "hsl(39 100% 57% / 0.05)" }}>
          <div className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5" style={{ background: "hsl(39 100% 57% / 0.15)" }}>
              <span className="text-primary text-xs font-bold">W</span>
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground mb-1">Webhooks — get notified instantly</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Pass a <code className="font-mono text-primary">webhook_url</code> when registering. Beacon will POST the signed death certificate to your endpoint the moment the agent is declared dead — with 3 automatic retries. See the "Webhook" tab for the full request format and signature verification.
              </p>
            </div>
          </div>
        </div>

        {/* Code tabs */}
        <div className="rounded-xl border border-white/8 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/8 px-4" style={{ background: "rgba(255,255,255,0.03)" }}>
            <div className="flex gap-1 py-2">
              {TABS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${tab === t ? "text-foreground bg-white/10" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {t}
                  {t === "Webhook" && (
                    <span className="ml-1.5 px-1 py-0.5 rounded text-xs" style={{ background: "hsl(39 100% 57% / 0.2)", color: "hsl(39 100% 57%)", fontSize: "9px" }}>new</span>
                  )}
                </button>
              ))}
            </div>
            <CopyButton text={CODE[tab]} />
          </div>
          <pre
            className="text-xs p-5 overflow-x-auto leading-relaxed text-muted-foreground max-h-[520px]"
            style={{ fontFamily: "'JetBrains Mono', monospace", background: "rgba(0,0,0,0.3)" }}
          >
            <code>{CODE[tab]}</code>
          </pre>
        </div>

        {/* All endpoints */}
        <div className="mt-10">
          <h2 className="text-xl font-bold mb-4">All endpoints</h2>
          <div className="rounded-xl border border-white/8 overflow-hidden">
            {[
              { method: "POST", path: "/v1/agents/register", desc: "Register a new agent (+ optional webhook_url)" },
              { method: "POST", path: "/v1/agents/{id}/heartbeat", desc: "Send a heartbeat (Bearer auth)" },
              { method: "GET", path: "/v1/agents/{id}/status", desc: "Get live agent status" },
              { method: "GET", path: "/v1/agents", desc: "List all agents" },
              { method: "GET", path: "/v1/agents/{id}/heartbeats", desc: "Heartbeat history" },
              { method: "GET", path: "/v1/agents/{id}/webhook-deliveries", desc: "Webhook delivery log" },
              { method: "GET", path: "/v1/certificates/{certId}", desc: "Fetch death certificate" },
              { method: "POST", path: "/v1/certificates/{certId}/verify", desc: "Verify certificate signature" },
              { method: "GET", path: "/v1/server/public-key", desc: "Server's Ed25519 public key" },
              { method: "GET", path: "/v1/health", desc: "Server health and stats" },
              { method: "GET", path: "/v1/events/recent", desc: "Recent activity stream" },
            ].map((ep, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-3 border-b border-white/5 last:border-0 hover:bg-white/2 transition-colors">
                <span className={`text-xs font-mono font-bold w-10 flex-shrink-0 ${ep.method === "GET" ? "text-emerald-400" : "text-amber-400"}`}>
                  {ep.method}
                </span>
                <span className="text-xs font-mono text-foreground flex-1">{ep.path}</span>
                <span className="text-xs text-muted-foreground hidden sm:block">{ep.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}
