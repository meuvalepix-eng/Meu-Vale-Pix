import { AreaShell } from "@/components/area-shell";
import { AdminStoreManager } from "@/components/admin/admin-store-manager";
import { AdminBenefitsOverview } from "@/components/admin/admin-benefits-overview";
import { AdminBenefitsSimulator } from "@/components/admin/admin-benefits-simulator";
import { AdminCouponDrawConfig } from "@/components/admin/admin-coupon-draw-config";
import { requireRole } from "@/lib/auth/require-role";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");

  return (
    <AreaShell title="Administração" username={user.username} description="Gestão geral do Meu Vale Pix — Plataforma de Benefícios.">
      <div className="admin-page-layout">
        <AdminBenefitsOverview />
        <AdminStoreManager />
        <div className="admin-accordion-list">
          <details className="admin-accordion">
            <summary><span>Parâmetros e regras dos lotes de cupons</span></summary>
            <div className="admin-accordion-content">
              <AdminCouponDrawConfig />
            </div>
          </details>
          <details className="admin-accordion">
            <summary><span>Simulação econômica</span></summary>
            <div className="admin-accordion-content">
              <AdminBenefitsSimulator />
            </div>
          </details>
        </div>
      </div>
    </AreaShell>
  );
}
