"use client";

import { useCallback, useEffect, useState } from "react";

type Store = {
  id: string;
  name: string;
  status: "ACTIVE" | "BLOCKED" | "PENDING";
  commissionRateBasisPoints: number;
  commissionPercent: number;
  minimumPurchaseAmountCents: number;
  couponBatchSize: number;
  couponWinnersPerBatch: number;
  couponDrawRuleVersion: number;
  couponLimit: number;
  storePixKey: { keyMasked: string; keyType: string; validated: boolean } | null;
  createdAt: string;
  adminUser: { id: string; username: string; fullName: string | null; whatsapp: string | null; status: string };
  _count: { users: number };
};

const emptyForm = {
  name: "", adminFullName: "", username: "", password: "", whatsapp: "",
  commissionPercent: "5", minimumPurchaseAmount: "50", couponBatchSize: "100", couponWinnersPerBatch: "1", couponLimit: "100", storePixKey: "", storePixKeyType: "CPF", storePixKeyOwnershipConfirmed: false,
};

const moneyPercent = (value: number) => (value / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "%";

export function AdminStoreManager() {
  const [stores, setStores] = useState<Store[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editingPercent, setEditingPercent] = useState("");
  const [editingMinimum, setEditingMinimum] = useState("");
  const [editingBatchSize, setEditingBatchSize] = useState("100");
  const [editingWinners, setEditingWinners] = useState("1");
  const [editingCouponLimit, setEditingCouponLimit] = useState("100");
  const [editingPixKey, setEditingPixKey] = useState("");
  const [editingPixKeyType, setEditingPixKeyType] = useState("CPF");
  const [editingPixKeyOwnershipConfirmed, setEditingPixKeyOwnershipConfirmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/stores", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível carregar as lojas.");
      setStores(body.stores as Store[]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar as lojas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function saveStorePercent(storeId: string) {
    setError(""); setNotice("");
    const percent = Number(editingPercent.replace(",", "."));
    const basisPoints = Math.round(percent * 100);
    const minimumCents = Math.round(Number(editingMinimum.replace(",", ".")) * 100);
    if (!Number.isFinite(percent) || percent < 0.01 || !Number.isSafeInteger(basisPoints) || basisPoints > 10000 || Math.abs(percent * 100 - basisPoints) > 0.000001) {
      setError("Informe um percentual entre 0,01% e 100%, com até duas casas decimais."); return;
    }
    if (!Number.isSafeInteger(minimumCents) || minimumCents < 1 || minimumCents > 2147483647) { setError("Informe um valor mínimo de compra válido."); return; }
    const batchSize = Number(editingBatchSize);
    const winners = Number(editingWinners);
    const couponLimit = Number(editingCouponLimit);
    if (!Number.isSafeInteger(couponLimit) || couponLimit < 1 || couponLimit > 100000) { setError("Informe um limite de cupons válido."); return; }
    if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100000 || !Number.isSafeInteger(winners) || winners < 1 || winners > batchSize) {
      setError("O lote deve ter de 1 a 100.000 compras e os ganhadores devem estar entre 1 e o tamanho do lote."); return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/admin/stores/${storeId}`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ commissionRateBasisPoints: basisPoints, minimumPurchaseAmountCents: minimumCents, couponBatchSize: batchSize, couponWinnersPerBatch: winners, couponLimit, ...(editingPixKey.trim() ? { storePixKey: editingPixKey.trim(), storePixKeyType: editingPixKeyType, storePixKeyOwnershipConfirmed: editingPixKeyOwnershipConfirmed } : {}) }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível atualizar o percentual.");
      setEditingStoreId(null); setEditingPercent(""); setEditingMinimum(""); setEditingBatchSize("100"); setEditingWinners("1"); setEditingCouponLimit("100"); setEditingPixKey("");
      setNotice("Regras atualizadas. O novo percentual e o valor mínimo serão aplicados somente aos próximos cupons.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao atualizar o percentual.");
    } finally { setSaving(false); }
  }

  async function changeStoreStatus(storeId: string, status: "ACTIVE" | "BLOCKED") {
    setError(""); setNotice(""); setSaving(true);
    try {
      const response = await fetch(`/api/admin/stores/${storeId}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível alterar o status da loja.");
      setNotice(status === "BLOCKED" ? "Loja bloqueada. Sessões dos acessos vinculados foram encerradas." : "Loja ativada.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao alterar o status da loja.");
    } finally { setSaving(false); }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    const percent = Number(form.commissionPercent.replace(",", "."));
    const limit = Number(form.couponLimit);
    const batchSize = Number(form.couponBatchSize);
    const winners = Number(form.couponWinnersPerBatch);
    const minimumCents = Math.round(Number(form.minimumPurchaseAmount.replace(",", ".")) * 100);
    if (!Number.isFinite(percent) || percent < 0.01 || percent > 100 || !Number.isSafeInteger(Math.round(percent * 100)) || Math.abs(percent * 100 - Math.round(percent * 100)) > 0.000001) {
      setError("Informe um percentual entre 0,01% e 100%, com até duas casas decimais."); return;
    }
    if (!Number.isSafeInteger(minimumCents) || minimumCents < 1 || minimumCents > 2147483647) { setError("Informe um valor mínimo de compra válido."); return; }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100000) {
      setError("Informe um limite válido de cupons."); return;
    }
    if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100000 || !Number.isSafeInteger(winners) || winners < 1 || winners > batchSize) {
      setError("O lote deve ter de 1 a 100.000 compras e os ganhadores devem estar entre 1 e o tamanho do lote."); return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/stores", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: form.name, adminFullName: form.adminFullName, username: form.username,
          password: form.password, whatsapp: form.whatsapp,
          commissionRateBasisPoints: Math.round(percent * 100), minimumPurchaseAmountCents: minimumCents, couponBatchSize: batchSize, couponWinnersPerBatch: winners, couponLimit: limit,
          storePixKey: form.storePixKey, storePixKeyType: form.storePixKeyType, storePixKeyOwnershipConfirmed: form.storePixKeyOwnershipConfirmed,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível cadastrar a loja.");
      setForm(emptyForm);
      setNotice("Loja e administrador cadastrados. O administrador deverá trocar a senha no primeiro acesso.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao cadastrar a loja.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="feature-card" aria-labelledby="admin-stores-heading">
    <span className="feature-label">Estabelecimentos</span>
    <h2 id="admin-stores-heading">Lojas e administradores</h2>
    <p>Cadastre a loja e seu administrador. O administrador da loja será responsável por criar os acessos operacionais das maquininhas. Cada loja pode ter um percentual negociado individualmente, entre 0,01% e 100%, editável pelo administrador geral.</p>
    <form className="admin-round-create" onSubmit={submit}>
      <h3>Cadastrar loja</h3>
      <label>Nome do estabelecimento
        <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} minLength={2} maxLength={160} required />
      </label>
      <label>Nome completo do administrador
        <input value={form.adminFullName} onChange={(event) => setForm({ ...form, adminFullName: event.target.value })} minLength={3} maxLength={120} required />
      </label>
      <label>Usuário de acesso
        <input autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} minLength={3} maxLength={24} pattern="[A-Za-z0-9_.-]+" required />
      </label>
      <label>Senha inicial
        <input type="password" autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} minLength={8} maxLength={1024} required />
      </label>
      <label>WhatsApp do administrador
        <input type="tel" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} minLength={10} maxLength={24} required />
      </label>
      <label>Percentual devido à plataforma (%)
        <input type="number" inputMode="decimal" min="0.01" max="100" step="0.01" value={form.commissionPercent} onChange={(event) => setForm({ ...form, commissionPercent: event.target.value })} required />
      </label>
      <label>Quantidade de compras por lote
        <input type="number" inputMode="numeric" min="1" max="100000" step="1" value={form.couponBatchSize} onChange={(event) => setForm({ ...form, couponBatchSize: event.target.value })} required />
      </label>
      <label>Quantidade de prêmios/ganhadores por lote
        <input type="number" inputMode="numeric" min="1" max={form.couponBatchSize || "1"} step="1" value={form.couponWinnersPerBatch} onChange={(event) => setForm({ ...form, couponWinnersPerBatch: event.target.value })} required />
      </label>
      <label>Compra mínima para gerar cupom (R$)
        <input type="number" inputMode="decimal" min="0.01" step="0.01" value={form.minimumPurchaseAmount} onChange={(event) => setForm({ ...form, minimumPurchaseAmount: event.target.value })} required />
      </label>
      <label>Tipo da chave Pix da loja
        <select value={form.storePixKeyType} onChange={(event) => setForm({ ...form, storePixKeyType: event.target.value })}>
          <option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="EMAIL">E-mail</option><option value="PHONE">Telefone</option><option value="EVP">Chave aleatória</option>
        </select>
      </label>
      <label>Chave Pix da loja (para repasses)
        <input value={form.storePixKey} onChange={(event) => setForm({ ...form, storePixKey: event.target.value })} maxLength={200} required />
      </label>
      <label className="checkbox-label"><input type="checkbox" checked={form.storePixKeyOwnershipConfirmed} onChange={(event) => setForm({ ...form, storePixKeyOwnershipConfirmed: event.target.checked })} /> Confirmo que a titularidade desta chave Pix foi conferida.</label>
      <label>Limite de cupons por ciclo de cobrança
        <input type="number" inputMode="numeric" min="1" max="100000" step="1" value={form.couponLimit} onChange={(event) => setForm({ ...form, couponLimit: event.target.value })} required />
      </label>
      <div className="round-actions">
        <button type="submit" disabled={saving}>{saving ? "Cadastrando…" : "Criar loja e administrador"}</button>
      </div>
    </form>
    <div className="form-feedback-slot" aria-live="polite">
      {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
      {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
    </div>
    <h3>Lojas cadastradas</h3>
    {loading ? <p>Carregando lojas…</p> : stores.length === 0 ? <p>Nenhuma loja cadastrada.</p> : <div className="admin-round-list">
      {stores.map((store) => <article className="round-option" key={store.id}>
        <strong>{store.name}</strong>
        <p>Administrador: {store.adminUser.fullName || store.adminUser.username} · Usuário: {store.adminUser.username}</p>
        <p>Chave Pix da loja: <strong>{store.storePixKey?.keyMasked ?? "Não cadastrada"}</strong> · {store.storePixKey?.keyType ?? "—"} · {store.storePixKey?.validated ? "Titularidade validada" : "Aguardando validação"}</p>
        <p>Percentual: <strong>{moneyPercent(store.commissionRateBasisPoints)}</strong> · Compra mínima: <strong>{(store.minimumPurchaseAmountCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong> · Lote: <strong>{store.couponBatchSize} compras</strong> · Prêmios: <strong>{store.couponWinnersPerBatch}</strong> · Regra v{store.couponDrawRuleVersion} · Limite por ciclo: <strong>{store.couponLimit} cupons</strong></p>
        {editingStoreId === store.id ? <div className="round-actions">
          <label>Novo percentual (%) <input type="number" inputMode="decimal" min="0.01" max="100" step="0.01" value={editingPercent} onChange={(event) => setEditingPercent(event.target.value)} /></label>
          <label>Compra mínima (R$) <input type="number" inputMode="decimal" min="0.01" step="0.01" value={editingMinimum} onChange={(event) => setEditingMinimum(event.target.value)} /></label>
          <label>Quantidade de compras por lote <input type="number" inputMode="numeric" min="1" max="100000" step="1" value={editingBatchSize} onChange={(event) => setEditingBatchSize(event.target.value)} /></label>
          <label>Quantidade de prêmios/ganhadores por lote <input type="number" inputMode="numeric" min="1" max={editingBatchSize || "1"} step="1" value={editingWinners} onChange={(event) => setEditingWinners(event.target.value)} /></label>
          <label>Limite de cupons por ciclo de cobrança <input type="number" inputMode="numeric" min="1" max="100000" step="1" value={editingCouponLimit} onChange={(event) => setEditingCouponLimit(event.target.value)} /></label>
          <p className="note-inline">A regra nova será usada no próximo lote desta loja. O lote que já está em andamento mantém a configuração com que começou.</p>
          <label>Nova chave Pix (opcional; alteração exclusiva do administrador geral) <input value={editingPixKey} onChange={(event) => setEditingPixKey(event.target.value)} maxLength={200} /></label>
          <label className="checkbox-label"><input type="checkbox" checked={editingPixKeyOwnershipConfirmed} onChange={(event) => setEditingPixKeyOwnershipConfirmed(event.target.checked)} /> Confirmo que a titularidade da nova chave foi conferida.</label>
          <label>Tipo da nova chave <select value={editingPixKeyType} onChange={(event) => setEditingPixKeyType(event.target.value)}><option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="EMAIL">E-mail</option><option value="PHONE">Telefone</option><option value="EVP">Chave aleatória</option></select></label>
          <button type="button" disabled={saving} onClick={() => void saveStorePercent(store.id)}>{saving ? "Salvando…" : "Salvar regras e chave"}</button>
          <button type="button" disabled={saving} onClick={() => { setEditingStoreId(null); setEditingPercent(""); setEditingMinimum(""); setEditingBatchSize("100"); setEditingWinners("1"); setEditingCouponLimit("100"); setEditingPixKey(""); }}>Cancelar</button>
        </div> : <div className="round-actions"><button type="button" onClick={() => { setEditingStoreId(store.id); setEditingPercent((store.commissionRateBasisPoints / 100).toFixed(2)); setEditingMinimum((store.minimumPurchaseAmountCents / 100).toFixed(2)); setEditingBatchSize(String(store.couponBatchSize)); setEditingWinners(String(store.couponWinnersPerBatch)); setEditingCouponLimit(String(store.couponLimit)); setEditingPixKey(""); setEditingPixKeyType(store.storePixKey?.keyType ?? "CPF"); setEditingPixKeyOwnershipConfirmed(false); }}>Alterar regras</button></div> }
        <p>Status da loja: {store.status === "ACTIVE" ? "Ativa" : store.status === "BLOCKED" ? "Bloqueada" : "Pendente"} · Acessos vinculados: {store._count.users}</p>
         <button type="button" disabled={saving || store.status === "PENDING"} onClick={() => void changeStoreStatus(store.id, store.status === "ACTIVE" ? "BLOCKED" : "ACTIVE")}>{store.status === "ACTIVE" ? "Bloquear loja" : "Ativar loja"}</button>
      </article>)}
    </div>}
  </section>;
}
