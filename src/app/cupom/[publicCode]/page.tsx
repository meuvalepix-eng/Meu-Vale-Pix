"use client";

import { useEffect, useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { BrandLogo } from "@/components/brand-logo";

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
  const [coupon, setCoupon] = useState<PublicCoupon | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void params.then(({ publicCode }) => {
      if (!active) return;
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
  const couponQrDataUrl = useMemo(() => {
    if (!coupon || typeof window === "undefined") return "";
    const qr = qrcode(0, "M");
    qr.addData(`${window.location.origin}/cupom/${encodeURIComponent(coupon.code)}`);
    qr.make();
    return qr.createDataURL(6, 8);
  }, [coupon?.code]);

  return (
    <main className="page-shell site-page-shell public-coupon-page-shell">
      <header className="site-header site-header-scenery">
        <BrandLogo
          className="site-header-home-link"
          imageClassName="site-header-scenery-image"
          imageStyle={{ width: "220px", height: "auto" }}
        />
      </header>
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
            {couponQrDataUrl && (
              <img
                className="public-coupon-qr"
                src={couponQrDataUrl}
                alt="QR Code para consultar este cupom"
                width="220"
                height="220"
              />
            )}
            {coupon.status === "WINNER" && result.tone === "winner" && coupon.prizeAmountCents !== null && (
              <p className="public-coupon-prize">
                Prêmio por ganhador: <strong>{money(coupon.prizeAmountCents)}</strong>
              </p>
            )}
            {result.detail && <p className="public-coupon-detail">{result.detail}</p>}
            <p className="public-coupon-store">Loja emissora: <strong>{coupon.storeName}</strong></p>
            <p className="public-coupon-code">Cupom: <strong>{coupon.code}</strong></p>
          </div>
        ) : null}
      </section>
    </main>
  );
}
