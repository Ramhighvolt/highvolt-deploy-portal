import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("enquiries portal APIs require the existing authenticated server-side proxy", async () => {
  const route = await readFile(new URL("../app/api/enquiries/route.ts", import.meta.url), "utf8");
  const retry = await readFile(new URL("../app/api/enquiries/retry-email/route.ts", import.meta.url), "utf8");
  const exportRoute = await readFile(new URL("../app/api/enquiries/export/route.ts", import.meta.url), "utf8");
  for (const source of [route, retry, exportRoute]) {
    assert.match(source, /requireApiAuth/);
    assert.match(source, /BOOKINGS_PORTAL_API_TOKEN/);
    assert.match(source, /Authorization: `Bearer \$\{token\}`/);
  }
  assert.match(route, /\/api\/v2\/staff\/enquiries/);
  assert.match(retry, /retry-email/);
  assert.match(exportRoute, /csvCell/);
  assert.match(exportRoute, /filename="ledgerline-enquiries\.csv"/);
});

test("Enquiries is a portal section and is rendered in the authenticated dashboard", async () => {
  const nav = await readFile(new URL("../lib/navigation.ts", import.meta.url), "utf8");
  const sidebar = await readFile(new URL("../app/components/Sidebar.tsx", import.meta.url), "utf8");
  const dashboard = await readFile(new URL("../app/components/DashboardClient.tsx", import.meta.url), "utf8");
  assert.match(nav, /\| "enquiries"/);
  assert.match(sidebar, /id: "enquiries", label: "Enquiries"/);
  assert.match(dashboard, /activeSection === "enquiries"/);
});
