import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuditEvents } from "@/lib/console/audit";
import { getCredits, getMembers, getModuleRegistry } from "@/lib/console/client-detail";
import { getClient } from "@/lib/console/clients";
import { canAdjustCredits, canReadAudit, canWrite } from "@/lib/console/jwt";
import { requireOperatorPage } from "@/lib/console/page-session";
import AuditTable from "../../AuditTable";
import CreditAdjust from "./CreditAdjust";
import ModuleToggles, { type ModuleRow } from "./ModuleToggles";

export const dynamic = "force-dynamic";

type Params = Promise<{ orgId: string }>;
type SearchParams = Promise<{ tab?: string; cursor?: string }>;

const TABS = [
  ["overview", "Overview"],
  ["modules", "Modules"],
  ["credits", "Credits"],
  ["users", "Users"],
  ["audit", "Audit"],
] as const;
type Tab = (typeof TABS)[number][0];

const card = "hv-card rounded-xl px-4 py-5";
const unavailable = (what: string) => (
  <p role="alert" className="hv-card rounded-xl px-4 py-6 text-sm text-red-300">
    {what} is unavailable right now. Try again shortly.
  </p>
);

export default async function ClientPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { orgId } = await params;
  const sp = await searchParams;
  const tab: Tab = (TABS.find(([id]) => id === sp.tab)?.[0] ?? "overview") as Tab;
  const cursor = typeof sp.cursor === "string" ? sp.cursor.slice(0, 300) : "";
  const here = `/console/clients/${orgId}?tab=${tab}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
  const { cfg, operator } = await requireOperatorPage(here);
  const role = operator.claims.role;

  const found = await getClient(fetch, cfg, operator.token, orgId);
  if (!found.ok) {
    if (found.upstream === 401) redirect(`/api/console/session/refresh?next=${encodeURIComponent(here)}`);
    if (found.upstream === 404) notFound();
    return (
      <div className="mx-auto max-w-5xl">
        <Link href="/console/clients" className="text-sm text-[#60a5fa] hover:underline">
          ← Clients
        </Link>
        <p role="alert" className="hv-card mt-4 rounded-xl px-4 py-6 text-sm text-red-300">
          {found.upstream === 403 ? "Your role cannot view this client." : "This client is unavailable right now. Try again shortly."}
        </p>
      </div>
    );
  }
  const c = found.client;

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/console/clients" className="text-sm text-[#60a5fa] hover:underline">
        ← Clients
      </Link>
      <header className="mb-5 mt-2">
        <h1 className="text-2xl font-semibold text-[#f0f4f8]">{c.displayName}</h1>
        <p className="font-mono text-xs text-[#8b9bb4]">{c.orgId}</p>
      </header>

      <nav className="mb-5 flex gap-1 border-b border-[#2a3548]" aria-label="Client sections">
        {TABS.map(([id, label]) => (
          <Link
            key={id}
            href={`/console/clients/${orgId}?tab=${id}`}
            aria-current={tab === id ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === id ? "border-[#60a5fa] text-[#f0f4f8]" : "border-transparent text-[#8b9bb4] hover:text-[#f0f4f8]"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      {tab === "overview" ? (
        <dl className={`${card} grid gap-4 sm:grid-cols-2`}>
          {[
            ["Status", c.status],
            ["Plan", c.planCode ?? "—"],
            ["Entitlement", c.entitlementStatus ?? "none"],
            ["Members", String(c.memberCount)],
            ["Created", c.createdAt ? c.createdAt.slice(0, 10) : "—"],
            ["Products", c.apps.length ? c.apps.join(", ") : "—"],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs uppercase tracking-wide text-[#8b9bb4]">{k}</dt>
              <dd className="mt-1 text-sm text-[#f0f4f8]">{v}</dd>
            </div>
          ))}
          <div className="sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-[#8b9bb4]">Modules on</dt>
            <dd className="mt-1 flex flex-wrap gap-1">
              {c.modules === null ? (
                <span className="text-sm text-[#8b9bb4]">unknown</span>
              ) : c.modules.length === 0 ? (
                <span className="text-sm text-[#8b9bb4]">none</span>
              ) : (
                c.modules.map((m) => (
                  <span key={m} className="rounded border border-[#2a3548] bg-[#1c2535] px-1.5 py-0.5 font-mono text-xs text-[#f0f4f8]">
                    {m}
                  </span>
                ))
              )}
            </dd>
          </div>
        </dl>
      ) : null}

      {tab === "modules" ? await modulesTab() : null}
      {tab === "credits" ? await creditsTab() : null}
      {tab === "users" ? await usersTab() : null}
      {tab === "audit" ? await auditTab() : null}
    </div>
  );

  async function modulesTab() {
    if (!found.ok) return null;
    const registry = await getModuleRegistry(fetch, cfg, operator.token);
    if (registry === null) return unavailable("The module list");
    const on = new Set(c.modules ?? []);
    const known = new Set(registry.filter((m) => m.active).map((m) => m.code));
    const rows: ModuleRow[] = [
      ...registry.filter((m) => m.active).map((m) => ({ code: m.code, displayName: m.displayName, enabled: on.has(m.code) })),
      // A module the client has but the registry no longer lists must stay visible, so it can still be switched off.
      ...[...on].filter((code) => !known.has(code)).map((code) => ({ code, displayName: code, enabled: true })),
    ];
    return (
      <>
        {!found.entitlementsAvailable ? (
          <p role="status" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
            Module information is temporarily unavailable, so changes are turned off.
          </p>
        ) : null}
        <ModuleToggles orgId={orgId} version={c.entitlementVersion ?? 0} modules={rows} canEdit={canWrite(role) && found.entitlementsAvailable} />
      </>
    );
  }

  async function creditsTab() {
    const r = await getCredits(fetch, cfg, operator.token, orgId);
    if (!r.ok) return r.upstream === 403 ? <p role="alert" className="hv-card rounded-xl px-4 py-6 text-sm text-red-300">Your role cannot view credits.</p> : unavailable("Credits");
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ["Balance", r.balance],
            ["Available", r.available],
            ["Reserved", r.reserved],
          ].map(([k, v]) => (
            <div key={k as string} className={card}>
              <p className="text-xs uppercase tracking-wide text-[#8b9bb4]">{k}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[#f0f4f8]">{(v as number).toLocaleString("en-US")}</p>
              <p className="text-xs text-[#8b9bb4]">{((v as number) / 100).toFixed(2)} USD</p>
            </div>
          ))}
        </div>
        {canAdjustCredits(role) ? <CreditAdjust orgId={orgId} /> : <p className="text-xs text-[#8b9bb4]">Your role can view credits but not change them.</p>}
        <div className="hv-card overflow-x-auto rounded-xl">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-[#2a3548] text-xs uppercase tracking-wide text-[#8b9bb4]">
              <tr>
                <th className="px-4 py-3">When (UTC)</th>
                <th className="px-4 py-3">Kind</th>
                <th className="px-4 py-3 text-right">Credits</th>
                <th className="px-4 py-3 text-right">Balance after</th>
                <th className="px-4 py-3">Reference</th>
              </tr>
            </thead>
            <tbody>
              {r.entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#8b9bb4]">
                    No credit activity yet.
                  </td>
                </tr>
              ) : (
                r.entries.map((e) => (
                  <tr key={e.id} className="border-b border-[#1c2535] last:border-0">
                    <td className="whitespace-nowrap px-4 py-2 text-[#c5d0e0]">{e.createdAt.replace("T", " ").slice(0, 19)}</td>
                    <td className="px-4 py-2 text-[#c5d0e0]">{e.kind}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${e.amount < 0 ? "text-red-300" : "text-emerald-300"}`}>{e.amount.toLocaleString("en-US")}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-[#c5d0e0]">{e.balanceAfter.toLocaleString("en-US")}</td>
                    <td className="max-w-xs truncate px-4 py-2 text-xs text-[#8b9bb4]">{e.reference}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  async function usersTab() {
    const r = await getMembers(fetch, cfg, operator.token, orgId, cursor || undefined);
    if (!r.ok) return r.upstream === 403 ? <p role="alert" className="hv-card rounded-xl px-4 py-6 text-sm text-red-300">Your role cannot view users.</p> : unavailable("The user list");
    return (
      <>
        <div className="hv-card overflow-x-auto rounded-xl">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="border-b border-[#2a3548] text-xs uppercase tracking-wide text-[#8b9bb4]">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Joined</th>
              </tr>
            </thead>
            <tbody>
              {r.members.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#8b9bb4]">
                    No users.
                  </td>
                </tr>
              ) : (
                r.members.map((m) => (
                  <tr key={`${m.userId}:${m.appId}`} className="border-b border-[#1c2535] last:border-0">
                    <td className="px-4 py-2">
                      <p className="text-[#f0f4f8]">{m.displayName ?? m.email}</p>
                      {m.displayName ? <p className="text-xs text-[#8b9bb4]">{m.email}</p> : null}
                    </td>
                    <td className="px-4 py-2 text-[#c5d0e0]">{m.role}</td>
                    <td className="px-4 py-2 text-[#c5d0e0]">{m.appId}</td>
                    <td className="px-4 py-2 text-[#c5d0e0]">{m.active ? "active" : "inactive"}</td>
                    <td className="px-4 py-2 text-[#c5d0e0]">{m.joinedAt ? m.joinedAt.slice(0, 10) : "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {r.nextCursor ? (
          <div className="mt-4 text-right">
            <Link href={`/console/clients/${orgId}?tab=users&cursor=${encodeURIComponent(r.nextCursor)}`} className="text-sm font-semibold text-[#60a5fa] hover:underline">
              Next page →
            </Link>
          </div>
        ) : null}
      </>
    );
  }

  async function auditTab() {
    if (!canReadAudit(role)) return <p role="alert" className="hv-card rounded-xl px-4 py-6 text-sm text-red-300">Your role cannot read the audit trail.</p>;
    const r = await getAuditEvents(fetch, cfg, operator.token, { tenant: orgId, cursor: cursor || undefined, limit: 50 });
    const next = r.ok && r.nextCursor ? `/console/clients/${orgId}?tab=audit&cursor=${encodeURIComponent(r.nextCursor)}` : null;
    return <AuditTable result={r} nextHref={next} showTenant={false} />;
  }
}
