"use client";

import { useMemo, useState } from "react";
import qrcode from "qrcode-generator";

type IssuedCoupon = {
  code: string;
  purchaseAmountCents: number;
  prizeAmountCents: number | null;
  status: "ACTIVE" | "WINNER";
  issuedAt: string;
  redemptionDeadline: string | null;
};

type IssueResponse = {
  coupon?: IssuedCoupon;
  batch?: { sequenceNumber: number; status: "OPEN" | "DRAWN"; completedAt: string | null } | null;
  replayed?: boolean;
  error?: string;
};

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function makeIdempotencyKey() {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();
  const bytes = new Uint8Array(24);
  cryptoApi.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function toCents(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 2_147_483_647 ? cents : null;
}

export function CashierCouponForm() {
  const [amount, setAmount] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());
  const [coupon, setCoupon] = useState<IssuedCoupon | null>(null);
  const [batch, setBatch] = useState<IssueResponse["batch"]>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const couponUrl = coupon && typeof window !== "undefined"
    ? `${window.location.origin}/cupom/${encodeURIComponent(coupon.code)}`
    : "";
  const qrDataUrl = useMemo(() => {
    if (!couponUrl) return "";
    const qr = qrcode(0, "M");
    qr.addData(couponUrl);
    qr.make();
    return qr.createDataURL(6, 8);
  }, [couponUrl]);

  async function issue() {
    const purchaseAmountCents = toCents(amount);
    if (!purchaseAmountCents) {
      setError("Informe um valor de compra válido, maior que zero e com até duas casas decimais.");
      return;
    }
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cashier/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey, purchaseAmountCents }),
      });
      const body = await response.json() as IssueResponse;
      if (!response.ok || !body.coupon) throw new Error(body.error ?? "Não foi possível emitir o cupom.");
      setCoupon(body.coupon);
      setBatch(body.batch ?? null);
      setMessage(body.replayed
        ? "A emissão anterior foi recuperada. Nenhum cupom duplicado foi criado."
        : "Cupom emitido e registrado no grupo da loja.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha na emissão. Tente novamente sem alterar a compra.");
      // Keep the same idempotency key so a retry cannot issue a duplicate coupon.
    } finally {
      setSubmitting(false);
    }
  }

  function newSale() {
    setCoupon(null);
    setBatch(null);
    setAmount("");
    setError("");
    setMessage("");
    setIdempotencyKey(makeIdempotencyKey());
  }

  return (
    <section className="feature-card cashier-coupon-form" aria-labelledby="cashier-coupon-heading">
      <span className="feature-label">Operação da maquininha</span>
      <h1 id="cashier-coupon-heading">Registrar compra e emitir cupom</h1>
      {!coupon ? (
        <>
          <p>Informe somente o valor integral da compra. Não solicite nome, telefone ou qualquer contato do consumidor.</p>
          <label htmlFor="purchase-amount">Valor da compra (R$)</label>
          <input
            id="purchase-amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            max="21474836.47"
            step="0.01"
            placeholder="0,00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            disabled={submitting}
            required
          />
          <button type="button" onClick={() => void issue()} disabled={submitting || !amount.trim()}>
            {submitting ? "Registrando compra…" : "Emitir cupom"}
          </button>
          {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
          {message && <p role="status" className="note-inline">{message}</p>}
          <p className="note-inline">Se a conexão falhar, tente novamente com a mesma compra. A chave de segurança impede a emissão duplicada.</p>
        </>
      ) : (
        <>
          <p role="status" className="note-inline">{message}</p>
          <div className="cashier-coupon-ticket">
            <p><strong>MEU VALE PIX</strong></p>
            <p>Valor da compra: <strong>{money(coupon.purchaseAmountCents)}</strong></p>
            {coupon.prizeAmountCents !== null && <p>Prêmio por ganhador: <strong>{money(coupon.prizeAmountCents)}</strong></p>}
            {qrDataUrl && <img src={qrDataUrl} alt={`QR Code do cupom ${coupon.code}`} width="240" height="240" />}
            <p><strong>{coupon.code}</strong></p>
            <p>Leia o QR Code para consultar o resultado do cupom.</p>
          </div>
          <p>Grupo da loja: <strong>{batch ? `#${batch.sequenceNumber}` : "Registrado"}</strong></p>
          <p><strong>{coupon.status === "WINNER" ? "Cupom premiado!" : batch?.status === "DRAWN" ? "Cupom não premiado." : "Aguardando completar o grupo da loja."}</strong></p>
          {coupon.status === "WINNER" && coupon.redemptionDeadline && <p>Prazo de resgate: <strong>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(coupon.redemptionDeadline))}</strong></p>}
          <a href={couponUrl} target="_blank" rel="noreferrer">Abrir consulta pública do cupom</a>
          <div className="round-actions cashier-coupon-actions">
            <button type="button" onClick={() => window.print()}>Imprimir cupom</button>
            <button type="button" onClick={newSale}>Nova compra</button>
          </div>
          <p className="note-inline">O QR Code é somente para consulta. O resgate do prêmio, quando houver, é feito na maquininha autorizada da loja emissora.</p>
        </>
      )}
    </section>
  );
}
