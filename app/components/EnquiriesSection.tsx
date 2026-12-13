"use client";

import { useCallback, useEffect, useState } from "react";

type Enquiry = {
  enquiry_id: string; full_name: string; work_email: string; company: string; phone_number?: string;
  site: string; source: string; assigned_to: string; enquiry_status: "new" | "contacted" | "closed";
  email_status: string; email_attempts: number; created_at: string; updated_at?: string;
};
type Reply = { success?: boolean; rows?: Enquiry[]; summary?: Record<string, number>; error?: string };
const inputClass = "rounded-lg border border-[#2a3548] bg-[#131b29] px-3 py-2 text-sm text-[#e8ecf1] outline-none focus:border-[#3b82f6]";
const statuses = ["new", "contacted", "closed"] as const;

export default function EnquiriesSection() {
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [expanded, setExpanded] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const params = new URLSearchParams({ limit: "20", offset: String(offset) });
    if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const res = await fetch(`/api/enquiries?${params}`, { cache: "no-store" });
      const data = await res.json() as Reply & { summary?: Record<string, number>; total?: number };
      if (!res.ok || !data.success) throw new Error(data.error || "Could not load enquiries");
      setRows(data.rows || []); setSummary(data.summary || {}); setTotal(data.total ?? (offset + (data.rows?.length || 0)));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load enquiries"); }
    finally { setLoading(false); }
  }, [offset, search, status, from, to]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function updateStatus(row: Enquiry, enquiryStatus: string) {
    setBusy(row.enquiry_id); setError("");
    try {
      const res = await fetch("/api/enquiries", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enquiryId: row.enquiry_id, enquiryStatus }) });
      if (!res.ok) throw new Error("Could not update enquiry status");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update enquiry status"); }
    finally { setBusy(""); }
  }

  async function retryEmail(row: Enquiry) {
    setBusy(row.enquiry_id); setError("");
    try {
      const res = await fetch("/api/enquiries/retry-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enquiryId: row.enquiry_id }) });
      if (!res.ok) throw new Error("Notification cannot be retried yet");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Notification retry failed"); }
    finally { setBusy(""); }
  }

  const exportParams = new URLSearchParams();
  if (search.trim()) exportParams.set("search", search.trim());
  if (status) exportParams.set("status", status);
  if (from) exportParams.set("from", from);
  if (to) exportParams.set("to", to);

  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-xl font-semibold text-[#f0f4f8]">Ledgerline enquiries</h2><p className="mt-1 text-sm text-[#8b9bb4]">Website enquiries and notification status</p></div>
      <a className="rounded-lg border border-[#2a3548] bg-[#131b29] px-4 py-2 text-sm font-medium text-[#dbe5f3] hover:border-[#3b82f6]" href={`/api/enquiries/export?${exportParams}`}>Export CSV</a>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {[["Total", summary.total], ["New", summary.newCount], ["Contacted", summary.contactedCount], ["Closed", summary.closedCount], ["Notification issues", summary.notificationIssues]].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-[#2a3548] bg-[#111925] p-4"><p className="text-xs text-[#8b9bb4]">{label}</p><p className="mt-2 text-2xl font-semibold text-[#f0f4f8]">{Number(value || 0)}</p></div>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <input className={`${inputClass} min-w-56 flex-1`} aria-label="Search enquiries" placeholder="Search name, email, company or phone" value={search} onChange={(e) => { setSearch(e.target.value); setOffset(0); }} />
      <select className={inputClass} aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}><option value="">All statuses</option>{statuses.map((item) => <option key={item} value={item}>{item}</option>)}</select>
      <input className={inputClass} type="date" aria-label="Created from" value={from} onChange={(e) => { setFrom(e.target.value); setOffset(0); }} />
      <input className={inputClass} type="date" aria-label="Created to" value={to} onChange={(e) => { setTo(e.target.value); setOffset(0); }} />
    </div>
    {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</p>}
    <div className="overflow-x-auto rounded-xl border border-[#2a3548] bg-[#111925]">
      <table className="w-full min-w-[1000px] text-left text-sm"><thead className="border-b border-[#2a3548] text-xs uppercase tracking-wide text-[#6b7d96]"><tr>{["Contact", "Company", "Phone", "Source", "Received", "Assigned", "Status", "Email", ""].map((head) => <th key={head} className="px-4 py-3 font-medium">{head}</th>)}</tr></thead>
        <tbody className="divide-y divide-[#202c3d]">{loading ? <tr><td className="px-4 py-8 text-[#8b9bb4]" colSpan={9}>Loading enquiries…</td></tr> : rows.length === 0 ? <tr><td className="px-4 py-8 text-[#8b9bb4]" colSpan={9}>No enquiries match these filters.</td></tr> : rows.map((row) => <tr key={row.enquiry_id} className="align-top text-[#dbe5f3]">
          <td className="px-4 py-3"><button className="text-left font-medium text-[#93c5fd] hover:underline" onClick={() => setExpanded(expanded === row.enquiry_id ? "" : row.enquiry_id)}>{row.full_name}</button><div className="text-xs text-[#8b9bb4]">{row.work_email}</div></td><td className="px-4 py-3">{row.company}</td><td className="px-4 py-3">{row.phone_number || "—"}</td><td className="px-4 py-3">{row.source}</td><td className="px-4 py-3">{new Date(row.created_at).toLocaleString()}</td><td className="px-4 py-3">{row.assigned_to}</td>
          <td className="px-4 py-3"><select className={inputClass} disabled={busy === row.enquiry_id} value={row.enquiry_status} onChange={(e) => void updateStatus(row, e.target.value)}>{statuses.map((item) => <option key={item} value={item}>{item}</option>)}</select></td><td className="px-4 py-3"><span>{row.email_status}</span>{row.email_status === "failed" && row.email_attempts < 3 && <button className="ml-2 text-xs text-amber-300 hover:underline" disabled={busy === row.enquiry_id} onClick={() => void retryEmail(row)}>Retry</button>}</td><td className="px-4 py-3"><a className="text-xs text-[#8b9bb4] hover:text-white" href={`https://quantumledgerline.com`}>Ledgerline</a></td>
        </tr>).flatMap((node, index) => { const row = rows[index]; return [node, expanded === row?.enquiry_id ? <tr key={`${row.enquiry_id}-detail`}><td colSpan={9} className="bg-[#0d1420] px-4 py-3 text-xs text-[#8b9bb4]">Enquiry ID: {row.enquiry_id} · Website: {row.site} · Attempts: {row.email_attempts} · Updated: {row.updated_at ? new Date(row.updated_at).toLocaleString() : "—"}</td></tr> : null]; })}</tbody>
      </table>
    </div>
    <div className="flex items-center justify-between text-sm text-[#8b9bb4]"><span>{rows.length ? `${offset + 1}–${offset + rows.length}` : 0} of {total}</span><div className="flex gap-2"><button className="rounded-lg border border-[#2a3548] px-3 py-2 disabled:opacity-40" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - 20))}>Previous</button><button className="rounded-lg border border-[#2a3548] px-3 py-2 disabled:opacity-40" disabled={rows.length < 20 || loading} onClick={() => setOffset(offset + 20)}>Next</button></div></div>
  </section>;
}
