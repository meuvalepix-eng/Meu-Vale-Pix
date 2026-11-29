import { AreaShell } from "@/components/area-shell";
import { StorePixKeyManager } from "@/components/store/store-pix-key-manager";
import { StoreBillingManager } from "@/components/store/store-billing-manager";
import { StoreTerminalManager } from "@/components/store/store-terminal-manager";
import { StoreExpiredCouponClaims } from "@/components/store/store-expired-coupon-claims";
import { StoreCouponHistory } from "@/components/store/store-coupon-history";
import { requireRole } from "@/lib/auth/require-role";
import { authPrisma } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function StorePage() {
  const user = await requireRole("STORE_ADMIN");
  const store = await authPrisma.store.findUnique({
    where: { adminUserId: user.id },
    select: {
      id: true, name: true, status: true, commissionRateBasisPoints: true, couponLimit: true,
      _count: { select: { users: true } },
    },
  });
  const queue = store
    ? await authPrisma.couponQueueState.findUnique({ where: { id: store.id } })
    : null;
  const activeGroup = queue?.currentBatchId
    ? await authPrisma.couponBatch.findUnique({
        where: { id: queue.currentBatchId },
        select: { sequenceNumber: true, batchSize: true, winnersPerBatch: true, ruleVersion: true, status: true },
      })
    : null;

  return (
    <AreaShell title="Administrador da Loja" username={user.username} description="Gestão dos acessos e operações da sua loja.">
      <div className="admin-page-layout">
        <section className="feature-card" aria-labelledby="store-home-heading">
          <span className="feature-label">Área administrativa da loja</span>
          <h1 id="store-home-heading">{store?.name ?? "Loja"}</h1>
          {!store ? (
            <p role="alert">Não foi possível localizar o estabelecimento vinculado a esta conta. Entre em contato com o administrador da plataforma.</p>
          ) : (
            <>
              <p>Conta administrativa: <strong>{user.username}</strong></p>
              <p>Situação: <strong>{store.status === "ACTIVE" ? "Ativa" : store.status === "BLOCKED" ? "Bloqueada" : "Pendente"}</strong></p>
              <div className="round-options">
                <article className="round-option"><strong>{(store.commissionRateBasisPoints / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</strong><br />Percentual da plataforma</article>
                <article className="round-option"><strong>{store.couponLimit}</strong><br />Limite de cupons por ciclo</article>
                <article className="round-option"><strong>{store._count.users}</strong><br />Acessos vinculados</article>
              </div>
              <p>O cadastro da loja e as regras comerciais são administrados pela plataforma. Os acessos operacionais e as maquininhas são gerenciados nesta área.</p>
              <h2>Grupo de cupons da loja</h2>
              {activeGroup && queue ? (
                <div className="round-options">
                  <article className="round-option"><strong>#{activeGroup.sequenceNumber}</strong><br />Grupo atual</article>
                  <article className="round-option"><strong>{queue.currentBatchCount}/{activeGroup.batchSize}</strong><br />Compras acumuladas em todas as maquininhas</article>
                  <article className="round-option"><strong>{activeGroup.winnersPerBatch}</strong><br />Ganhadores ao fechar o grupo</article>
                </div>
              ) : <p className="note-inline">O primeiro grupo será criado quando a loja emitir seu primeiro cupom.</p>}
            </>
          )}
        </section>
        {store?.status === "ACTIVE" && <StoreBillingManager />}
        {store?.status === "ACTIVE" && <StoreTerminalManager />}
        {store?.status === "ACTIVE" && <StorePixKeyManager />}
        {store?.status === "ACTIVE" && <StoreCouponHistory />}
        {store?.status === "ACTIVE" && <StoreExpiredCouponClaims />}
      </div>
    </AreaShell>
  );
}
