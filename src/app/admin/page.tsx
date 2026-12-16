import { AreaShell } from "@/components/area-shell";
import { AdminStoreManager } from "@/components/admin/admin-store-manager";
import { AdminSharedCouponDrawConfig } from "@/components/admin/admin-shared-coupon-draw-config";
import { AdminBenefitsOverview } from "@/components/admin/admin-benefits-overview";
import { AdminCouponMonitor } from "@/components/admin/admin-coupon-monitor";
import { AdminEventManager } from "@/components/admin/admin-event-manager";
import { requireRole } from "@/lib/auth/require-role";
import { authPrisma } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  const sharedConfigs = await authPrisma.couponDrawConfig.findMany({ orderBy: { productKey: "asc" } });

  return (
    <AreaShell title="Administrador Geral" username={user.username} description="Gestão da plataforma Meu Vale Pix.">
      <div className="admin-page-layout">
        <div className="admin-accordion-list">
          <details className="admin-accordion">
            <summary>
              <span>Visão geral da plataforma</span>
              <span className="admin-accordion-description">Indicadores gerais e resumo da operação.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminBenefitsOverview />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Eventos, prêmios e sorteios independentes</span>
              <span className="admin-accordion-description">Criar eventos, cadastrar um operador por evento, administrar prêmios, valores e regras dos grupos.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminEventManager />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Cupons e premiações</span>
              <span className="admin-accordion-description">Consultar cupons, acompanhar resultados e premiações.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminCouponMonitor />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Configuração dos lotes compartilhados</span>
              <span className="admin-accordion-description">Configurar os dois grupos, preços e ativação independente.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminSharedCouponDrawConfig initialConfigs={sharedConfigs.map((config) => ({ id: config.id, productKey: config.productKey, priceCents: config.priceCents, active: config.active, batchSize: config.batchSize, winnersPerBatch: config.winnersPerBatch, version: config.version, updatedAt: config.updatedAt.toISOString() }))} />
            </div>
          </details>

          <details className="admin-accordion">
            <summary>
              <span>Lojas e administradores</span>
              <span className="admin-accordion-description">Cadastrar lojas, gerenciar administradores e ajustar regras operacionais.</span>
            </summary>
            <div className="admin-accordion-content">
              <AdminStoreManager />
            </div>
          </details>
        </div>
      </div>
    </AreaShell>
  );
}
