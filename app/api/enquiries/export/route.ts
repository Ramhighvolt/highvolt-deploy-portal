import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/require-api-auth";

const columns = ["enquiry_id", "full_name", "work_email", "company", "phone_number", "site", "source", "assigned_to", "enquiry_status", "email_status", "email_attempts", "created_at"] as const;
function csvCell(value: unknown) {
  let text = String(value ?? "").replace(/[\r\n]+/g, " ");
  if (/^[=+\-@\t]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const { response } = await requireApiAuth();
  if (response) return response;
  const base = process.env.BOOKINGS_API_BASE ?? "";
  const token = process.env.BOOKINGS_PORTAL_API_TOKEN ?? "";
  if (!base || !token) return NextResponse.json({ success: false, error: "Enquiries are not configured" }, { status: 503 });
  const incoming = new URL(request.url);
  const upstream = new URL("/api/v2/staff/enquiries", base);
  for (const key of ["status", "from", "to", "search"]) {
    const value = incoming.searchParams.get(key);
    if (value) upstream.searchParams.set(key, value.slice(0, 200));
  }
  upstream.searchParams.set("limit", "5000");
  upstream.searchParams.set("offset", "0");
  try {
    const res = await fetch(upstream, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store" });
    const data = await res.json().catch(() => null) as { rows?: Record<string, unknown>[] } | null;
    if (!res.ok || !Array.isArray(data?.rows)) return NextResponse.json({ success: false, error: "Export unavailable" }, { status: res.status || 502 });
    const csv = [columns.join(","), ...data.rows.map((row) => columns.map((key) => csvCell(row[key])).join(","))].join("\r\n");
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="ledgerline-enquiries.csv"', "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Export unavailable" }, { status: 502 });
  }
}
