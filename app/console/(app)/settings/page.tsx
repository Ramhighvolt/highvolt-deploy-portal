import { getModuleRegistry } from "@/lib/console/client-detail";
import { canAdjustCredits, canReadAudit, canWrite } from "@/lib/console/jwt";
import { requireOperatorPage } from "@/lib/console/page-session";

export const dynamic = "force-dynamic";

const card = "hv-card rounded-xl px-4 py-5";

/** What this operator may do, the product's module catalog, and which services this Console is connected to. */
export default async function SettingsPage() {
  const { cfg, operator } = await requireOperatorPage("/console/settings");
  const role = operator.claims.role;
  const modules = await getModuleRegistry(fetch, cfg, operator.token);

  const abilities: [string, boolean][] = [
    ["View clients, users and credits", true],
    ["Turn modules on or off", canWrite(role)],
    ["Grant or adjust credits", canAdjustCredits(role)],
    ["Read the audit trail", canReadAudit(role)],
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-[#f0f4f8]">Settings</h1>
        <p className="mt-1 text-sm text-[#8b9bb4]">Read only. Operators and roles are managed in the platform, not here.</p>
      </header>

      <section className={card} aria-labelledby="access">
        <h2 id="access" className="text-sm font-semibold text-[#f0f4f8]">
          My access
        </h2>
        <p className="mt-1 text-sm text-[#8b9bb4]">
          Signed in as role <span className="font-semibold text-[#f0f4f8]">{role.replace(/_/g, " ")}</span>.
        </p>
        <ul className="mt-3 space-y-1 text-sm">
          {abilities.map(([label, ok]) => (
            <li key={label} className={ok ? "text-emerald-300" : "text-[#8b9bb4]"}>
              {ok ? "✓" : "—"} {label}
            </li>
          ))}
        </ul>
      </section>

      <section className={card} aria-labelledby="credits">
        <h2 id="credits" className="text-sm font-semibold text-[#f0f4f8]">
          Credits
        </h2>
        <p className="mt-1 text-sm text-[#c5d0e0]">1 USD = 100 credits. Every grant and adjustment is recorded with the operator and the reason.</p>
      </section>

      <section className={card} aria-labelledby="modules">
        <h2 id="modules" className="text-sm font-semibold text-[#f0f4f8]">
          Module catalog for {cfg.appId}
        </h2>
        {modules === null ? (
          <p className="mt-2 text-sm text-amber-300">The module list is unavailable right now.</p>
        ) : modules.length === 0 ? (
          <p className="mt-2 text-sm text-[#8b9bb4]">No modules are registered for this product.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#1c2535]">
            {modules.map((m) => (
              <li key={m.code} className="flex items-center justify-between py-2 text-sm">
                <span className="text-[#f0f4f8]">
                  {m.displayName} <span className="font-mono text-xs text-[#8b9bb4]">{m.code}</span>
                </span>
                <span className="text-xs text-[#8b9bb4]">{m.parentCode ? `part of ${m.parentCode}` : "top level"}{m.active ? "" : " · retired"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card} aria-labelledby="services">
        <h2 id="services" className="text-sm font-semibold text-[#f0f4f8]">
          Connected services
        </h2>
        <ul className="mt-2 space-y-1 text-sm text-[#c5d0e0]">
          <li>Directory and sign-in: configured</li>
          <li>Modules and credits: configured</li>
          <li>Audit trail: {cfg.auditUrl ? "configured" : "not connected"}</li>
        </ul>
      </section>
    </div>
  );
}
