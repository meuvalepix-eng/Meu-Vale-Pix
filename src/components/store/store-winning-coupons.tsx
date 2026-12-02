"use client";

import { useCallback, useEffect, useState } from "react";

type WinningCoupon = {
  id: string;
  code: string;
  drawnAt: string | null;
  batchNumber: number;
};

export function StoreWinningCoupons() {
  const [coupons, setCoupons] = useState<WinningCoupon[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/store/winning-coupons", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar os bilhetes premiados.");
      setCoupons(body.coupons as WinningCoupon[]);
      setCount(body.count as number);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar os bilhetes premiados.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    const interval = window.setInterval(() => { void load(); }, 30_000);
    return () => window.clearInterval(interval);
  }, [load]);

  return (
    <section className="feature-card store-winning-coupons" aria-labelledby="store-winning-coupons-heading">
      <span className="feature-label">Acompanhamento da loja</span>
      <h2 id="store-winning-coupons-heading">Bilhetes premiados</h2>
      <div className="store-summary-grid">
        <article className="store-summary-tile">
          <span>Bilhetes premiados aguardando pagamento</span>
          <strong aria-live="polite">{loading ? "…" : count.toLocaleString("pt-BR")}</strong>
        </article>
      </div>
      <p className="store-compact-note">
        Aqui aparecem somente os bilhetes premiados desta loja. Quando o pagamento for confirmado, o bilhete sai desta lista.
      </p>
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {loading ? <p>Carregando bilhetes premiados…</p> : coupons.length === 0 ? (
        <p>Nenhum bilhete premiado aguardando pagamento no momento.</p>
      ) : (
        <div className="admin-round-list">
          {coupons.map((coupon) => (
            <article className="round-option" key={coupon.id}>
              <strong>Bilhete premiado · {coupon.code}</strong>
              <p>Grupo #{coupon.batchNumber}</p>
              {coupon.drawnAt && <p>Sorteado em: {new Date(coupon.drawnAt).toLocaleString("pt-BR")}</p>}
            </article>
          ))}
        </div>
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
