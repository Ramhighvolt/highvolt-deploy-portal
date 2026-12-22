import { NextResponse } from "next/server";
import { adjustCredits } from "@/lib/console/client-detail";
import { configOrNotFound, problem, readJsonBody, requireOperator } from "@/lib/console/handler";
import { publicStatus } from "@/lib/console/service-client";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ orgId: string }> };

/**
 * Grants or adjusts one client's credits. Owners, admins and billing only. The browser makes up the idempotency key
 * once per form, so a double click or a retry after a timeout cannot post twice; the platform records who and why.
 */
export async function POST(request: Request, ctx: Ctx) {
  const cfg = configOrNotFound();
  if (cfg instanceof NextResponse) return cfg;
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  const who = await requireOperator(cfg, { credits: true });
  if (who instanceof NextResponse) return who;
  const { orgId } = await ctx.params;
  const r = await adjustCredits(fetch, cfg, who.token, {
    orgId,
    kind: parsed.body.kind,
    amount: parsed.body.amount,
    reason: parsed.body.reason,
    key: parsed.body.key,
  });
  if (!r.ok) {
    const p = publicStatus(r.upstream);
    return problem(p.status, p.message);
  }
  return NextResponse.json({ ok: true, replay: r.replay, balance: r.balanceAfter }, { headers: { "cache-control": "no-store" } });
}
