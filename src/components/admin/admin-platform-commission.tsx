"use client";

import { useEffect, useState } from "react";

const labels = [
  "R$ 1,00 a R$ 20,00 — 10%",
  "Acima de R$ 20,00 até R$ 50,00 — 9%",
  "Acima de R$ 50,00 até R$ 100,00 — 8%",
  "Acima de R$ 100,00 até R$ 200,00 — 7%",
  "Acima de R$ 200,00 até R$ 400,00 — 6%",
  "Acima de R$ 400,00 até R$ 600,00 — 5%",
  "Acima de R$ 600,00 até R$ 800,00 — 4%",
  "Acima de R$ 800,00 até R$ 1.000,00 — 3%",
  "Acima de R$ 1.000,00 (sem limite máximo) — 2%",
];

export function AdminPlatformCommission() {
  const [rates, setRates] = useState<string[]>(Array(9).fill(""));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/platform-commission", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Não foi possível carregar os percentuais.");
        if (!active) return;
        setRates(body.bands.map((band: { percent: number | null }, index: number) => band.percent === null ? String(10 - index) : String(band.percent)));
        setConfigured(Boolean(body.configured));
      })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Falha ao carregar a tabela."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function save() {
    setError("");
    setNotice("");
    const percentages = rates.map((value) => Number(value.trim().replace(",", ".")));
    if (percentages.some((value, index) => !rates[index]?.trim() || !Number.isFinite(value) || value < 0.01 || value > 100
      || Math.abs(value * 100 - Math.round(value * 100)) > 0.000001)) {
      setError("Preencha todas as faixas com percentuais entre 0,01% e 100%, com até duas casas decimais.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/platform-commission", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ratesBasisPoints: percentages.map((value) => Math.round(value * 100)) }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar a tabela.");
      setConfigured(true);
      setNotice("Tabela global salva. Os próximos cupons usarão os novos percentuais; os cupons já emitidos mantêm seus valores.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar a tabela.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="feature-card" aria-labelledby="admin-platform-commission-heading">
      <span className="feature-label">Regra financeira geral</span>
      <h2 id="admin-platform-commission-heading">Percentual do aplicativo por valor da compra</h2>
      <p>Esta tabela é única e vale para todas as lojas. A maquininha informa o valor da compra e o sistema aplica automaticamente o percentual da faixa correspondente.</p>
      <div className="admin-round-list">
        {labels.map((label, index) => (
          <label className="round-option" key={label}>
            <strong>{label}</strong>
            <span>Percentual destinado ao aplicativo (%)</span>
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              max="100"
              step="0.01"
              placeholder="Definir percentual"
              value={rates[index] ?? ""}
              disabled={loading || saving}
              onChange={(event) => setRates((current) => current.map((value, position) => position === index ? event.target.value : value))}
            />
          </label>
        ))}
      </div>
      <p className="note-inline">As faixas e os percentuais progressivos são fixos: começam em 10% e diminuem um ponto percentual por faixa até 2%. Compras acima de R$ 1.000,00 permanecem na última faixa, sem limite máximo.</p>
      {!configured && <p className="note-inline">A tabela ainda não foi configurada. A emissão de novos cupons ficará bloqueada até que todos os percentuais sejam preenchidos e salvos.</p>}
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
      <div className="round-actions">
        <button type="button" onClick={() => void save()} disabled={loading || saving}>{saving ? "Salvando…" : "Salvar percentuais gerais"}</button>
      </div>
    </section>
  );
}
