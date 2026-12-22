import type { ConsoleConfig } from "./config.ts";
import { callService, type FetchLike } from "./service-client.ts";

export type AuditFailure = { ok: false; upstream: number };

export type AuditEvent = {
  eventId: string;
  occurredAt: string;
  tenantId: string;
  actorType: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: string;
  severity: string;
  category: string;
  reason: string | null;
  traceId: string | null;
};

export type AuditQuery = {
  tenant?: string;
  action?: string;
  outcome?: string;
  category?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
};

const OUTCOMES = new Set(["SUCCESS", "FAILURE", "DENIED"]);
const CATEGORIES = new Set(["AUTH", "ACCESS", "DATA", "CONFIG", "ADMIN", "BILLING", "SECURITY", "SYSTEM"]);
const TENANT = /^[A-Za-z0-9_.:-]{1,64}$/;
const ACTION = /^[a-z][a-z0-9_.*]{0,63}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** A date input (YYYY-MM-DD) as the start or the end of that UTC day; anything else is rejected. */
function dayBound(day: string, end: boolean): string | null {
  if (!DAY.test(day)) return null;
  const d = new Date(`${day}T${end ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Validates the filters, then asks the Audit Service with the operator's own token (the service decides what they see). */
export async function getAuditEvents(
  f: FetchLike,
  cfg: ConsoleConfig,
  token: string,
  q: AuditQuery,
): Promise<({ ok: true; events: AuditEvent[]; nextCursor: string | null } | AuditFailure) & { configured: boolean }> {
  if (!cfg.auditUrl) return { ok: false, upstream: 0, configured: false };
  const p = new URLSearchParams({ limit: String(Math.min(Math.max(Math.trunc(q.limit ?? 50), 1), 200)) });
  if (q.tenant) {
    if (!TENANT.test(q.tenant)) return { ok: false, upstream: 400, configured: true };
    p.set("tenant", q.tenant);
  }
  if (q.action) {
    if (!ACTION.test(q.action)) return { ok: false, upstream: 400, configured: true };
    p.set("action", q.action);
  }
  if (q.outcome) {
    if (!OUTCOMES.has(q.outcome)) return { ok: false, upstream: 400, configured: true };
    p.set("outcome", q.outcome);
  }
  if (q.category) {
    if (!CATEGORIES.has(q.category)) return { ok: false, upstream: 400, configured: true };
    p.set("category", q.category);
  }
  for (const [name, value, end] of [["from", q.from, false], ["to", q.to, true]] as const) {
    if (!value) continue;
    const bound = dayBound(value, end);
    if (!bound) return { ok: false, upstream: 400, configured: true };
    p.set(name, bound);
  }
  if (q.cursor) p.set("cursor", q.cursor.slice(0, 300));
  const r = await callService(f, cfg.auditUrl, `/platform/v1/audit/events?${p}`, { token });
  if (r.status !== 200) return { ok: false, upstream: r.status, configured: true };
  const body = obj(r.body);
  const items = Array.isArray(body.items) ? body.items : [];
  return {
    ok: true,
    configured: true,
    nextCursor: typeof body.next_cursor === "string" ? body.next_cursor : null,
    events: items.map(obj).map((e) => {
      const actor = obj(e.actor);
      const resource = obj(e.resource);
      return {
        eventId: String(e.event_id ?? ""),
        occurredAt: String(e.occurred_at ?? ""),
        tenantId: String(e.tenant_id ?? ""),
        actorType: String(actor.type ?? ""),
        actorId: str(actor.id),
        actorRole: str(actor.role),
        action: String(e.action ?? ""),
        resourceType: String(resource.type ?? ""),
        resourceId: str(resource.id),
        outcome: String(e.outcome ?? ""),
        severity: String(e.severity ?? ""),
        category: String(e.category ?? ""),
        reason: str(e.reason),
        traceId: str(obj(e.request).trace_id),
      };
    }),
  };
}
