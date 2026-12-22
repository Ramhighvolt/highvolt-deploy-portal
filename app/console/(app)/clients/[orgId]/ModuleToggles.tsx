"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export type ModuleRow = { code: string; displayName: string; enabled: boolean };

const input =
  "w-full rounded-lg border border-[#2a3548] bg-[#0f1623] px-3 py-2 text-sm text-[#f0f4f8] outline-none focus:border-[#60a5fa]";

/**
 * One switch per registered module. A change needs a typed reason (the platform keeps it with the operator's name) and
 * carries the version the page was rendered from, so a stale page cannot overwrite someone else's change.
 */
export default function ModuleToggles({
  orgId,
  version,
  modules,
  canEdit,
}: {
  orgId: string;
  version: number;
  modules: ModuleRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<{ code: string; to: "enabled" | "disabled" } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function confirm() {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/console/clients/${encodeURIComponent(orgId)}/modules/${encodeURIComponent(pending.code)}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ state: pending.to, reason: reason.trim(), version }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(res.status === 409 || res.status === 412 ? "This client changed while you were looking. Reload and try again." : data.error ?? "The change was not accepted.");
      } else {
        setDone(`${pending.code} is now ${pending.to === "enabled" ? "on" : "off"}.`);
        setPending(null);
        setReason("");
        router.refresh();
      }
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {done ? (
        <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
          {done}
        </p>
      ) : null}
      <ul className="hv-card divide-y divide-[#1c2535] rounded-xl">
        {modules.map((m) => (
          <li key={m.code} className="flex items-center justify-between gap-4 px-4 py-3">
            <div>
              <p className="text-sm font-medium text-[#f0f4f8]">{m.displayName}</p>
              <p className="font-mono text-xs text-[#8b9bb4]">{m.code}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className={`rounded-full border px-2 py-0.5 text-xs ${m.enabled ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-[#2a3548] text-[#8b9bb4]"}`}>
                {m.enabled ? "On" : "Off"}
              </span>
              {canEdit ? (
                <button
                  type="button"
                  className="rounded-lg border border-[#2a3548] px-3 py-1.5 text-xs font-semibold text-[#f0f4f8] hover:bg-[#1c2535]"
                  onClick={() => {
                    setError("");
                    setDone("");
                    setPending({ code: m.code, to: m.enabled ? "disabled" : "enabled" });
                  }}
                >
                  {m.enabled ? "Turn off" : "Turn on"}
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {!canEdit ? <p className="text-xs text-[#8b9bb4]">Your role can view modules but not change them.</p> : null}

      {pending ? (
        <div role="dialog" aria-modal="true" aria-label="Confirm module change" className="hv-card space-y-3 rounded-xl p-4">
          <p className="text-sm text-[#f0f4f8]">
            Turn <span className="font-mono">{pending.code}</span> {pending.to === "enabled" ? "on" : "off"} for this client?
          </p>
          {pending.to === "disabled" ? (
            <p className="text-xs text-[#8b9bb4]">The module stops working for every user of this client within about a minute. Nothing is deleted, and turning it on again restores it.</p>
          ) : null}
          <label className="block text-sm text-[#8b9bb4]">
            Reason (kept in the audit log)
            <textarea className={input} rows={2} minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || reason.trim().length < 5}
              className="rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[#1d4ed8]"
              onClick={confirm}
            >
              {busy ? "Saving…" : "Confirm"}
            </button>
            <button type="button" disabled={busy} className="rounded-lg border border-[#2a3548] px-4 py-2 text-sm text-[#f0f4f8]" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
