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
    detail: "Este cupom premiado já teve seu resgate confirmado.",
  };
  if (coupon.status === "STORE_CLAIMABLE") return {
    title: "Prazo de resgate encerrado",
    detail: "O prazo de 30 dias para o consumidor terminou. O eventual saque fica disponível exclusivamente para a loja emissora.",
  };
  if (coupon.status === "STORE_REDEEMED") return {
    title: "Prêmio liquidado para a loja emissora",
    detail: "O prazo do consumidor terminou e o prêmio foi liquidado para a loja de origem.",
  };
  if (coupon.status === "EXPIRED" || (coupon.status === "WINNER" && coupon.redemptionDeadline && Date.now() >= new Date(coupon.redemptionDeadline).getTime())) return {
    title: "Prazo de resgate encerrado",
    detail: "O prêmio ficou disponível por 30 dias corridos após o sorteio. Esse prazo terminou.",
  };
  if (coupon.status === "WINNER") return {
    title: "Cupom premiado!",
    detail: "Parabéns! Dirija-se preferencialmente à loja onde você recebeu este cupom para resgatar seu prêmio.",
  };
  if (coupon.batchStatus === "OPEN") return {
    title: "Aguardando completar o lote",
    detail: "Este cupom já foi registrado e aguarda a conclusão do grupo de compras da própria loja.",
  };
  return {
    title: "Este cupom não foi premiado",
    detail: "O sorteio do lote foi concluído e este cupom não foi selecionado.",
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
      <section className="feature-card" aria-labelledby="coupon-lookup-heading">
        <span className="feature-label">Consulta pública · Somente leitura</span>
        <h1 id="coupon-lookup-heading">Consulta do cupom</h1>
        {loading ? <p>Consultando cupom…</p> : error ? <p role="alert" className="note-inline form-feedback-error">{error}</p> : coupon && result ? (
          <>
            <div className="round-option">
              <p><strong>{result.title}</strong></p>
              <p>{result.detail}</p>
            </div>
            <div className="round-options">
              <article className="round-option"><strong>{coupon.prizeAmountCents === null ? "A calcular" : money(coupon.prizeAmountCents)}</strong><br />Valor do prêmio por ganhador</article>
              <article className="round-option"><strong>{coupon.storeName}</strong><br />Loja emissora</article>
              <article className="round-option"><strong>#{coupon.batchNumber}</strong><br />Grupo da loja emissora</article>
            </div>
            <p>Cupom: <strong>{coupon.code}</strong></p>
            <p>Emitido em: {date(coupon.issuedAt)}</p>
            <p>Sorteio: {date(coupon.drawnAt ?? coupon.batchCompletedAt)}</p>
            {coupon.status === "WINNER" && coupon.redemptionDeadline && <p>Prazo final para resgate: <strong>{date(coupon.redemptionDeadline)}</strong></p>}
          </>
        ) : null}
        <p className="note-inline">Esta página serve somente para consultar o resultado. O resgate não pode ser iniciado por celular ou navegador; quando premiado e dentro do prazo, procure a loja emissora e apresente o QR Code à maquininha autorizada.</p>
        {code && <p className="note-inline">Código de consulta: {code}</p>}
      </section>
    </main>
  );
}
