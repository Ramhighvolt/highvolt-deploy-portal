"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

const input =
  "w-full rounded-lg border border-[#2a3548] bg-[#0f1623] px-3 py-2 text-sm text-[#f0f4f8] outline-none focus:border-[#60a5fa]";

/** A new key per form, reused for retries of the same submission so the platform posts it once. */
function newKey(): string {
  return crypto.randomUUID();
}

/** Grant (add) or adjust (add or remove) credits; the amount is in credits, 100 credits = 1 USD. */
export default function CreditAdjust({ orgId }: { orgId: string }) {
  const router = useRouter();
  const key = useRef(newKey());
  const [kind, setKind] = useState<"grant" | "adjust">("grant");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const n = Number(amount);
  const valid = Number.isInteger(n) && n !== 0 && Math.abs(n) <= 1_000_000 && (kind === "adjust" || n > 0) && reason.trim().length >= 5;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await fetch(`/api/console/clients/${encodeURIComponent(orgId)}/credits`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ kind, amount: n, reason: reason.trim(), key: key.current }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; balance?: number; replay?: boolean };
      if (!res.ok) {
        setError(data.error ?? "The change was not accepted.");
      } else {
        setDone(`Done. New balance: ${data.balance ?? "updated"} credits.`);
        setAmount("");
        setReason("");
        key.current = newKey();
        router.refresh();
      }
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="hv-card space-y-3 rounded-xl p-4">
      <h3 className="text-sm font-semibold text-[#f0f4f8]">Grant or adjust credits</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-[#8b9bb4]">
          Action
          <select className={input} value={kind} onChange={(e) => setKind(e.target.value === "adjust" ? "adjust" : "grant")}>
            <option value="grant">Grant (add)</option>
            <option value="adjust">Adjust (add or remove)</option>
          </select>
        </label>
        <label className="text-sm text-[#8b9bb4]">
          Credits
          <input className={input} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.trim())} placeholder={kind === "grant" ? "500" : "-200 or 200"} />
        </label>
        <p className="self-end pb-2 text-xs text-[#8b9bb4]">{Number.isInteger(n) && n !== 0 ? `${(Math.abs(n) / 100).toFixed(2)} USD at 100 credits per USD` : "100 credits = 1 USD"}</p>
      </div>
      <label className="block text-sm text-[#8b9bb4]">
        Reason (kept in the audit log)
        <textarea className={input} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      ) : null}
      {done ? (
        <p role="status" className="text-sm text-emerald-300">
          {done}
        </p>
      ) : null}
      <button type="submit" disabled={busy || !valid} className="rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-[#1d4ed8]">
        {busy ? "Saving…" : "Apply"}
      </button>
    </form>
  );
}
