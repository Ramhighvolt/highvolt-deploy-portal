import Link from "next/link";
import type { AuditEvent } from "@/lib/console/audit";

const OUTCOME_STYLE: Record<string, string> = {
  SUCCESS: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  FAILURE: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  DENIED: "border-red-500/40 bg-red-500/10 text-red-300",
};

type Failure = { ok: false; upstream: number; configured: boolean };
type Success = { ok: true; events: AuditEvent[]; nextCursor: string | null; configured: boolean };

export function auditFailureMessage(r: Failure): string {
  if (!r.configured) return "The Audit Service is not connected to this Console yet.";
  if (r.upstream === 400) return "Those filters were not valid.";
  if (r.upstream === 403) return "Your role cannot read the audit trail.";
  return "The audit trail is unavailable right now. Try again shortly.";
}

/** Read-only list of audit events; every cell is text, never markup, so an event can carry nothing executable. */
export default function AuditTable({ result, nextHref, showTenant }: { result: Failure | Success; nextHref: string | null; showTenant: boolean }) {
  if (!result.ok) {
    return (
      <p role="alert" className="hv-card rounded-xl px-4 py-6 text-sm text-red-300">
        {auditFailureMessage(result)}
      </p>
    );
  }
  return (
    <>
      <div className="hv-card overflow-x-auto rounded-xl">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-[#2a3548] text-xs uppercase tracking-wide text-[#8b9bb4]">
            <tr>
              <th className="px-4 py-3">When (UTC)</th>
              {showTenant ? <th className="px-4 py-3">Client</th> : null}
              <th className="px-4 py-3">Who</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">Result</th>
            </tr>
          </thead>
          <tbody>
            {result.events.length === 0 ? (
              <tr>
                <td colSpan={showTenant ? 6 : 5} className="px-4 py-10 text-center text-[#8b9bb4]">
                  No events match.
                </td>
              </tr>
            ) : (
              result.events.map((e) => (
                <tr key={e.eventId} className="border-b border-[#1c2535] align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-[#c5d0e0]">{e.occurredAt.replace("T", " ").slice(0, 19)}</td>
                  {showTenant ? <td className="px-4 py-3 font-mono text-xs text-[#c5d0e0]">{e.tenantId}</td> : null}
                  <td className="px-4 py-3">
                    <p className="text-[#f0f4f8]">{e.actorId ?? e.actorType}</p>
                    <p className="text-xs text-[#8b9bb4]">{e.actorRole ?? e.actorType}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono text-xs text-[#f0f4f8]">{e.action}</p>
                    {e.reason ? <p className="mt-1 max-w-xs text-xs text-[#8b9bb4]">{e.reason}</p> : null}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#c5d0e0]">
                    {e.resourceType}
                    {e.resourceId ? <span className="block font-mono text-[#8b9bb4]">{e.resourceId}</span> : null}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2 py-0.5 text-xs ${OUTCOME_STYLE[e.outcome] ?? "border-[#2a3548] text-[#c5d0e0]"}`}>{e.outcome.toLowerCase()}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {nextHref ? (
        <div className="mt-4 text-right">
          <Link href={nextHref} className="text-sm font-semibold text-[#60a5fa] hover:underline">
            Older events →
          </Link>
        </div>
      ) : null}
    </>
  );
}
