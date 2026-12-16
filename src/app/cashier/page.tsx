import { AreaShell } from "@/components/area-shell";
import { CashierWorkspace } from "@/components/cashier/cashier-workspace";
import { EventOperatorWorkspace } from "@/components/cashier/event-operator-workspace";
import { requireRole } from "@/lib/auth/require-role";

export const dynamic = "force-dynamic";

export default async function CashierPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const params = await searchParams;
  const appMode = params.app === "1";
  const user = await requireRole("CASHIER", { cashierApp: appMode });

  if (appMode) return user.storeId ? <CashierWorkspace appMode /> : <EventOperatorWorkspace />;

  return (
    <AreaShell title="Maquininha" username={user.username} compact linkHome={false}>
      {user.storeId ? <CashierWorkspace /> : <EventOperatorWorkspace />}
    </AreaShell>
  );
}
