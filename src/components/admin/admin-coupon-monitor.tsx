"use client";

import { useCallback, useEffect, useState } from "react";

type CouponRow = {
  id: string;
  publicCode: string;
  status: string;
  purchaseAmountCents: number;
  issuedAt: string;
  drawnAt: string | null;
  customerRedemptionDeadline: string | null;
  redeemedAt: string | null;
  storeClaimedAt: string | null;
  store: { id: string; name: string };
  batch: { sequenceNumber: number; averagePurchaseAmountCents: number | null; status: string };
  payout: null | {
    kind: string; method: string | null; status: string; amountCents: number;
    providerFailureReason: string | null; requestedAt: string | null; paidAt: string | null; updatedAt: string;
  };
};

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR") : "—";
const labels: Record<string, string> = {
  ACTIVE: "Aguardando grupo", WINNER: "Premiado", REDEEMED: "Resgatado",
  EXPIRED: "Expirado", STORE_CLAIMABLE: "Disponível para a loja", STORE_REDEEMED: "Resgatado pela loja",
};

export function AdminCouponMonitor() {
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [status, setStatus] = useState("");
  const [code, setCode] = useState("");
  const [appliedStatus, setAppliedStatus] = useState("");
  const [appliedCode, setAppliedCode] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: "30" });
      if (appliedStatus) params.set("status", appliedStatus);
      if (appliedCode.trim()) params.set("code", appliedCode.trim());
      const response = await fetch(`/api/admin/coupons?${params}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar os cupons.");
      setCoupons(body.coupons as CouponRow[]);
      setPage(body.page);
      setPages(body.pages);
      setTotal(body.total);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar cupons.");
    } finally {
      setLoading(false);
    }
  }, [appliedStatus, appliedCode]);

  useEffect(() => { void load(1); }, [load]);

  return (
    <section className="feature-card admin-coupon-monitor" aria-labelledby="admin-coupon-monitor-heading">
      <span className="feature-label">Consulta global</span>
      <h2 id="admin-coupon-monitor-heading">Cupons e premiações</h2>
      <form className="admin-round-create" onSubmit={(event) => { event.preventDefault(); setAppliedStatus(status); setAppliedCode(code); setPage(1); }}>
        <label>Código do cupom
          <input value={code} onChange={(event) => setCode(event.target.value)} maxLength={24} />
        </label>
        <label>Situação
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Todas</option>
            <option value="ACTIVE">Aguardando grupo</option>
            <option value="WINNER">Premiados</option>
            <option value="REDEEMED">Resgatados</option>
            <option value="EXPIRED">Expirados</option>
            <option value="STORE_CLAIMABLE">Disponíveis para a loja</option>
            <option value="STORE_REDEEMED">Resgatados pela loja</option>
          </select>
        </label>
        <button type="submit" disabled={loading}>Consultar</button>
      </form>
      <p className="note-inline">{total.toLocaleString("pt-BR")} cupons encontrados.</p>
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {loading ? <p>Carregando…</p> : coupons.length === 0 ? <p>Nenhum cupom encontrado.</p> : (
        <div className="admin-round-list">
          {coupons.map((coupon) => {
            const deadline = coupon.customerRedemptionDeadline ? new Date(coupon.customerRedemptionDeadline) : null;
            const nearDeadline = coupon.status === "WINNER" && deadline !== null
              && deadline.getTime() <= Date.now() + 10 * 24 * 60 * 60 * 1000;
            return (
              <article className="round-option" key={coupon.id}>
                <strong>{coupon.store.name} · {labels[coupon.status] ?? coupon.status}</strong>
                <p>Cupom: <strong>{coupon.publicCode}</strong> · Grupo #{coupon.batch.sequenceNumber}</p>
                <p>Compra: <strong>{money(coupon.purchaseAmountCents)}</strong> · Prêmio: <strong>{coupon.batch.averagePurchaseAmountCents === null ? "A calcular" : money(coupon.batch.averagePurchaseAmountCents)}</strong></p>
                <p>Emitido: {date(coupon.issuedAt)} · Sorteado: {date(coupon.drawnAt)}</p>
                {deadline && <p>Prazo do cliente: <strong>{date(coupon.customerRedemptionDeadline)}</strong>{nearDeadline ? " · Atenção: prazo próximo" : ""}</p>}
                {coupon.payout && <p>Pagamento: <strong>{coupon.payout.status}</strong> · {money(coupon.payout.amountCents)} · Atualizado: {date(coupon.payout.updatedAt)}</p>}
                {coupon.payout?.status === "FAILED" && <p role="alert" className="form-feedback-error">Falha: {coupon.payout.providerFailureReason ?? "Revisão necessária"}</p>}
                {coupon.redeemedAt && <p>Resgatado em: {date(coupon.redeemedAt)}</p>}
                {coupon.storeClaimedAt && <p>Resgatado pela loja em: {date(coupon.storeClaimedAt)}</p>}
              </article>
            );
          })}
        </div>
      )}
      <div className="round-actions">
        <button type="button" disabled={loading || page <= 1} onClick={() => void load(page - 1)}>Anterior</button>
        <span>Página {page} de {pages}</span>
        <button type="button" disabled={loading || page >= pages} onClick={() => void load(page + 1)}>Próxima</button>
      </div>
    </section>
  );
}
