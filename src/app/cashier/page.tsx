import { AreaShell } from "@/components/area-shell";
import { requireRole } from "@/lib/auth/require-role";
import { CashierCouponForm } from "@/components/cashier/cashier-coupon-form";
import { CashierCouponLookup } from "@/components/cashier/cashier-coupon-lookup";

export const dynamic = "force-dynamic";

export default async function CashierPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const params = await searchParams;
  const appMode = params.app === "1";
  const user = await requireRole("CASHIER", { cashierApp: appMode });

  return (
    <AreaShell title="Maquininha" username={user.username} description="Registro de compras e emissão de cupons." compact appMode={appMode}>
      <CashierCouponForm />
      <CashierCouponLookup />
    </AreaShell>
  );
}
