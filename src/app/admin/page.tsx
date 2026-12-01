import { AreaShell } from "@/components/area-shell";
import { AdminStoreManager } from "@/components/admin/admin-store-manager";
import { AdminSharedCouponDrawConfig } from "@/components/admin/admin-shared-coupon-draw-config";
import { AdminBenefitsOverview } from "@/components/admin/admin-benefits-overview";
import { AdminCouponMonitor } from "@/components/admin/admin-coupon-monitor";
import { requireRole } from "@/lib/auth/require-role";
import { authPrisma } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  const sharedConfig = await authPrisma.couponDrawConfig.findUnique({ where: { id: "global" } });

  return (
    <AreaShell title="Administrador Geral" username={user.username} description="Gestão da plataforma Meu Vale Pix.">
      <div className="admin-page-layout">
        <AdminBenefitsOverview />
        <AdminCouponMonitor />
        <AdminSharedCouponDrawConfig initialConfig={sharedConfig ? { batchSize: sharedConfig.batchSize, winnersPerBatch: sharedConfig.winnersPerBatch, version: sharedConfig.version, updatedAt: sharedConfig.updatedAt.toISOString() } : null} />
        <AdminStoreManager />
      </div>
    </AreaShell>
  );
}
