import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuditEvents } from "@/lib/console/audit";
import { canReadAudit } from "@/lib/console/jwt";
import { requireOperatorPage } from "@/lib/console/page-session";
import AuditTable from "../AuditTable";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(v: string | string[] | undefined, max = 100): string {
  return (typeof v === "string" ? v : "").slice(0, max);
}

const FIELD =
  "mt-1 block rounded-lg border border-[#2a3548] bg-[#0f1623] px-3 py-2 text-sm text-[#f0f4f8]";

/** The platform-wide audit trail: every client, every operator action, filterable, newest first. */
export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const f = {
    tenant: one(sp.tenant, 64),
    action: one(sp.action, 64),
    outcome: one(sp.outcome, 16),
    category: one(sp.category, 16),
    from: one(sp.from, 10),
    to: one(sp.to, 10),
  };
  const cursor = one(sp.cursor, 300);
  const qs = (extra: Record<string, string> = {}) =>
    new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v) as [string, string][]).toString();
  const { cfg, operator } = await requireOperatorPage(`/console/audit${qs(cursor ? { cursor } : {}) ? `?${qs(cursor ? { cursor } : {})}` : ""}`);

  if (!canReadAudit(operator.claims.role)) {
    return (
      <div className="mx-auto max-w-6xl">
        <h1 className="text-2xl font-semibold text-[#f0f4f8]">Audit</h1>
        <p role="alert" className="hv-card mt-4 rounded-xl px-4 py-6 text-sm text-red-300">
          Your role cannot read the audit trail.
        </p>
      </div>
    );
  }

  const result = await getAuditEvents(fetch, cfg, operator.token, { ...f, cursor: cursor || undefined, limit: 50 });
  if (!result.ok && result.upstream === 401) redirect("/api/console/session/refresh?next=/console/audit");
  const nextHref = result.ok && result.nextCursor ? `/console/audit?${qs({ cursor: result.nextCursor })}` : null;

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-[#f0f4f8]">Audit</h1>
        <p className="mt-1 text-sm text-[#8b9bb4]">Who did what, to which client, and whether it worked. Read only.</p>
      </header>

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm text-[#8b9bb4]">
          Client id
          <input name="tenant" defaultValue={f.tenant} maxLength={64} className={`${FIELD} w-48`} />
        </label>
        <label className="text-sm text-[#8b9bb4]">
          Action
          <input name="action" defaultValue={f.action} maxLength={64} placeholder="module.*" className={`${FIELD} w-44`} />
        </label>
        <label className="text-sm text-[#8b9bb4]">
          Result
          <select name="outcome" defaultValue={f.outcome} className={FIELD}>
            <option value="">All</option>
            <option value="SUCCESS">Success</option>
            <option value="FAILURE">Failure</option>
            <option value="DENIED">Denied</option>
          </select>
        </label>
        <label className="text-sm text-[#8b9bb4]">
          Category
          <select name="category" defaultValue={f.category} className={FIELD}>
            <option value="">All</option>
            {["AUTH", "ACCESS", "DATA", "CONFIG", "ADMIN", "BILLING", "SECURITY", "SYSTEM"].map((c) => (
              <option key={c} value={c}>
                {c.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-[#8b9bb4]">
          From
          <input type="date" name="from" defaultValue={f.from} className={FIELD} />
        </label>
        <label className="text-sm text-[#8b9bb4]">
          To
          <input type="date" name="to" defaultValue={f.to} className={FIELD} />
        </label>
        <button className="rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]" type="submit">
          Apply
        </button>
        {Object.values(f).some(Boolean) ? (
          <Link href="/console/audit" className="px-2 py-2 text-sm text-[#60a5fa] hover:underline">
            Clear
          </Link>
        ) : null}
      </form>

      <AuditTable result={result} nextHref={nextHref} showTenant />
    </div>
  );
}
