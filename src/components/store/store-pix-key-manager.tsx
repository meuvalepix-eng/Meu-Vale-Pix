"use client";

import { useCallback, useEffect, useState } from "react";

type PixKey = {
  keyMasked: string;
  keyType: "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";
  validated: boolean;
  updatedAt: string;
};

const keyTypes = [
  { value: "CPF", label: "CPF" },
  { value: "CNPJ", label: "CNPJ" },
  { value: "EMAIL", label: "E-mail" },
  { value: "PHONE", label: "Telefone" },
  { value: "EVP", label: "Chave aleatória" },
] as const;

export function StorePixKeyManager() {
  const [saved, setSaved] = useState<PixKey | null>(null);
  const [pixKey, setPixKey] = useState("");
  const [pixKeyType, setPixKeyType] = useState<PixKey["keyType"]>("CPF");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/store/pix-key", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível consultar a chave Pix.");
      setSaved(body.pixKey as PixKey | null);
      if (body.pixKey?.keyType) setPixKeyType(body.pixKey.keyType);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar a chave Pix.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const response = await fetch("/api/store/pix-key", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pixKey, pixKeyType }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar a chave Pix.");
      setSaved(body.pixKey as PixKey);
      setPixKey("");
      setNotice(body.message ?? "Chave Pix salva.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar a chave Pix.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="feature-card" aria-labelledby="store-pix-key-heading">
      <span className="feature-label">Dados para recebimento</span>
      <h2 id="store-pix-key-heading">Chave Pix da loja</h2>
      <p>Cadastre a chave Pix que será usada somente para o acerto de prêmios expirados, após o prazo de resgate do consumidor.</p>
      {loading ? <p>Consultando chave cadastrada…</p> : saved ? (
        <div className="round-option">
          <strong>{saved.keyMasked}</strong>
          <p>Tipo: {keyTypes.find((item) => item.value === saved.keyType)?.label ?? saved.keyType}</p>
          <p>Situação: <strong>{saved.validated ? "Titularidade validada" : "Aguardando validação de titularidade"}</strong></p>
          <p>Atualizada em: {new Date(saved.updatedAt).toLocaleString("pt-BR")}</p>
        </div>
      ) : <p>Nenhuma chave Pix cadastrada.</p>}
      <p>A chave Pix da loja é cadastrada e alterada exclusivamente pelo Administrador Geral. Para solicitar uma mudança, entre em contato com a administração da plataforma.</p>
      <div className="form-feedback-slot" aria-live="polite">
        {error && <p role="alert" className="note-inline form-feedback-error">{error}</p>}
        {notice && <p role="status" className="note-inline form-feedback-success">{notice}</p>}
      </div>
    </section>
  );
}
