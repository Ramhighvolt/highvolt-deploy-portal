import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/require-api-auth";

export async function POST(request: Request) {
  const { response } = await requireApiAuth();
  if (response) return response;
  const base = process.env.BOOKINGS_API_BASE ?? "";
  const token = process.env.BOOKINGS_PORTAL_API_TOKEN ?? "";
  const body = await request.json().catch(() => null);
  if (!base || !token) return NextResponse.json({ success: false, error: "Enquiries are not configured" }, { status: 503 });
  if (typeof body?.enquiryId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.enquiryId)) return NextResponse.json({ success: false, error: "Invalid enquiry" }, { status: 400 });
  try {
    const res = await fetch(new URL(`/api/v2/staff/enquiries/${encodeURIComponent(body.enquiryId)}/retry-email`, base), { method: "POST", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store" });
    return NextResponse.json(await res.json().catch(() => ({ success: false })), { status: res.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ success: false, error: "Enquiries are unavailable" }, { status: 502 });
  }
}
