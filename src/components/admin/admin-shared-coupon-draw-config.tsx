"use client";

import { useState } from "react";

type ProductKey = "PRODUCT_A" | "PRODUCT_B";
type Config = { id: string; productKey: ProductKey; priceCents: number; active: boolean; batchSize: number; winnersPerBatch: number; version: number; updatedAt: string };
type Draft = { price: string; batchSize: string; winners: string; active: boolean };

const money = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export function AdminSharedCouponDrawConfig({ initialConfigs }: { initialConfigs: Config[] }) {
  const [configs, setConfigs] = useState(initialConfigs);
  const [drafts, setDrafts] = useState<Record<ProductKey, { price: string; batchSize: string; winners: string; active: boolean }>>(() => {
    const defaults = (key: ProductKey) => configs.find((item) => item.productKey === key);
    return {
      PRODUCT_A: { price: money(defaults("PRODUCT_A")?.priceCents ?? 500), batchSize: String(defaults("PRODUCT_A")?.batchSize ?? 250), winners: String(defaults("PRODUCT_A")?.winnersPerBatch ?? 1), active: defaults("PRODUCT_A")?.active ?? true },
      PRODUCT_B: { price: money(defaults("PRODUCT_B")?.priceCents ?? 1000), batchSize: String(defaults("PRODUCT_B")?.batchSize ?? 250), winners: String(defaults("PRODUCT_B")?.winnersPerBatch ?? 1), active: defaults("PRODUCT_B")?.active ?? true },
    };
  });
  const [saving, setSaving] = useState<ProductKey | null>(null);
  const [error, setError] = useState<Record<ProductKey, string>>({ PRODUCT_A: "", PRODUCT_B: "" });
  const [notice, setNotice] = useState<Record<ProductKey, string>>({ PRODUCT_A: "", PRODUCT_B: "" });

  function update(key: ProductKey, field: "price" | "batchSize" | "winners" | "active", value: string | boolean) {
    setDrafts((current) => ({ ...current, [key]: { ...current[key], [field]: value } as Draft }));
  }

  async function submit(key: ProductKey) {
    setError((current) => ({ ...current, [key]: "" }));
    setNotice((current) => ({ ...current, [key]: "" }));
    const draft = drafts[key];
    const priceCents = Math.round(Number(draft.price.replace(",", ".")) * 100);
    const batchSize = Number(draft.batchSize);
    const winnersPerBatch = Number(draft.winners);
    if (!Number.isSafeInteger(priceCents) || priceCents < 100 || !Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100000 || !Number.isSafeInteger(winnersPerBatch) || winnersPerBatch < 1 || winnersPerBatch > batchSize) {
      setError((current) => ({ ...current, [key]: "Confira o preço, o tamanho do grupo e a quantidade de ganhadores." }));
      return;
    }
    setSaving(key);
    try {
      const response = await fetch("/api/admin/coupon-draw-config", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ productKey: key, priceCents, active: draft.active, batchSize, winnersPerBatch }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar a modalidade.");
      setConfigs((current) => [...current.filter((item) => item.productKey !== key), body.config]);
      setNotice((current) => ({ ...current, [key]: "Configuração salva. As novas regras valem a partir do próximo grupo." }));
    } catch (reason) {
      setError((current) => ({ ...current, [key]: reason instanceof Error ? reason.message : "Falha ao salvar." }));
    } finally { setSaving(null); }
  }

  return <section className="feature-card" aria-labelledby="admin-shared-draw-heading">
    <span className="feature-label">Sorteio geral</span>
    <h2 id="admin-shared-draw-heading">Duas modalidades de cupons</h2>
    <p>Configure somente os dois grupos disponíveis. Cada modalidade tem fila independente. Desativar uma modalidade impede novas emissões. Se houver grupo em andamento, ele fica pausado, sem perder cupons nem ser sorteado parcialmente; ao reativar, a fila retoma esse mesmo grupo.</p>
    {(["PRODUCT_A", "PRODUCT_B"] as const).map((key) => {
      const draft = drafts[key];
      const config = configs.find((item) => item.productKey === key);
      const label = key === "PRODUCT_A" ? "Grupo A" : "Grupo B";
      return <div className="admin-round-create" key={key}>
        <h3>{label}</h3>
        <p>{config ? `Regra atual: ${config.batchSize} cupons · ${config.winnersPerBatch} ganhador(es) · versão ${config.version}` : "A configuração será criada ao salvar."}</p>
        <label>Preço do cupom (R$)
          <input value={draft.price} onChange={(event) => update(key, "price", event.target.value)} inputMode="decimal" />
        </label>
        <label>Cupons por grupo
          <input type="number" min="1" max="100000" value={draft.batchSize} onChange={(event) => update(key, "batchSize", event.target.value)} />
        </label>
        <label>Ganhadores por grupo
          <input type="number" min="1" max={draft.batchSize} value={draft.winners} onChange={(event) => update(key, "winners", event.target.value)} />
        </label>
        <label><input type="checkbox" checked={draft.active} onChange={(event) => update(key, "active", event.target.checked)} /> Modalidade ativa na maquininha</label>
        <div className="round-actions"><button type="button" onClick={() => void submit(key)} disabled={saving !== null}>{saving === key ? "Salvando…" : "Salvar " + label}</button></div>
        {error[key] && <p role="alert" className="note-inline form-feedback-error">{error[key]}</p>}
        {notice[key] && <p role="status" className="note-inline form-feedback-success">{notice[key]}</p>}
      </div>;
    })}
  </section>;
}
