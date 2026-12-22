import assert from "node:assert/strict";
import test from "node:test";
import { loadConsoleConfig } from "../lib/console/config.ts";
import { canAdjustCredits, canReadAudit, canWrite } from "../lib/console/jwt.ts";
import { RateLimiter, clientKey } from "../lib/console/rate-limit.ts";
import { getAuditEvents } from "../lib/console/audit.ts";
import { adjustCredits, getCredits, getMembers, getModuleRegistry } from "../lib/console/client-detail.ts";

const ENV = {
  CONSOLE_LOGIN_URL: "https://login.example.test",
  CONSOLE_COMMERCE_URL: "https://commerce.example.test",
  CONSOLE_AUDIT_URL: "https://audit.example.test",
};
const CFG = loadConsoleConfig(ENV);

function fake(routes) {
  const calls = [];
  const f = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method ?? "GET";
    calls.push({ method, path: u.pathname, search: u.search, headers: init.headers ?? {}, body: init.body });
    for (const [key, make] of Object.entries(routes)) {
      const [m, prefix] = key.split(" ");
      if (m === method && u.pathname.startsWith(prefix)) {
        const r = typeof make === "function" ? make(u, init) : make;
        return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status ?? 200 });
      }
    }
    return new Response("{}", { status: 404 });
  };
  return { f, calls };
}

test("the audit URL is optional, validated, and credits go to billing as well as the writers", () => {
  assert.equal(loadConsoleConfig({ ...ENV, CONSOLE_AUDIT_URL: undefined }).auditUrl, null);
  assert.equal(CFG.auditUrl, "https://audit.example.test");
  assert.throws(() => loadConsoleConfig({ ...ENV, CONSOLE_AUDIT_URL: "http://audit.example.test" }), /https/);
  assert.equal(canAdjustCredits("billing"), true);
  assert.equal(canWrite("billing"), false);
  assert.equal(canAdjustCredits("support"), false);
  assert.equal(canReadAudit("auditor"), true);
  assert.equal(canReadAudit("billing"), false);
});

test("the rate limiter allows a burst, refuses the rest with a wait, and recovers after the window", () => {
  let t = 1_000;
  const rl = new RateLimiter(3, 10_000, 100, () => t);
  assert.equal(rl.hit("a").allowed, true);
  assert.equal(rl.hit("a").allowed, true);
  assert.equal(rl.hit("a").allowed, true);
  const refused = rl.hit("a");
  assert.equal(refused.allowed, false);
  assert.ok(refused.retryAfterSeconds >= 1 && refused.retryAfterSeconds <= 10);
  assert.equal(rl.hit("b").allowed, true, "another address is unaffected");
  t += 10_001;
  assert.equal(rl.hit("a").allowed, true, "a new window starts");
});

test("the rate limiter cannot grow without bound under a flood of distinct addresses", () => {
  let t = 0;
  const rl = new RateLimiter(1, 60_000, 50, () => t);
  for (let i = 0; i < 500; i++) assert.equal(rl.hit(`ip-${i}`).allowed, true);
  assert.ok(rl.hits.size <= 50, "the table never exceeds its cap");
  assert.equal(rl.hit("ip-0").allowed, true, "an old address was dropped to make room");
  rl.hit("fresh");
  assert.equal(rl.hit("fresh").allowed, false, "an address is still counted while there is room");
});

test("the caller address is the first forwarded hop; junk or missing falls back to one shared bucket", () => {
  assert.equal(clientKey(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" })), "203.0.113.9");
  assert.equal(clientKey(new Headers()), "unknown");
  assert.equal(clientKey(new Headers({ "x-forwarded-for": "x".repeat(200) })), "unknown");
});

test("audit events are mapped, filters are validated before any call, and the operator token is forwarded", async () => {
  const { f, calls } = fake({
    "GET /platform/v1/audit/events": {
      body: {
        items: [
          {
            event_id: "e1",
            occurred_at: "2026-12-22T10:00:00Z",
            tenant_id: "acme",
            actor: { type: "user", id: "op1", role: "platform_admin" },
            action: "module.disabled",
            resource: { type: "module", id: "visa" },
            outcome: "SUCCESS",
            severity: "INFO",
            category: "CONFIG",
            reason: "trial ended",
            request: { trace_id: "t1" },
          },
        ],
        next_cursor: "c2",
      },
    },
  });
  const r = await getAuditEvents(f, CFG, "tok", { tenant: "acme", action: "module.*", outcome: "SUCCESS", from: "2026-12-01", to: "2026-12-22", limit: 9999 });
  assert.equal(r.ok, true);
  assert.equal(r.nextCursor, "c2");
  assert.deepEqual(r.events[0], {
    eventId: "e1",
    occurredAt: "2026-12-22T10:00:00Z",
    tenantId: "acme",
    actorType: "user",
    actorId: "op1",
    actorRole: "platform_admin",
    action: "module.disabled",
    resourceType: "module",
    resourceId: "visa",
    outcome: "SUCCESS",
    severity: "INFO",
    category: "CONFIG",
    reason: "trial ended",
    traceId: "t1",
  });
  const q = new URLSearchParams(calls[0].search);
  assert.equal(q.get("limit"), "200", "the page size is capped");
  assert.equal(q.get("tenant"), "acme");
  assert.equal(q.get("from"), "2026-12-01T00:00:00.000Z");
  assert.equal(q.get("to"), "2026-12-22T23:59:59.999Z", "the end date covers the whole day");
  assert.equal(calls[0].headers.authorization, "Bearer tok");
});

test("bad audit filters never reach the service; an unset or failing audit service degrades", async () => {
  const { f, calls } = fake({ "GET /platform/v1/audit/events": { body: { items: [] } } });
  for (const bad of [
    { tenant: "a b" },
    { tenant: "../x" },
    { action: "Bad Action" },
    { outcome: "MAYBE" },
    { category: "nope" },
    { from: "2026-13-45" },
    { to: "yesterday" },
  ]) {
    const r = await getAuditEvents(f, CFG, "tok", bad);
    assert.deepEqual([r.ok, r.upstream], [false, 400]);
  }
  assert.equal(calls.length, 0);
  const none = await getAuditEvents(f, { ...CFG, auditUrl: null }, "tok", {});
  assert.deepEqual([none.ok, none.configured], [false, false]);
  const down = await getAuditEvents(fake({ "GET /platform/v1/audit/events": { status: 503 } }).f, CFG, "tok", {});
  assert.deepEqual([down.ok, down.upstream, down.configured], [false, 503, true]);
  const odd = await getAuditEvents(fake({ "GET /platform/v1/audit/events": { body: { items: "nope" } } }).f, CFG, "tok", {});
  assert.deepEqual([odd.ok, odd.events.length], [true, 0]);
});

test("the module registry maps, hides nothing, and reads as null when unreachable", async () => {
  const ok = fake({ "GET /restricted/v1/apps/quantum-quber/modules": { body: { data: [{ code: "visa", display_name: "Visa", parent_code: null }, { code: "crm", active: false }, { nope: 1 }] } } });
  const r = await getModuleRegistry(ok.f, CFG, "tok");
  assert.deepEqual(r, [
    { code: "visa", displayName: "Visa", parentCode: null, active: true },
    { code: "crm", displayName: "crm", parentCode: null, active: false },
  ]);
  assert.equal(await getModuleRegistry(fake({}).f, CFG, "tok"), null);
});

test("credits read both balance and history, in either field naming", async () => {
  const { f } = fake({
    "GET /restricted/v1/customers/acme-corp/apps/quantum-quber/credit-balance": { body: { balance: 700, available: 650, reserved: 50 } },
    "GET /restricted/v1/customers/acme-corp/apps/quantum-quber/credit-entries": {
      body: { data: [{ id: "1", kind: "grant", amount: 500, balance_after: 700, reference: "console:op:x", created_at: "2026-12-22T00:00:00Z" }] },
    },
  });
  const r = await getCredits(f, CFG, "tok", "acme-corp");
  assert.equal(r.ok, true);
  assert.deepEqual([r.balance, r.available, r.reserved], [700, 650, 50]);
  assert.equal(r.entries[0].balanceAfter, 700);
  assert.deepEqual(await getCredits(f, CFG, "tok", "Bad Id"), { ok: false, upstream: 404 });
});

test("credit changes are validated first, carry the idempotency key, and report a replay", async () => {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ balanceAfter: 900 }), { status: calls.length === 1 ? 201 : 200 });
  };
  const good = { orgId: "acme-corp", kind: "grant", amount: 200, reason: "goodwill credit", key: "abcdefgh-1234" };
  const a = await adjustCredits(f, CFG, "tok", good);
  assert.deepEqual(a, { ok: true, replay: false, balanceAfter: 900 });
  assert.equal(calls[0].init.headers["idempotency-key"], "abcdefgh-1234");
  assert.deepEqual(JSON.parse(calls[0].init.body), { kind: "grant", amount: 200, reason: "goodwill credit" });
  const b = await adjustCredits(f, CFG, "tok", good);
  assert.equal(b.replay, true);

  const before = calls.length;
  for (const bad of [
    { ...good, amount: 0 },
    { ...good, amount: 1.5 },
    { ...good, amount: "200" },
    { ...good, amount: 1_000_001 },
    { ...good, amount: -5 },
    { ...good, kind: "burn" },
    { ...good, reason: "no" },
    { ...good, reason: "x".repeat(501) },
    { ...good, key: "short" },
    { ...good, key: "has space in it" },
    { ...good, orgId: "Bad Id" },
  ]) {
    assert.deepEqual(await adjustCredits(f, CFG, "tok", bad), { ok: false, upstream: 400 });
  }
  assert.equal(calls.length, before, "nothing invalid reached the platform");
  assert.equal((await adjustCredits(f, CFG, "tok", { ...good, kind: "adjust", amount: -50 })).ok, true, "an adjustment may remove credits");
});

test("members are mapped and paged; an invalid org id is not looked up", async () => {
  const { f, calls } = fake({
    "GET /restricted/v1/platform/orgs/acme-corp/members": {
      body: { data: [{ user_id: "u1", email: "a@example.test", display_name: "A", role: "admin", active: true, app_id: "quantum-quber", joined_at: "2026-01-01" }], page: { next_cursor: "n" } },
    },
  });
  const r = await getMembers(f, CFG, "tok", "acme-corp", "cur");
  assert.equal(r.ok, true);
  assert.equal(r.nextCursor, "n");
  assert.equal(r.members[0].email, "a@example.test");
  assert.equal(new URLSearchParams(calls[0].search).get("cursor"), "cur");
  assert.deepEqual(await getMembers(f, CFG, "tok", "../etc"), { ok: false, upstream: 404 });
  assert.equal(calls.length, 1);
});
