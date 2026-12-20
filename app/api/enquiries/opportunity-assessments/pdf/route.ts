import { NextResponse } from 'next/server';
import { createHmac } from 'node:crypto';
import { requireApiAuth } from '@/lib/require-api-auth';

export async function GET(request: Request) {
  const { session, response } = await requireApiAuth();
  if (response) return response;
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ success: false, error: 'Invalid assessment' }, { status: 400 });
  const base = process.env.BOOKINGS_API_BASE ?? '';
  const token = process.env.BOOKINGS_PORTAL_API_TOKEN ?? '';
  const identity = session?.user?.email?.trim().toLowerCase() ?? '';
  const identityTime = String(Date.now());
  if (!identity) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const identitySignature = createHmac('sha256', token).update(`pdf\n${identity}\n${identityTime}`).digest('hex');
  if (!base || !token) return NextResponse.json({ success: false, error: 'Opportunity assessments are not configured' }, { status: 503 });
  try {
    const upstream = await fetch(new URL(`/api/v2/staff/calculator-assessments/${encodeURIComponent(id)}/pdf`, base), { headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf', 'X-Staff-Identity': identity, 'X-Staff-Identity-Time': identityTime, 'X-Staff-Identity-Signature': identitySignature }, cache: 'no-store' });
    if (!upstream.ok) return NextResponse.json({ success: false, error: 'Assessment PDF is unavailable' }, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
    const length = Number(upstream.headers.get('content-length') || 0);
    if (length > 1024 * 1024) return NextResponse.json({ success: false, error: 'Assessment PDF exceeds the size limit' }, { status: 502 });
    if (!upstream.body) return NextResponse.json({ success: false, error: 'Assessment PDF is unavailable' }, { status: 502 });
    const reader = upstream.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 1024 * 1024) { await reader.cancel(); return NextResponse.json({ success: false, error: 'Assessment PDF exceeds the size limit' }, { status: 502 }); } chunks.push(value); }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="LedgerLine-Assessment-${id}.pdf"`, 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ success: false, error: 'Assessment PDF is unavailable' }, { status: 502 });
  }
}
