"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type PublicCoupon = {
  code: string;
  purchaseAmountCents: number;
  prizeAmountCents: number | null;
  status: "ACTIVE" | "WINNER" | "REDEEMED" | "EXPIRED" | "STORE_CLAIMABLE" | "STORE_REDEEMED";
  issuedAt: string;
  drawnAt: string | null;
  redemptionDeadline: string | null;
  redeemedAt: string | null;
  storeName: string;
  batchNumber: number;
  batchStatus: "OPEN" | "DRAWN";
  batchCompletedAt: string | null;
};

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const date = (value: string | null) => value
  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value))
  : "—";

function statusFor(coupon: PublicCoupon) {
  if (coupon.status === "REDEEMED") return {
    title: "Prêmio já resgatado",
    detail: "O prêmio deste cupom já foi resgatado.",
    tone: "completed",
  };
  if (coupon.status === "STORE_CLAIMABLE" || coupon.status === "EXPIRED" ||
      (coupon.status === "WINNER" && coupon.redemptionDeadline && Date.now() >= new Date(coupon.redemptionDeadline).getTime())) return {
    title: "Prazo de resgate encerrado",
    detail: "O prazo para resgatar este prêmio terminou.",
    tone: "expired",
  };
  if (coupon.status === "STORE_REDEEMED") return {
    title: "Prêmio liquidado",
    detail: "O prêmio foi destinado à loja emissora.",
    tone: "completed",
  };
  if (coupon.status === "WINNER") return {
    title: "Cupom premiado!",
    detail: `Dirija-se à loja ${coupon.storeName}, onde o cupom foi emitido, para resgatar seu prêmio. Apresente o QR Code na maquininha autorizada.`,
    tone: "winner",
  };
  if (coupon.batchStatus === "OPEN") return {
    title: "Aguardando sorteio",
    detail: "",
    tone: "pending",
  };
  return {
    title: "Cupom não premiado",
    detail: "O sorteio foi realizado e este cupom não foi contemplado.",
    tone: "not-winner",
  };
}

export default function PublicCouponPage({ params }: { params: Promise<{ publicCode: string }> }) {
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<PublicCoupon | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void params.then(({ publicCode }) => {
      if (!active) return;
      setCode(publicCode);
      return fetch("/api/public/coupons/" + encodeURIComponent(publicCode), { cache: "no-store" })
        .then(async (response) => {
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar o cupom.");
          if (active) setCoupon(body.coupon as PublicCoupon);
        });
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "Não foi possível consultar o cupom.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [params]);

  const result = coupon ? statusFor(coupon) : null;

  return (
    <main className="page-shell site-page-shell">
      <header className="site-header"><Link href="/">MEU VALE PIX</Link></header>
      <section className="feature-card public-coupon-page" aria-labelledby="coupon-lookup-heading">
        <span className="feature-label">MEU VALE PIX</span>
        <h1 id="coupon-lookup-heading">Resultado do cupom</h1>
        {loading ? (
          <p className="public-coupon-loading" role="status">Consultando cupom…</p>
        ) : error ? (
          <p role="alert" className="note-inline form-feedback-error">{error}</p>
        ) : coupon && result ? (
          <div className={`public-coupon-result is-${result.tone}`} aria-live="polite">
            <h2>{result.title}</h2>
            {coupon.status === "WINNER" && result.tone === "winner" && coupon.prizeAmountCents !== null && (
              <p className="public-coupon-prize">
                Prêmio por ganhador: <strong>{money(coupon.prizeAmountCents)}</strong>
              </p>
            )}
            {result.detail && <p className="public-coupon-detail">{result.detail}</p>}
            <p className="public-coupon-code">Cupom: <strong>{coupon.code}</strong></p>
          </div>
        ) : null}
      </section>
    </main>
  );
}
