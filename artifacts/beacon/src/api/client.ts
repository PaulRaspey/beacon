// Beacon API client — typed wrappers around the Python FastAPI backend at /v1

const BASE = "/v1";

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) {
    const msg = json?.message ?? json?.detail ?? "Request failed";
    throw new Error(msg);
  }
  return json as T;
}

// ── Types ────────────────────────────────────────────────────────────────────

export type AgentStatus = "alive" | "degraded" | "dead";

export interface AgentSummary {
  agent_id: string;
  name: string;
  description: string | null;
  status: AgentStatus;
  last_heartbeat: string | null;
  seconds_since_last: number;
  heartbeat_interval_seconds: number;
  grace_period_seconds: number;
  registered_at: string;
  total_heartbeats: number;
  death_certificate_url: string | null;
  webhook_url: string | null;
  metadata: Record<string, unknown>;
}

export interface WebhookDelivery {
  id: number;
  webhook_url: string;
  attempt: number;
  http_status: number;
  success: boolean;
  error: string | null;
  delivered_at: string;
}

export interface RegisterResponse {
  agent_id: string;
  api_key: string;
  registered_at: string;
  status: AgentStatus;
}

export interface HeartbeatResponse {
  received_at: string;
  next_expected_by: string;
}

export interface AgentListResponse {
  agents: AgentSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface DeathCertificate {
  certificate_id: string;
  agent_id: string;
  agent_name: string;
  time_of_registration: string;
  time_of_death: string;
  lifetime_seconds: number;
  total_heartbeats: number;
  last_heartbeat: string | null;
  issuer: string;
  issuer_public_key: string;
  signature: string;
  spec_version: string;
}

export interface VerifyResponse {
  valid: boolean;
  reason: string;
}

export interface HealthResponse {
  status: string;
  uptime_seconds: number;
  agents_total: number;
  alive_count: number;
  degraded_count: number;
  dead_count: number;
  certificates_issued: number;
  timestamp: string;
}

export interface RecentEvent {
  type: "heartbeat" | "registered" | "death";
  agent_id: string;
  agent_name: string;
  timestamp: string;
  certificate_id?: string;
}

export interface RecentEventsResponse {
  events: RecentEvent[];
}

// ── API calls ─────────────────────────────────────────────────────────────────

export const api = {
  registerAgent: (params: {
    name: string;
    description?: string;
    heartbeat_interval_seconds?: number;
    grace_period_seconds?: number;
    metadata?: Record<string, unknown>;
    webhook_url?: string;
  }) => request<RegisterResponse>("POST", "/agents/register", params),

  patchAgent: (agentId: string, patch: { webhook_url?: string | null }) =>
    request<AgentSummary>("PATCH", `/agents/${agentId}`, patch),

  sendHeartbeat: (
    agentId: string,
    apiKey: string,
    body?: { status_note?: string; metrics?: Record<string, unknown> },
  ) =>
    request<HeartbeatResponse>(
      "POST",
      `/agents/${agentId}/heartbeat`,
      body ?? {},
      { Authorization: `Bearer ${apiKey}` },
    ),

  getAgentStatus: (agentId: string) =>
    request<AgentSummary>("GET", `/agents/${agentId}/status`),

  listAgents: (params?: { limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set("limit", String(params.limit));
    if (params?.offset !== undefined) qs.set("offset", String(params.offset));
    const query = qs.toString() ? `?${qs}` : "";
    return request<AgentListResponse>("GET", `/agents${query}`);
  },

  getCertificate: (certId: string) =>
    request<DeathCertificate>("GET", `/certificates/${certId}`),

  verifyCertificate: (certId: string) =>
    request<VerifyResponse>("POST", `/certificates/${certId}/verify`),

  getPublicKey: () =>
    request<{ public_key: string }>("GET", "/server/public-key"),

  getHealth: () => request<HealthResponse>("GET", "/health"),

  getRecentEvents: (limit = 20) =>
    request<RecentEventsResponse>("GET", `/events/recent?limit=${limit}`),

  getHeartbeats: (agentId: string, limit = 100) =>
    request<{ heartbeats: Array<{ id: number; agent_id: string; received_at: string; status_note: string | null; metrics: unknown | null }>; total: number }>(
      "GET",
      `/agents/${agentId}/heartbeats?limit=${limit}`,
    ),

  getWebhookDeliveries: (agentId: string, limit = 20) =>
    request<{ deliveries: WebhookDelivery[] }>(
      "GET",
      `/agents/${agentId}/webhook-deliveries?limit=${limit}`,
    ),
};
