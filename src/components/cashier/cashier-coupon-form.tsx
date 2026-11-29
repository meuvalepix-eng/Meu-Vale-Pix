"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

type AndroidPrinterBridge = {
  imprimirCupomJson?: (json: string, requestId: string) => void;
};

declare global {
  interface Window { AndroidPrinter?: AndroidPrinterBridge; }
}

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

export function CashierCouponForm({ appMode = false, onScan }: { appMode?: boolean; onScan?: () => void }) {
  const [amount, setAmount] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());
  const [coupon, setCoupon] = useState<IssuedCoupon | null>(null);
  const [batch, setBatch] = useState<IssueResponse["batch"]>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printMessage, setPrintMessage] = useState("");

  const couponUrl = coupon && typeof window !== "undefined"
    ? `${window.location.origin}/cupom/${encodeURIComponent(coupon.code)}`
    : "";
  const printRequestIdRef = useRef<string | null>(null);
  const qrDataUrl = useMemo(() => {
    if (!couponUrl) return "";
    const qr = qrcode(0, "M");
    qr.addData(couponUrl);
    qr.make();
    return qr.createDataURL(6, 8);
  }, [couponUrl]);

  const newSale = useCallback(() => {
    setCoupon(null);
    setBatch(null);
    setAmount("");
    setError("");
    setMessage("");
    setPrintMessage("");
    setIdempotencyKey(makeIdempotencyKey());
  }, []);

  useEffect(() => {
    function onPrintResult(event: Event) {
      const detail = (event as CustomEvent<{ requestId: string; success: boolean; error?: string }>).detail;
      if (!detail || detail.requestId !== printRequestIdRef.current) return;
      printRequestIdRef.current = null;
      setPrinting(false);
      setPrintMessage(detail.success ? "Cupom impresso." : (detail.error ?? "Falha na impressão."));
      if (detail.success && appMode) window.setTimeout(newSale, 700);
    }
    window.addEventListener("mvp:coupon-print-result", onPrintResult);
    return () => window.removeEventListener("mvp:coupon-print-result", onPrintResult);
  }, [appMode, newSale]);


  function printCoupon(ticket: IssuedCoupon) {
    const bridge = window.AndroidPrinter;
    const requestId = globalThis.crypto.randomUUID();
    if (appMode && bridge?.imprimirCupomJson) {
      printRequestIdRef.current = requestId;
      setPrinting(true);
      setPrintMessage("");
      try {
        bridge.imprimirCupomJson(JSON.stringify({
          code: ticket.code,
          url: `${window.location.origin}/cupom/${encodeURIComponent(ticket.code)}`,
          purchaseAmountCents: ticket.purchaseAmountCents,
          prizeAmountCents: ticket.prizeAmountCents,
        }), requestId);
      } catch {
        printRequestIdRef.current = null;
        setPrinting(false);
        setPrintMessage("Não foi possível iniciar a impressão.");
      }
      return;
    }
    if (appMode) {
      setPrintMessage("Impressora Bluetooth indisponível. Verifique a conexão da maquininha.");
      return;
    }
    window.print();
  }

  function appendKey(key: string) {
    setAmount((current) => {
      if (key === "clear") return "";
      if (key === "back") return current.slice(0, -1);
      if (key === "," || key === ".") return current.includes(",") ? current : (current || "0") + ",";
      const separator = current.indexOf(",");
      if (separator >= 0 && current.length - separator > 2) return current;
      if (current.replace(",", "").length >= 11) return current;
      return current + key;
    });
    setError("");
  }

  async function issue() {
    const purchaseAmountCents = toCents(amount);
    if (!purchaseAmountCents) {
      setError(appMode ? "Valor inválido." : "Informe um valor de compra válido, maior que zero e com até duas casas decimais.");
      return;
    }
    setSubmitting(true);
    setError("");
    setMessage("");
    setPrintMessage("");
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
      setMessage(body.replayed ? "Emissão recuperada." : "Cupom emitido.");
      if (appMode && window.AndroidPrinter?.imprimirCupomJson) {
        window.setTimeout(() => printCoupon(body.coupon!), 0);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha na emissão. Tente novamente sem alterar a compra.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={`feature-card cashier-coupon-form${appMode ? " cashier-terminal-sale" : ""}`} aria-labelledby="cashier-coupon-heading">
      {!appMode && <span className="feature-label">Operação da maquininha</span>}
      <h1 id="cashier-coupon-heading">{coupon ? "Cupom" : appMode ? "Valor da compra" : "Registrar compra e emitir cupom"}</h1>
      {!coupon ? (
        <>
          {!appMode && <p>Informe somente o valor integral da compra. Não solicite nome, telefone ou qualquer contato do consumidor.</p>}
          <label className={appMode ? "cashier-terminal-amount-label" : ""} htmlFor="purchase-amount">{appMode ? "R$" : "Valor da compra (R$)"}</label>
          <input
            id="purchase-amount"
            className={appMode ? "cashier-terminal-amount" : ""}
            type="text"
            inputMode="none"
            placeholder="0,00"
            value={amount}
            onChange={(event) => appMode ? undefined : setAmount(event.target.value)}
            readOnly={appMode}
            disabled={submitting}
            required
          />
          {appMode && (
            <div className="cashier-terminal-keypad" aria-label="Teclado numérico">
              {["1","2","3","4","5","6","7","8","9","clear","0",",","back"].map((key) => (
                <button key={key} type="button" className={key === "clear" || key === "back" ? "is-utility" : ""} onClick={() => appendKey(key)} disabled={submitting}>
                  {key === "clear" ? "C" : key === "back" ? "⌫" : key}
                </button>
              ))}
            </div>
          )}
          <button className={appMode ? "cashier-terminal-primary" : ""} type="button" onClick={() => void issue()} disabled={submitting || !amount.trim()}>
            {submitting ? "AGUARDE…" : appMode ? "OK · IMPRIMIR CUPOM" : "Emitir cupom"}
          </button>
          {onScan && <button type="button" className="cashier-terminal-scan" onClick={onScan}>{appMode ? "LER QR CODE" : "Ler QR Code"}</button>}
          {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
          {message && <p role="status" className="note-inline">{message}</p>}
          {!appMode && <p className="note-inline">Se a conexão falhar, tente novamente com a mesma compra. A chave de segurança impede a emissão duplicada.</p>}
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
            {!appMode && <p>Leia o QR Code para consultar o resultado do cupom.</p>}
          </div>
          {!appMode && <p>Grupo da loja: <strong>{batch ? `#${batch.sequenceNumber}` : "Registrado"}</strong></p>}
          {!appMode && <p><strong>{coupon.status === "WINNER" ? "Cupom premiado!" : batch?.status === "DRAWN" ? "Cupom não premiado." : "Aguardando completar o grupo da loja."}</strong></p>}
          {coupon.status === "WINNER" && coupon.redemptionDeadline && !appMode && <p>Prazo de resgate: <strong>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(coupon.redemptionDeadline))}</strong></p>}
          {printMessage && <p role="status" className="note-inline">{printMessage}</p>}
          <div className="round-actions cashier-coupon-actions">
            <button type="button" onClick={() => printCoupon(coupon)} disabled={printing}>{printing ? "IMPRIMINDO…" : "IMPRIMIR CUPOM"}</button>
            <button type="button" onClick={newSale}>{appMode ? "NOVA COMPRA" : "Nova compra"}</button>
          </div>
        </>
      )}
    </section>
  );
}
