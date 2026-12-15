"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";

type ProductOption = { productKey: "PRODUCT_A" | "PRODUCT_B"; priceCents: number; batchSize: number; winnersPerBatch: number };

type IssuedCoupon = {
  code: string;
  storeName: string;
  purchaseAmountCents: number;
};

type IssueResponse = {
  coupon?: IssuedCoupon;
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
  return Number.isSafeInteger(cents) && cents >= 100 && cents <= 2_147_483_647 ? cents : null;
}

export function CashierCouponForm({ appMode = false, onScan }: { appMode?: boolean; onScan?: () => void }) {
  const [amount, setAmount] = useState("0,00");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [productKey, setProductKey] = useState<"PRODUCT_A" | "PRODUCT_B" | "">("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());
  const [coupon, setCoupon] = useState<IssuedCoupon | null>(null);
  const [error, setError] = useState("");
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
    const selected = products.find((item) => item.productKey === productKey);
    setAmount(selected ? (selected.priceCents / 100).toFixed(2).replace(".", ",") : "0,00");
    setError("");
    setPrintMessage("");
    setIdempotencyKey(makeIdempotencyKey());
  }, [products, productKey]);

  useEffect(() => {
    let mounted = true;
    fetch("/api/cashier/coupons", { cache: "no-store" }).then((response) => response.json()).then((body) => {
      if (!mounted || !Array.isArray(body.products)) return;
      const active = body.products as ProductOption[];
      setProducts(active);
      if (active.length) {
        setProductKey(active[0]!.productKey);
        setAmount((active[0]!.priceCents / 100).toFixed(2).replace(".", ","));
      }
    }).catch(() => { if (mounted) setError("Não foi possível carregar as modalidades disponíveis."); });
    return () => { mounted = false; };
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
          storeName: ticket.storeName,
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


  async function issue() {
    const purchaseAmountCents = toCents(amount);
    if (!purchaseAmountCents || !productKey) {
      setError(appMode ? "Valor mínimo: R$ 1,00." : "Informe uma compra de pelo menos R$ 1,00, com até duas casas decimais.");
      return;
    }
    setSubmitting(true);
    setError("");
    setPrintMessage("");
    try {
      const response = await fetch("/api/cashier/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey, purchaseAmountCents, productKey }),
      });
      const body = await response.json() as IssueResponse;
      if (!response.ok || !body.coupon) throw new Error(body.error ?? "Não foi possível emitir o cupom.");
      setCoupon(body.coupon);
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
    <section className={`feature-card cashier-coupon-form${appMode ? " cashier-terminal-sale" : ""}${coupon && appMode ? " has-issued-coupon" : ""}`} aria-labelledby="cashier-coupon-heading">
        {!coupon && <h1 id="cashier-coupon-heading">Nova compra</h1>}
      {!coupon ? (
        <>
          <p>Selecione a modalidade do cupom:</p>
          <div className="cashier-terminal-keypad" aria-label="Modalidades de cupom">
            {products.map((product) => (
              <button key={product.productKey} type="button" className={productKey === product.productKey ? "is-selected" : ""} onClick={() => { setProductKey(product.productKey); setAmount((product.priceCents / 100).toFixed(2).replace(".", ",")); setIdempotencyKey(makeIdempotencyKey()); }} disabled={submitting}>
                {product.productKey === "PRODUCT_A" ? "GRUPO A" : "GRUPO B"}<br />{money(product.priceCents)}
              </button>
            ))}
          </div>
          {products.length === 0 && <p className="note-inline">Nenhuma modalidade está ativa no momento. Solicite ao Administrador Geral a ativação de um grupo.</p>}
          <button className="cashier-terminal-primary" type="button" onClick={() => void issue()} disabled={submitting || !productKey || products.length === 0}>{submitting ? "AGUARDE…" : "EMITIR CUPOM"}</button>
          {onScan && <div className="cashier-terminal-scan-area"><button type="button" className="cashier-terminal-scan" onClick={onScan}>LER QR CODE</button></div>}
          {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
        </>
      ) : (
        <>
          <div className="cashier-coupon-ticket">
            <p className="cashier-coupon-ticket-brand"><strong>MEU VALE PIX</strong></p>
            <p className="cashier-coupon-ticket-store">Loja: <strong>{coupon.storeName}</strong></p>
            {!appMode && <p>Valor da compra: <strong>{money(coupon.purchaseAmountCents)}</strong></p>}
            {qrDataUrl && <img src={qrDataUrl} alt={`QR Code do cupom ${coupon.code}`} width="240" height="240" /> }
            <p className="cashier-coupon-ticket-code"><strong>{coupon.code}</strong></p>
            <p className="cashier-coupon-ticket-message">Você está concorrendo a um prêmio em mercadorias ou Pix. Em breve ocorrerá o sorteio. Acompanhe pelo QR Code.</p>
          </div>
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
