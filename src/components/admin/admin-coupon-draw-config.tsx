"use client";

import { useEffect, useState } from "react";

type Config = { batchSize: number; winnersPerBatch: number; version: number; updatedAt: string };
type ActiveBatch = { sequenceNumber: number; batchSize: number; winnersPerBatch: number; ruleVersion: number; issuedCoupons: number };

export function AdminCouponDrawConfig() {
  const [config, setConfig] = useState<Config | null>(null);
  const [activeBatch, setActiveBatch] = useState<ActiveBatch | null>(null);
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
          setActiveBatch(body.activeBatch);
        }
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Falha ao carregar a regra."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <section className="feature-card" aria-labelledby="admin-coupon-draw-heading">
    <span className="feature-label">Promoção de cupons</span>
    <h2 id="admin-coupon-draw-heading">Regras dos lotes e ganhadores</h2>
    <p>O sorteio usa uma fila global compartilhada por todas as lojas. Cada lote mantém uma cópia imutável do tamanho e da quantidade de ganhadores que recebeu ao ser iniciado.</p>
    {loading ? <p>Carregando configuração…</p> : error ? <p role="alert" className="note-inline form-feedback-error">{error}</p> : config && activeBatch ? (
      <>
        <div className="round-options">
          <article className="round-option"><strong>{config.batchSize}</strong><br />Cupons por lote configurados</article>
          <article className="round-option"><strong>{config.winnersPerBatch}</strong><br />Ganhadores por lote configurados</article>
          <article className="round-option"><strong>#{activeBatch.sequenceNumber}</strong><br />Lote atual</article>
          <article className="round-option"><strong>{activeBatch.issuedCoupons}/{activeBatch.batchSize}</strong><br />Progresso do lote atual</article>
        </div>
        <p className="note-inline">Configuração versão {config.version}, atualizada em {new Date(config.updatedAt).toLocaleString("pt-BR")}. O lote atual usa a versão {activeBatch.ruleVersion} e selecionará {activeBatch.winnersPerBatch} ganhador(es) ao completar {activeBatch.batchSize} cupons.</p>
      </>
    ) : null}
    <p className="note-inline">A alteração de uma regra em produção exige simulação econômica externa, análise documentada e aprovação identificada por versão. Como o cadastro dessas aprovações ainda não foi implementado, a regra atual fica somente para consulta e nenhuma combinação nova pode ser ativada por esta tela.</p>
  </section>;
}
