"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import jsQR from "jsqr";

type CouponLookup = {
  coupon: {
    code: string;
    purchaseAmountCents: number;
    prizeAmountCents: number | null;
    status: string;
    issuedAt: string;
    drawnAt: string | null;
    redemptionDeadline: string | null;
    redeemedAt: string | null;
    batchNumber: number;
    batchStatus: string;
  };
  redemption: {
    available: boolean;
    storePix: { available: boolean; destinationMasked: string | null; pixKeyType: string | null };
    customerPix: { available: boolean };
    payout: null | {
      kind: string;
      method: string | null;
      status: string;
      amountCents: number;
      destinationMasked: string | null;
      providerStatus: string | null;
      providerFailureReason: string | null;
      requestedAt: string | null;
      paidAt: string | null;
      receipt: null | {
        receiptCode: string;
        version: number;
        createdAt: string;
        snapshot: {
          receiptCode?: string;
          status?: string;
          storeName?: string;
          couponCode?: string;
          batchNumber?: number;
          amountCents?: number;
          operationKind?: string;
          method?: string;
          description?: string;
          destinationMasked?: string | null;
          providerTransferId?: string;
          confirmedAt?: string;
          digitalOnly?: boolean;
        };
      };
    };
  };
};

const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

function maskCustomerPixKey(value: string, type: string) {
  const key = value.trim();
  if (!key) return "Aguardando chave Pix";
  if (type === "EMAIL") {
    const [local, domain] = key.split("@");
    if (!local || !domain) return "Formato de e-mail inválido";
    return (local.length <= 2 ? local[0] ?? "*" : local.slice(0, 2)) + "***@" + domain;
  }
  const compact = key.replace(/[^a-zA-Z0-9]/g, "");
  return "••••••" + compact.slice(-4);
}

function couponCodeFromQr(value: string): string | null {
  const direct = value.trim().match(/^[A-Za-z0-9_-]{24}$/)?.[0];
  if (direct) return direct;
  try {
    const url = new URL(value);
    if (url.origin !== window.location.origin) return null;
    return url.pathname.match(/^\/cupom\/([A-Za-z0-9_-]{24})\/?$/)?.[1] ?? null;
  } catch { return null; }
}

function couponCodeFromInput(value: string): string | null {
  const cleaned = value.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
  const compact = cleaned.replace(/\s+/g, "");
  const direct = compact.match(/^[A-Za-z0-9_-]{24}$/)?.[0];
  if (direct) return direct;
  try {
    const url = new URL(cleaned);
    return url.pathname.match(/^\/cupom\/([A-Za-z0-9_-]{24})\/?$/)?.[1] ?? null;
  } catch {
    return null;
  }
}
export function CashierCouponLookup({ onHome }: { onHome?: () => void } = {}) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<CouponLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedMethod, setSelectedMethod] = useState<"GOODS" | "PIX" | null>(null);
  const [customerPixKey, setCustomerPixKey] = useState("");
  const [customerPixKeyType, setCustomerPixKeyType] = useState<"CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP">("CPF");
  const [submittingPayout, setSubmittingPayout] = useState(false);
  const [printingReceipt, setPrintingReceipt] = useState(false);
  const [printNotice, setPrintNotice] = useState("");
  const [printRequestId, setPrintRequestId] = useState<string | null>(null);
  const [pendingAutoPrintCoupon, setPendingAutoPrintCoupon] = useState<string | null>(null);
  const isApk = useSyncExternalStore(
    () => () => undefined,
    () => document.documentElement.classList.contains("is-apk"),
    () => false,
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const printContextRef = useRef<{ requestId: string; couponCode: string; receiptCode: string; copyLabel: "VIA DO CLIENTE" | "VIA DA LOJA" } | null>(null);

  function stopScanner() {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  }

  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);


  useEffect(() => {
    async function onPrintResult(event: Event) {
      const detail = (event as CustomEvent<{ requestId: string; success: boolean; error?: string }>).detail;
      if (!detail || detail.requestId !== printRequestId) return;
      setPrintingReceipt(false);
      setPrintRequestId(null);
      const printContext = printContextRef.current;
      printContextRef.current = null;
      if (printContext) {
        try {
          const response = await fetch("/api/cashier/coupons/" + encodeURIComponent(printContext.couponCode) + "/payout/receipt-print-event", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              receiptCode: printContext.receiptCode,
              outcome: detail.success ? "SENT" : "FAILED",
              detail: detail.success
                ? printContext.copyLabel
                : printContext.copyLabel + ": " + (detail.error ?? "Falha na impressão."),
            }),
          });
          if (!response.ok) throw new Error("Não foi possível registrar o evento de impressão.");
        } catch {
          setPrintNotice(detail.success
            ? printContext.copyLabel + " impressa, mas não foi possível registrar o evento no servidor."
            : "A impressão falhou e o registro da falha não foi confirmado pelo servidor. Confira a impressora antes de tentar novamente.");
          return;
        }
      }
      setPrintNotice(detail.success
        ? printContext?.copyLabel + " enviada à impressora e evento registrado."
        : (detail.error ?? "Falha na impressão. Confira a impressora e tente reimprimir."));
    }
    window.addEventListener("mvp:receipt-print-result", onPrintResult);
    return () => window.removeEventListener("mvp:receipt-print-result", onPrintResult);
  }, [printRequestId]);

  async function lookup(rawCode: string) {
    const normalized = couponCodeFromInput(rawCode);
    if (!normalized) {
      setError("Informe ou leia o QR Code completo de um cupom.");
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    setResult(null);
    setPendingAutoPrintCoupon(null);
    setSelectedMethod(null);
    setCustomerPixKey("");
    setCode(normalized);
    try {
      const response = await fetch("/api/cashier/coupons/" + encodeURIComponent(normalized), { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar o cupom.");
      setResult(body as CouponLookup);
      if ((body as CouponLookup).coupon.status === "WINNER") setNotice("Cupom premiado localizado.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar o cupom.");
    } finally { setLoading(false); }
  }

  const printConfirmedReceipt = useCallback((copyLabel: "VIA DO CLIENTE" | "VIA DA LOJA") => {
    const receipt = result?.redemption.payout?.receipt;
    if (!receipt || result?.redemption.payout?.status !== "PAID") return;
    const bridge = (window as Window & {
      AndroidPrinter?: { imprimirReciboJson: (json: string, requestId: string, copyLabel: string) => void };
    }).AndroidPrinter;
    if (!bridge) {
      setPrintNotice("A impressão física está disponível somente no APK Meu Vale Pix com impressora térmica configurada.");
      return;
    }
    const requestId = crypto.randomUUID();
    setPrintingReceipt(true);
    setPrintNotice("");
    printContextRef.current = { requestId, couponCode: result!.coupon.code, receiptCode: receipt.receiptCode, copyLabel };
    setPrintRequestId(requestId);
    try {
      bridge.imprimirReciboJson(JSON.stringify({
        ...receipt.snapshot,
        receiptCode: receipt.receiptCode,
        status: receipt.snapshot.status ?? "PAID",
        version: receipt.version,
      }), requestId, copyLabel);
    } catch {
      setPrintingReceipt(false);
      setPrintRequestId(null);
      printContextRef.current = null;
      setPrintNotice("Não foi possível iniciar a impressão. Confira a impressora e tente novamente.");
    }
  }, [result]);

  async function refreshCoupon() {
    if (!code) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const refreshResponse = await fetch(
        "/api/cashier/coupons/" + encodeURIComponent(code) + "/payout/refresh",
        { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
      );
      const refreshBody = await refreshResponse.json() as { error?: string; message?: string; requiresAdminReview?: boolean };
      if (!refreshResponse.ok) throw new Error(refreshBody.error ?? "Não foi possível consultar o Asaas.");

      const response = await fetch("/api/cashier/coupons/" + encodeURIComponent(code), { cache: "no-store" });
      const body = await response.json() as CouponLookup & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Não foi possível atualizar o pagamento.");
      setResult(body);
      setNotice(refreshBody.message ?? "Situação do pagamento consultada no Asaas.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao atualizar o pagamento.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!pendingAutoPrintCoupon) return;
    let active = true;
    let checking = false;
    const refreshStatus = async () => {
      if (checking) return;
      checking = true;
      try {
        // Reconcile against Asaas automatically; a local DB read alone cannot
        // discover a transfer whose webhook was delayed or not delivered.
        await fetch(
          "/api/cashier/coupons/" + encodeURIComponent(pendingAutoPrintCoupon) + "/payout/refresh",
          { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
        ).catch(() => null);
        const response = await fetch("/api/cashier/coupons/" + encodeURIComponent(pendingAutoPrintCoupon), { cache: "no-store" });
        if (!response.ok) return;
        const body = await response.json() as CouponLookup;
        if (!active || body.coupon.code !== pendingAutoPrintCoupon) return;
        setResult(body);
        if (body.redemption.payout?.status === "FAILED" ||
            (body.redemption.payout?.status === "PAID" && body.redemption.payout.receipt)) {
          setPendingAutoPrintCoupon(null);
        }
      } catch {
        // Keep polling; transient network failures must not change payment state.
      } finally {
        checking = false;
      }
    };
    void refreshStatus();
    const interval = window.setInterval(() => void refreshStatus(), 15_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [pendingAutoPrintCoupon]);

  async function confirmRedemption() {
    if (!result || !selectedMethod) return;
    if (selectedMethod === "PIX" && !customerPixKey.trim()) {
      setError("Informe a chave Pix do consumidor.");
      return;
    }
    setSubmittingPayout(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/cashier/coupons/" + encodeURIComponent(result.coupon.code) + "/payout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(selectedMethod === "GOODS"
          ? { method: "GOODS" }
          : { method: "PIX", customerPix: { pixKey: customerPixKey, pixKeyType: customerPixKeyType } }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível iniciar o resgate.");
      setResult((current) => current ? {
        ...current,
        redemption: {
          ...current.redemption,
          available: false,
          payout: {
            kind: "CUSTOMER_REDEMPTION",
            method: selectedMethod,
            status: body.payout.status,
            amountCents: body.payout.amountCents,
            destinationMasked: body.payout.destinationMasked,
            providerStatus: body.payout.providerStatus,
            providerFailureReason: body.payout.providerFailureReason ?? null,
            requestedAt: body.payout.requestedAt,
            paidAt: null,
            receipt: null,
          },
        },
      } : current);
      setCustomerPixKey("");
      setSelectedMethod(null);
      setPendingAutoPrintCoupon(result.coupon.code);
      setNotice(body.message ?? "Solicitação registrada. Aguarde a confirmação do provedor Pix.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Falha ao solicitar o resgate.";
      // Best-effort API reconciliation after a failed create request. This repairs
      // a durable REJECTED attempt immediately, without waiting for an Asaas webhook.
      // The refresh endpoint never creates a transfer; it only reconciles provider state.
      try {
        await fetch(
          "/api/cashier/coupons/" + encodeURIComponent(result.coupon.code) + "/payout/refresh",
          { method: "POST" },
        ).catch(() => null);
        const refresh = await fetch("/api/cashier/coupons/" + encodeURIComponent(result.coupon.code), { cache: "no-store" });
        if (refresh.ok) {
          const latest = await refresh.json() as CouponLookup;
          setResult(latest);
          if (latest.redemption.payout?.status === "FAILED") {
            setNotice(latest.redemption.payout.providerFailureReason
              ? "Solicitação recusada pelo Asaas: " + latest.redemption.payout.providerFailureReason
              : "A transferência anterior falhou. Confira o saldo e tente novamente.");
            setError("");
          } else {
            setError(message);
          }
        } else {
          setError(message);
        }
      } catch {
        setError(message);
      }
    } finally {
      setSubmittingPayout(false);
    }
  }

  async function startScanner() {
    setError("");
    setNotice("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador não permite acessar a câmera. Use um navegador atualizado com HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      setScanning(true);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) throw new Error("Leitor de QR Code indisponível.");
      video.srcObject = stream;
      await video.play();
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Não foi possível iniciar a leitura da câmera.");
      let lastScanAt = 0;
      const scan = (now: number) => {
        if (!streamRef.current || !videoRef.current) return;
        if (now - lastScanAt >= 180 && video.videoWidth > 0 && video.videoHeight > 0) {
          lastScanAt = now;
          const width = Math.min(video.videoWidth, 960);
          const height = Math.round(video.videoHeight * width / video.videoWidth);
          canvas.width = width;
          canvas.height = height;
          context.drawImage(video, 0, 0, width, height);
          const image = context.getImageData(0, 0, width, height);
          const scanned = jsQR(image.data, width, height, { inversionAttempts: "dontInvert" });
          if (scanned) {
            const scannedCode = couponCodeFromQr(scanned.data);
            stopScanner();
            if (scannedCode) void lookup(scannedCode);
            else setError("QR Code inválido. Aponte para o QR Code de um cupom Meu Vale Pix.");
            return;
          }
        }
        frameRef.current = requestAnimationFrame(scan);
      };
      frameRef.current = requestAnimationFrame(scan);
    } catch (reason) {
      stopScanner();
      const name = reason instanceof DOMException ? reason.name : "";
      setError(name === "NotAllowedError"
        ? "Permita o acesso à câmera nas configurações do navegador."
        : name === "NotFoundError"
          ? "Nenhuma câmera foi encontrada neste aparelho."
          : "Não foi possível acessar a câmera. Verifique a permissão e tente novamente.");
    }
  }

  // A tela de confirmação permanece visível até o operador concluir ou voltar manualmente.

  function getCouponStatusLabel(coupon: CouponLookup["coupon"]) {
    if (coupon.status === "ACTIVE" && coupon.batchStatus === "DRAWN") {
      return "Cupom não premiado";
    }
    if (coupon.status === "ACTIVE" && coupon.batchStatus === "OPEN") {
      return "Aguardando sorteio";
    }
    const labels: Record<string, string> = {
      ACTIVE: "Aguardando sorteio",
      WINNER: "Premiado",
      REDEEMED: "Resgatado",
      EXPIRED: "Expirado",
      STORE_CLAIMABLE: "Disponível para a loja",
      STORE_REDEEMED: "Resgatado pela loja",
    };
    return labels[coupon.status] ?? coupon.status;
  }

  return (
    <>
      {onHome && (
        <div className="cashier-coupon-lookup-backbar">
          <button type="button" className="cashier-terminal-back" onClick={onHome} aria-label="Voltar para a tela anterior">
            <span aria-hidden="true">←</span> VOLTAR
          </button>
        </div>
      )}
      <section className={`feature-card cashier-coupon-lookup${isApk ? " cashier-terminal-lookup" : ""}`} aria-labelledby="cashier-coupon-lookup-heading">
      {!isApk && <span className="feature-label">Atendimento ao consumidor</span>}
      <h2 id="cashier-coupon-lookup-heading">{isApk ? "Ler cupom" : "Ler QR Code e consultar cupom"}</h2>
      {!isApk && (
        <p className="cashier-coupon-lookup-description">
          Você está concorrendo a um prêmio em mercadorias ou Pix. Em breve ocorrerá o sorteio. Acompanhe pelo QR Code.
        </p>
      )}
      <div className="cashier-qr-scanner">
        <div className="cashier-qr-camera" hidden={!scanning}>
          <video ref={videoRef} muted playsInline aria-label="Câmera para leitura do QR Code do cupom" />
          <p>Aponte a câmera para o QR Code do cupom.</p>
          <button type="button" className="cashier-qr-cancel" onClick={stopScanner}>Cancelar leitura</button>
        </div>
        {!scanning && <button type="button" className="cashier-qr-start" onClick={() => void startScanner()} disabled={loading}>
          {loading ? "Consultando cupom…" : "Ler QR Code"}
        </button>}
        <canvas ref={canvasRef} className="cashier-qr-canvas" aria-hidden="true" />
      </div>
      {!isApk && <form className="admin-round-create" onSubmit={(event) => { event.preventDefault(); void lookup(code); }}>
        <label htmlFor="cashier-coupon-code">Ou digite o código do cupom</label>
        <input id="cashier-coupon-code" value={code} onChange={(event) => setCode(event.target.value)} maxLength={512} autoComplete="off" inputMode="text" />
        <button type="submit" disabled={loading || !couponCodeFromInput(code)}>{loading ? "Consultando…" : "Consultar cupom"}</button>
      </form>}
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {notice && <p role="status" className="note-inline">{notice}</p>}
      {result && <>
        {result.coupon.status === "ACTIVE" && result.coupon.batchStatus === "DRAWN" ? (
          <article className="cashier-coupon-summary cashier-coupon-summary-simple">
            <strong>Cupom não premiado</strong>
            <p>Cupom: <strong>{result.coupon.code}</strong></p>
          </article>
        ) : <article className="cashier-coupon-summary">
          <strong>{getCouponStatusLabel(result.coupon) === "Premiado" ? "Cupom premiado" : getCouponStatusLabel(result.coupon)}</strong>
          <p>Cupom: <strong>{result.coupon.code}</strong></p>
          {result.coupon.status === "WINNER" && <p>Valor do prêmio: <strong>{result.coupon.prizeAmountCents === null ? "A calcular" : money(result.coupon.prizeAmountCents)}</strong></p>}
          {result.redemption.payout && <p>Resgate: <strong>{result.redemption.payout.method === "GOODS" ? "Transferência para a loja" : "Transferência para o cliente"}</strong> · <strong>{result.redemption.payout.status === "PAID" ? "Pago" : result.redemption.payout.status === "FAILED" ? "Falha confirmada" : "Em processamento"}</strong></p>}
          {result.redemption.payout?.status === "FAILED" && result.redemption.payout.providerFailureReason && <p role="alert" className="note-inline form-feedback-error">Motivo informado pelo Asaas: <strong>{result.redemption.payout.providerFailureReason}</strong></p>}

          {result.redemption.payout?.status === "FAILED" && result.redemption.payout.providerStatus !== "REJECTED" && result.redemption.payout.providerStatus !== "NOT_CREATED_CONFIRMED" && <button type="button" disabled={loading} onClick={() => void refreshCoupon()}>{loading ? "Consultando Asaas…" : "Conferir novamente no Asaas"}</button>}
          {result.redemption.payout?.status === "PAID" && result.redemption.payout.receipt && <>
            <div className="cashier-coupon-receipt" aria-label="Comprovante de pagamento confirmado">
              <strong>Comprovante {result.redemption.payout.receipt.receiptCode}</strong>
              <p>Loja: <strong>{result.redemption.payout.receipt.snapshot.storeName ?? "—"}</strong></p>
              <p>Valor confirmado: <strong>{money(result.redemption.payout.receipt.snapshot.amountCents ?? result.redemption.payout.amountCents)}</strong></p>
              <p>Destino Pix: <strong>{result.redemption.payout.receipt.snapshot.destinationMasked ?? result.redemption.payout.destinationMasked ?? "—"}</strong></p>
              <p>Transação: {result.redemption.payout.receipt.snapshot.providerTransferId ?? "—"}</p>
              <p>Pagamento confirmado em {new Date(result.redemption.payout.receipt.snapshot.confirmedAt ?? result.redemption.payout.paidAt ?? result.redemption.payout.receipt.createdAt).toLocaleString("pt-BR")}.</p>
              <p>{result.redemption.payout.receipt.snapshot.description ?? "Pagamento Pix confirmado."}</p>
              <p>O recibo contém duas vias identificadas: cliente e loja.</p>
            </div>
            {isApk && <div className="cashier-receipt-print-actions">
              <p>Imprima uma via por vez. Destaque o papel antes de imprimir a próxima.</p>
              <button type="button" disabled={printingReceipt} onClick={() => printConfirmedReceipt("VIA DO CLIENTE")}>
                {printingReceipt ? "AGUARDE A IMPRESSÃO…" : "IMPRIMIR VIA DO CLIENTE"}
              </button>
              <button type="button" disabled={printingReceipt} onClick={() => printConfirmedReceipt("VIA DA LOJA")}>
                {printingReceipt ? "AGUARDE A IMPRESSÃO…" : "IMPRIMIR VIA DA LOJA"}
              </button>
            </div>}
          </>}
          {result.redemption.payout?.status === "PAID" && !result.redemption.payout.receipt && <p className="note-inline">Pagamento confirmado.</p>}
          {result.redemption.payout?.status === "PAID" && onHome && <button type="button" className="cashier-terminal-primary" onClick={onHome}>CONCLUIR</button>}
          {printNotice && <p role="status" className="note-inline">{printNotice}</p>}
          {result.coupon.status === "WINNER" && result.redemption.available && <>
            <p>Prêmio válido para resgate presencial nesta loja. Escolha exatamente uma modalidade:</p>
            <div className="cashier-coupon-redemption-options">
              {(result.redemption.payout?.status !== "FAILED" || result.redemption.payout.method === "GOODS") && <button type="button" className="cashier-payout-choice cashier-payout-choice-store" disabled={submittingPayout} onClick={() => { setSelectedMethod("GOODS"); setCustomerPixKey(""); setError(""); }}>
                <span className="cashier-payout-choice-icon" aria-hidden="true">🏪</span>
                <span className="cashier-payout-choice-copy"><strong>{result.redemption.payout?.status === "FAILED" && result.redemption.payout.method === "GOODS" ? "TENTAR TRANSFERÊNCIA NOVAMENTE" : "TRANSFERIR PARA A LOJA"}</strong><small>{result.redemption.payout?.status === "FAILED" && result.redemption.payout.method === "GOODS" ? "Envia uma nova solicitação ao Asaas para a chave Pix validada da loja" : "A plataforma envia o valor para a chave Pix validada da loja"}</small></span>
                <span className="cashier-payout-choice-arrow" aria-hidden="true">›</span>
              </button>}
              {(result.redemption.payout?.status !== "FAILED" || result.redemption.payout.method === "PIX") && <button type="button" className="cashier-payout-choice cashier-payout-choice-customer" disabled={submittingPayout} onClick={() => { setSelectedMethod("PIX"); setError(""); }}>
                <span className="cashier-payout-choice-icon" aria-hidden="true">Ⓟ</span>
                <span className="cashier-payout-choice-copy"><strong>{result.redemption.payout?.status === "FAILED" && result.redemption.payout.method === "PIX" ? "TENTAR PIX NOVAMENTE" : "TRANSFERIR PARA O CLIENTE"}</strong><small>{result.redemption.payout?.status === "FAILED" && result.redemption.payout.method === "PIX" ? "Informe novamente a chave Pix para enviar uma nova solicitação ao Asaas" : "Informe a chave Pix de quem ganhou o prêmio"}</small></span>
                <span className="cashier-payout-choice-arrow" aria-hidden="true">›</span>
              </button>}
            </div>
            {selectedMethod && <div className="cashier-payout-modal-backdrop" role="presentation">
              <section className="cashier-payout-modal" role="dialog" aria-modal="true" aria-labelledby="cashier-payout-modal-title">
                <button type="button" className="cashier-payout-modal-close" aria-label="Fechar janela" disabled={submittingPayout} onClick={() => { setSelectedMethod(null); setCustomerPixKey(""); }}>×</button>
                {selectedMethod === "GOODS" ? <>
                  <span className="cashier-payout-modal-eyebrow">Resgate do prêmio</span>
                  <h3 id="cashier-payout-modal-title">{result.redemption.payout?.status === "FAILED" ? "Nova tentativa para a loja" : "Transferência para a loja"}</h3>
                  <p className="cashier-payout-modal-description">{result.redemption.payout?.status === "FAILED" ? "A tentativa anterior foi rejeitada ou confirmada como não criada. Ao confirmar, o sistema fará uma nova solicitação de transferência ao Asaas." : "A plataforma transfere o valor para a chave Pix validada da loja. Depois, o estabelecimento entrega o benefício ao cliente."}</p>
                  <div className="cashier-payout-amount"><span>Valor do prêmio</span><strong>{money(result.coupon.prizeAmountCents ?? result.coupon.purchaseAmountCents)}</strong></div>
                  <div className="cashier-payout-destination"><span>Destino da transferência</span><strong>{result.redemption.storePix.available ? result.redemption.storePix.destinationMasked : "Chave da loja sem validação"}</strong></div>
                  {!result.redemption.storePix.available
                    ? <p role="alert" className="cashier-payout-modal-error">Esta opção está indisponível até a titularidade da chave Pix da loja ser validada pelo administrador.</p>
                    : <button type="button" className="cashier-payout-confirm cashier-payout-confirm-store" disabled={submittingPayout} onClick={() => void confirmRedemption()}>{submittingPayout ? "ENVIANDO SOLICITAÇÃO…" : result.redemption.payout?.status === "FAILED" ? "SOLICITAR NOVA TRANSFERÊNCIA" : "CONFIRMAR TRANSFERÊNCIA PARA A LOJA"}</button>}
                </> : <form className="cashier-payout-modal-form" onSubmit={(event) => { event.preventDefault(); void confirmRedemption(); }}>
                  <span className="cashier-payout-modal-eyebrow">Resgate do prêmio</span>
                  <h3 id="cashier-payout-modal-title">{result.redemption.payout?.status === "FAILED" ? "Nova tentativa Pix para o cliente" : "Transferência Pix para o cliente"}</h3>
                  <div className="cashier-payout-amount"><span>Valor que será transferido</span><strong>{money(result.coupon.prizeAmountCents ?? result.coupon.purchaseAmountCents)}</strong></div>
                  <label>Tipo da chave Pix
                    <select value={customerPixKeyType} onChange={(event) => setCustomerPixKeyType(event.target.value as typeof customerPixKeyType)}>
                      <option value="CPF">CPF</option>
                      <option value="CNPJ">CNPJ</option>
                      <option value="PHONE">Telefone</option>
                      <option value="EMAIL">E-mail</option>
                      <option value="EVP">Chave aleatória</option>
                    </select>
                  </label>
                  <label>Chave Pix do cliente
                    <input value={customerPixKey} onChange={(event) => setCustomerPixKey(event.target.value)} maxLength={200} autoComplete="off" autoFocus required placeholder="Digite ou cole a chave Pix" />
                  </label>
                  <div className="cashier-payout-destination"><span>Conferência do destino</span><strong>{maskCustomerPixKey(customerPixKey, customerPixKeyType)}</strong></div>
                  <p className="cashier-payout-modal-description">Confira o valor e a chave antes de confirmar. A transferência só será considerada concluída após a confirmação do provedor Pix.</p>
                  <button type="submit" className="cashier-payout-confirm cashier-payout-confirm-customer" disabled={submittingPayout || !customerPixKey.trim()}>{submittingPayout ? "ENVIANDO SOLICITAÇÃO…" : result.redemption.payout?.status === "FAILED" ? "SOLICITAR NOVA TRANSFERÊNCIA PIX" : "CONFIRMAR TRANSFERÊNCIA PIX"}</button>
                </form>}
                <button type="button" className="cashier-payout-cancel" disabled={submittingPayout} onClick={() => { setSelectedMethod(null); setCustomerPixKey(""); }}>VOLTAR / CANCELAR</button>
              </section>
            </div>}
          </>}
        </article>}
        {result.redemption.payout?.status === "FAILED" ? (
          <p className="note-inline">A tentativa anterior falhou. Confira se há saldo disponível na conta Asaas e confirme o destino Pix. Selecione a modalidade de nova tentativa exibida acima para enviar outra solicitação. Atualizar a tela, por si só, nunca cria outro saque.</p>
        ) : result.coupon.status === "WINNER" ? (
          <p className="note-inline">A solicitação fica em processamento até o provedor confirmar a transferência. O cupom só será baixado após a confirmação e a conferência do destino Pix.</p>
        ) : null}
      </>}
      </section>
    </>
  );
}
