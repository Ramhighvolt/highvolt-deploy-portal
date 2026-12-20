import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/require-api-auth';

const validStatus = (value: unknown) => value === 'new' || value === 'contacted' || value === 'closed';

export async function GET(request: Request) {
  const { response } = await requireApiAuth();
  if (response) return response;
  const base = process.env.BOOKINGS_API_BASE ?? '';
  const token = process.env.BOOKINGS_PORTAL_API_TOKEN ?? '';
  if (!base || !token) return NextResponse.json({ success: false, configured: false, rows: [], missing: ['BOOKINGS_API_BASE', 'BOOKINGS_PORTAL_API_TOKEN'] }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const incoming = new URL(request.url);
  const upstream = new URL('/api/v2/staff/calculator-assessments', base);
  for (const key of ['status', 'from', 'to', 'search', 'limit', 'offset']) {
    const value = incoming.searchParams.get(key);
    if (value) upstream.searchParams.set(key, value.slice(0, 120));
  }
  try {
    const res = await fetch(upstream, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store' });
    const data = await res.json().catch(() => null);
    return NextResponse.json({ success: res.ok, ...(data ?? {}) }, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ success: false, error: 'Opportunity assessments are unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}

export async function PATCH(request: Request) {
  const { response } = await requireApiAuth();
  if (response) return response;
  const base = process.env.BOOKINGS_API_BASE ?? '';
  const token = process.env.BOOKINGS_PORTAL_API_TOKEN ?? '';
  if (!base || !token) return NextResponse.json({ success: false, error: 'Opportunity assessments are not configured' }, { status: 503 });
  const body = await request.json().catch(() => null);
  if (typeof body?.assessmentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.assessmentId) || !validStatus(body.enquiryStatus)) return NextResponse.json({ success: false, error: 'Invalid assessment update' }, { status: 400 });
  try {
    const res = await fetch(new URL(`/api/v2/staff/calculator-assessments/${encodeURIComponent(body.assessmentId)}`, base), { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ assessmentId: body.assessmentId, enquiryStatus: body.enquiryStatus }), cache: 'no-store' });
    return NextResponse.json(await res.json().catch(() => ({ success: false })), { status: res.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ success: false, error: 'Opportunity assessments are unavailable' }, { status: 502 });
  }
}
