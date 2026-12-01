"use client";

import { useCallback, useEffect, useState } from "react";

type Claim = {
  code: string;
  status: string;
  amountCents: number;
  deadline: string | null;
  batchNumber: number;
  payout: null | {
    id: string;
    status: string;
    providerStatus: string | null;
    amountCents: number;
    destinationMasked: string | null;
    requestedAt: string | null;
    paidAt: string | null;
    receipt: null | {
      receiptCode: string;
      version: number;
      createdAt: string;
      snapshot: {
        description?: string;
        storeName?: string;
        couponCode?: string;
        amountCents?: number;
        destinationMasked?: string | null;
        providerTransferId?: string;
        confirmedAt?: string;
        status?: string;
      };
    };
  };
};

type ClaimList = {
  storePix: { validated: boolean; destinationMasked: string | null; keyType: string | null };
  coupons: Claim[];
};

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function StoreExpiredCouponClaims() {
  const [data, setData] = useState<ClaimList | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/store/coupon-claims", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar os prêmios.");
      setData(body as ClaimList);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar os prêmios.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function requestClaim() {
    if (!selectedCode) return;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/store/coupon-claims", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ publicCode: selectedCode }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível solicitar o saque.");
      setSelectedCode(null);
      setNotice(body.message ?? "Saque solicitado. Aguardando confirmação do Pix.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao solicitar o saque.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="feature-card" aria-labelledby="store-expired-coupon-claims-heading">
      <span className="feature-label">Prêmios não resgatados pelo consumidor</span>
      <h2 id="store-expired-coupon-claims-heading">Prêmios liberados para a loja</h2>
      <p>Após 30 dias corridos da conclusão do sorteio, o direito de resgate passa exclusivamente para a loja que emitiu o cupom. O saque é feito por Pix para a chave cadastrada da própria loja.</p>
      {loading ? <p>Consultando prêmios liberados…</p> : <>
        <div className="round-option">
          <strong>Chave Pix de recebimento</strong>
          <p>Destino: {data?.storePix.destinationMasked ?? "Não disponível"}</p>
          <p>Situação: <strong>{data?.storePix.validated ? "Titularidade validada" : "Aguardando validação"}</strong></p>
          {!data?.storePix.validated && <p className="note-inline">O saque fica bloqueado até a validação da titularidade da chave Pix.</p>}
        </div>
        {data?.coupons.length ? <div className="admin-list">
          {data.coupons.map((coupon) => (
            <article className="round-option" key={coupon.code}>
              <strong>{money(coupon.amountCents)}</strong>
              <p>Cupom: <strong>{coupon.code}</strong></p>
              <p>Grupo da loja: #{coupon.batchNumber}</p>
              {coupon.deadline && <p>Fim do prazo do consumidor: {new Date(coupon.deadline).toLocaleString("pt-BR")}</p>}
              {coupon.payout ? <>
                <p>Solicitação: <strong>{coupon.payout.status === "PAID" ? "Pago" : coupon.payout.status === "FAILED" ? "Falha confirmada — revisão necessária" : "Em processamento / aguardando conciliação"}</strong></p>
                {coupon.payout.destinationMasked && <p>Destino: {coupon.payout.destinationMasked}</p>}
                {coupon.payout.paidAt && <p>Pago em: {new Date(coupon.payout.paidAt).toLocaleString("pt-BR")}</p>}
                {coupon.payout.receipt && coupon.payout.status === "PAID" && <div className="round-option" aria-label="Comprovante digital do saque">
                  <strong>Comprovante digital · {coupon.payout.receipt.receiptCode}</strong>
                  <p>{coupon.payout.receipt.snapshot.description ?? "Saque de prêmio não resgatado pela loja."}</p>
                  <p>Loja: {coupon.payout.receipt.snapshot.storeName ?? "—"}</p>
                  <p>Valor: <strong>{money(coupon.payout.receipt.snapshot.amountCents ?? coupon.payout.amountCents)}</strong></p>
                  <p>Destino Pix: {coupon.payout.receipt.snapshot.destinationMasked ?? coupon.payout.destinationMasked ?? "—"}</p>
                  <p>Transação: {coupon.payout.receipt.snapshot.providerTransferId ?? "—"}</p>
                  {coupon.payout.receipt.snapshot.confirmedAt && <p>Confirmado em: {new Date(coupon.payout.receipt.snapshot.confirmedAt).toLocaleString("pt-BR")}</p>}
                  <p className="note-inline">Comprovante exclusivamente digital. Não há impressão física para saque de prêmio abandonado.</p>
                </div>}
              </> : coupon.status === "STORE_CLAIMABLE" ? <>
                <p>Situação: <strong>Disponível para saque da loja</strong></p>
                <button type="button" disabled={!data?.storePix.validated || submitting} onClick={() => setSelectedCode(selectedCode === coupon.code ? null : coupon.code)}>
                  Solicitar saque
                </button>
                {selectedCode === coupon.code && <div className="round-option">
                  <p>Confirmar transferência de <strong>{money(coupon.amountCents)}</strong> para <strong>{data?.storePix.destinationMasked}</strong>?</p>
                  <div className="round-actions">
                    <button type="button" disabled={submitting} onClick={() => void requestClaim()}>{submitting ? "Solicitando…" : "Confirmar saque Pix"}</button>
                    <button type="button" disabled={submitting} onClick={() => setSelectedCode(null)}>Cancelar</button>
                  </div>
                </div>}
              </> : <p>Prêmio resgatado pela loja. O comprovante histórico não está disponível para esta operação antiga.</p>}
            </article>
          ))}
        </div> : <p>Nenhum prêmio está liberado para saque desta loja no momento.</p>}
      </>}
      <div className="round-actions">
        <button type="button" disabled={loading || submitting} onClick={() => void load()}>Atualizar prêmios</button>
      </div>
      <div className="form-feedback-slot" aria-live="polite">
        {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
        {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
      </div>
    </section>
  );
}
