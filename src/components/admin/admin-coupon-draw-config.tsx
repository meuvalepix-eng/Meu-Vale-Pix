"use client";

import { useEffect, useState } from "react";

type Config = { batchSize: number; winnersPerBatch: number; version: number; updatedAt: string };
type StoreBatch = {
  storeId: string;
  storeName: string;
  sequenceNumber: number;
  batchSize: number;
  winnersPerBatch: number;
  ruleVersion: number;
  issuedCoupons: number;
};

export function AdminCouponDrawConfig() {
  const [config, setConfig] = useState<Config | null>(null);
  const [storeBatches, setStoreBatches] = useState<StoreBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/coupon-draw-config", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Não foi possível carregar a regra.");
        if (active) {
          setConfig(body.config);
          setStoreBatches(Array.isArray(body.storeBatches) ? body.storeBatches : []);
        }
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Falha ao carregar a regra."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <section className="feature-card" aria-labelledby="admin-coupon-draw-heading">
    <span className="feature-label">Promoção de cupons</span>
    <h2 id="admin-coupon-draw-heading">Regras dos grupos por loja</h2>
    <p>Cada loja tem sua própria fila de compras e seus próprios sorteios. Todas as maquininhas de uma mesma loja alimentam o mesmo grupo; lojas diferentes nunca compartilham um grupo.</p>
    {loading ? <p>Carregando configuração…</p> : error ? <p role="alert" className="note-inline form-feedback-error">{error}</p> : config ? (
      <>
        <div className="round-options">
          <article className="round-option"><strong>{config.batchSize}</strong><br />Compras por grupo padrão</article>
          <article className="round-option"><strong>{config.winnersPerBatch}</strong><br />Ganhadores por grupo</article>
          <article className="round-option"><strong>{storeBatches.length}</strong><br />Lojas com grupo iniciado</article>
          <article className="round-option"><strong>{config.version}</strong><br />Versão da regra padrão</article>
        </div>
        <h3>Grupos em andamento por loja</h3>
        {storeBatches.length ? (
          <div className="admin-store-draw-list">
            {storeBatches.map((batch) => (
              <article className="round-option" key={batch.storeId}>
                <strong>{batch.storeName}</strong><br />
                Grupo #{batch.sequenceNumber} · {batch.issuedCoupons}/{batch.batchSize} compras<br />
                {batch.winnersPerBatch} ganhador(es) · regra v{batch.ruleVersion}
              </article>
            ))}
          </div>
        ) : <p className="note-inline">Nenhuma loja iniciou seu primeiro grupo de sorteio.</p>}
        <p className="note-inline">Configuração padrão versão {config.version}, atualizada em {new Date(config.updatedAt).toLocaleString("pt-BR")}. Cada grupo mantém uma cópia imutável da regra recebida quando foi iniciado.</p>
      </>
    ) : null}
    <p className="note-inline">A alteração de regras em produção exige simulação econômica externa, análise documentada e aprovação identificada por versão. Como o cadastro dessas aprovações ainda não foi implementado, os parâmetros permanecem somente para consulta e nenhuma combinação nova pode ser ativada por esta tela.</p>
  </section>;
}
