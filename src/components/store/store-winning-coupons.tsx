"use client";

import { useCallback, useEffect, useState } from "react";

type WinningCoupon = {
  id: string;
  code: string;
  drawnAt: string | null;
  batchNumber: number;
  payoutStatus: "NOT_REQUESTED" | "PENDING" | "PROCESSING" | "UNKNOWN" | "FAILED";
  updatedAt: string | null;
};

type WinningCouponsResponse = {
  pendingCount: number;
  failedCount: number;
  pending: WinningCoupon[];
  failed: WinningCoupon[];
};

const dateLabel = (value: string | null) =>
  value ? new Date(value).toLocaleString("pt-BR") : "Data não disponível";

export function StoreWinningCoupons() {
  const [data, setData] = useState<WinningCouponsResponse>({
    pendingCount: 0,
    failedCount: 0,
    pending: [],
    failed: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/store/winning-coupons", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar os bilhetes premiados.");
      setData(body as WinningCouponsResponse);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar os bilhetes premiados.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void load(); }, 0);
    const interval = window.setInterval(() => { void load(); }, 30_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(interval);
    };
  }, [load]);

  function renderCoupon(coupon: WinningCoupon) {
    const failed = coupon.payoutStatus === "FAILED";
    const statusLabel = failed
      ? "Falha registrada no pagamento"
      : coupon.payoutStatus === "UNKNOWN"
        ? "Resultado inconclusivo — aguardando conciliação"
        : coupon.payoutStatus === "PROCESSING"
          ? "Pagamento em processamento"
          : coupon.payoutStatus === "PENDING"
            ? "Pagamento pendente"
            : "Pagamento ainda não solicitado";

    return (
      <article className="round-option" key={coupon.id}>
        <strong>Bilhete premiado · {coupon.code}</strong>
        <p>Grupo #{coupon.batchNumber}</p>
        <p>{statusLabel}</p>
        <p>Sorteado em: {dateLabel(coupon.drawnAt)}</p>
        {coupon.updatedAt && <p>Última atualização: {dateLabel(coupon.updatedAt)}</p>}
      </article>
    );
  }

  return (
    <section className="feature-card store-winning-coupons" aria-labelledby="store-winning-coupons-heading">
      <span className="feature-label">Acompanhamento da loja</span>
      <h2 id="store-winning-coupons-heading">Bilhetes premiados</h2>
      <p className="store-compact-note">
        A lista mostra somente os bilhetes premiados desta loja. Pagamentos concluídos não aparecem aqui.
        Uma falha registrada é apresentada separadamente e não significa que o Pix esteja pendente.
      </p>
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {loading ? <p>Carregando bilhetes premiados…</p> : (
        <>
          <div className="store-summary-grid">
            <article className="store-summary-tile">
              <span>Aguardando pagamento ou conciliação</span>
              <strong aria-live="polite">{data.pendingCount.toLocaleString("pt-BR")}</strong>
            </article>
            <article className="store-summary-tile">
              <span>Com falha registrada</span>
              <strong aria-live="polite">{data.failedCount.toLocaleString("pt-BR")}</strong>
            </article>
          </div>
          <h3>Em andamento</h3>
          {data.pending.length === 0
            ? <p>Nenhum bilhete aguardando pagamento ou conciliação.</p>
            : <div className="admin-round-list">{data.pending.map(renderCoupon)}</div>}
          {data.failed.length > 0 && (
            <>
              <h3>Pagamentos com falha</h3>
              <div className="admin-round-list">{data.failed.map(renderCoupon)}</div>
            </>
          )}
        </>
      )}
      <div className="round-actions">
        <button type="button" disabled={loading} onClick={() => { setLoading(true); void load(); }}>
          Atualizar lista
        </button>
        <span>Atualização automática a cada 30 segundos</span>
      </div>
    </section>
  );
}
