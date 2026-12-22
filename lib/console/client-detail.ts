import type { ConsoleConfig } from "./config.ts";
import { callService, type FetchLike } from "./service-client.ts";

export type UpstreamFailure = { ok: false; upstream: number };

const ID = /^[a-z0-9][a-z0-9-]{2,63}$/;
type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export type ModuleInfo = { code: string; displayName: string; parentCode: string | null; active: boolean };

/** The modules the product registered; an unreachable registry returns an empty list so the page still renders. */
export async function getModuleRegistry(f: FetchLike, cfg: ConsoleConfig, token: string): Promise<ModuleInfo[] | null> {
  const r = await callService(f, cfg.commerceUrl, `/restricted/v1/apps/${cfg.appId}/modules`, { token });
  if (r.status !== 200) return null;
  return arr(obj(r.body).data)
    .map(obj)
    .filter((m) => str(m.code))
    .map((m) => ({
      code: String(m.code),
      displayName: str(m.display_name) ?? String(m.code),
      parentCode: str(m.parent_code),
      active: m.active !== false,
    }));
}

export type CreditEntry = { id: string; kind: string; amount: number; balanceAfter: number; reference: string; createdAt: string };
export type Credits = { balance: number; available: number; reserved: number; entries: CreditEntry[] };

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export async function getCredits(
  f: FetchLike,
  cfg: ConsoleConfig,
  token: string,
  orgId: string,
): Promise<({ ok: true } & Credits) | UpstreamFailure> {
  if (!ID.test(orgId)) return { ok: false, upstream: 404 };
  const base = `/restricted/v1/customers/${orgId}/apps/${cfg.appId}`;
  const [bal, hist] = await Promise.all([
    callService(f, cfg.commerceUrl, `${base}/credit-balance`, { token }),
    callService(f, cfg.commerceUrl, `${base}/credit-entries?limit=20`, { token }),
  ]);
  if (bal.status !== 200) return { ok: false, upstream: bal.status };
  const b = obj(bal.body);
  const entries =
    hist.status === 200
      ? arr(obj(hist.body).data)
          .map(obj)
          .map((e) => ({
            id: String(e.id ?? ""),
            kind: String(e.kind ?? ""),
            amount: num(e.amount),
            balanceAfter: num(e.balanceAfter ?? e.balance_after),
            reference: String(e.reference ?? ""),
            createdAt: String(e.createdAt ?? e.created_at ?? ""),
          }))
      : [];
  return { ok: true, balance: num(b.balance), available: num(b.available), reserved: num(b.reserved), entries };
}

export type AdjustInput = { orgId: string; kind: unknown; amount: unknown; reason: unknown; key: unknown };

/** Validates before calling so the platform only sees well-formed requests; the key makes a double click harmless. */
export async function adjustCredits(
  f: FetchLike,
  cfg: ConsoleConfig,
  token: string,
  input: AdjustInput,
): Promise<{ ok: true; replay: boolean; balanceAfter: number } | UpstreamFailure> {
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const amount = typeof input.amount === "number" && Number.isInteger(input.amount) ? input.amount : null;
  const key = typeof input.key === "string" && /^[A-Za-z0-9-]{8,128}$/.test(input.key) ? input.key : null;
  const kind = input.kind === "grant" || input.kind === "adjust" ? input.kind : null;
  if (
    !ID.test(input.orgId) ||
    !kind ||
    !key ||
    amount === null ||
    amount === 0 ||
    Math.abs(amount) > 1_000_000 ||
    (kind === "grant" && amount < 0) ||
    reason.length < 5 ||
    reason.length > 500
  ) {
    return { ok: false, upstream: 400 };
  }
  const r = await callService(f, cfg.commerceUrl, `/restricted/v1/customers/${input.orgId}/apps/${cfg.appId}/credit-adjustments`, {
    method: "POST",
    token,
    json: { kind, amount, reason },
    headers: { "idempotency-key": key },
  });
  if (r.status !== 200 && r.status !== 201) return { ok: false, upstream: r.status };
  const b = obj(r.body);
  return { ok: true, replay: r.status === 200, balanceAfter: num(b.balanceAfter ?? b.balance_after) };
}

export type Member = { userId: string; email: string; displayName: string | null; role: string; active: boolean; appId: string; joinedAt: string | null };
export type MemberPage = { members: Member[]; nextCursor: string | null };

export async function getMembers(
  f: FetchLike,
  cfg: ConsoleConfig,
  token: string,
  orgId: string,
  cursor?: string,
): Promise<({ ok: true } & MemberPage) | UpstreamFailure> {
  if (!ID.test(orgId)) return { ok: false, upstream: 404 };
  const params = new URLSearchParams({ limit: "50" });
  if (cursor) params.set("cursor", cursor.slice(0, 200));
  const r = await callService(f, cfg.loginUrl, `/restricted/v1/platform/orgs/${orgId}/members?${params}`, { token });
  if (r.status !== 200) return { ok: false, upstream: r.status };
  const body = obj(r.body);
  const next = obj(body.page).next_cursor;
  return {
    ok: true,
    members: arr(body.data)
      .map(obj)
      .map((m) => ({
        userId: String(m.user_id ?? ""),
        email: String(m.email ?? ""),
        displayName: str(m.display_name),
        role: String(m.role ?? ""),
        active: m.active === true,
        appId: String(m.app_id ?? ""),
        joinedAt: str(m.joined_at),
      })),
    nextCursor: typeof next === "string" ? next : null,
  };
}
