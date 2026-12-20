import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/require-api-auth';

export async function GET(request: Request) {
  const { response } = await requireApiAuth();
  if (response) return response;
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ success: false, error: 'Invalid assessment' }, { status: 400 });
  const base = process.env.BOOKINGS_API_BASE ?? '';
  const token = process.env.BOOKINGS_PORTAL_API_TOKEN ?? '';
  if (!base || !token) return NextResponse.json({ success: false, error: 'Opportunity assessments are not configured' }, { status: 503 });
  try {
    const upstream = await fetch(new URL(`/api/v2/staff/calculator-assessments/${encodeURIComponent(id)}/pdf`, base), { headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf' }, cache: 'no-store' });
    if (!upstream.ok) return NextResponse.json({ success: false, error: 'Assessment PDF is unavailable' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength > 1024 * 1024) return NextResponse.json({ success: false, error: 'Assessment PDF exceeds the size limit' }, { status: 502 });
    return new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="LedgerLine-Assessment-${id}.pdf"`, 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ success: false, error: 'Assessment PDF is unavailable' }, { status: 502 });
  }
}
