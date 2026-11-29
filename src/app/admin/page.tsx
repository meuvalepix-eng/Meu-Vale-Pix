import { AreaShell } from "@/components/area-shell";
import { AdminStoreManager } from "@/components/admin/admin-store-manager";
import { AdminPlatformCommission } from "@/components/admin/admin-platform-commission";
import { AdminBenefitsOverview } from "@/components/admin/admin-benefits-overview";
import { AdminCouponMonitor } from "@/components/admin/admin-coupon-monitor";
import { requireRole } from "@/lib/auth/require-role";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");

  return (
    <AreaShell title="Administrador Geral" username={user.username} description="Gestão da plataforma Meu Vale Pix.">
      <div className="admin-page-layout">
        <AdminBenefitsOverview />
        <AdminCouponMonitor />
        <AdminPlatformCommission />
        <AdminStoreManager />
      </div>
    </AreaShell>
  );
}
