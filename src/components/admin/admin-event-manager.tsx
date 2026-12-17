"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

type Operator = { id: string; userId: string; active: boolean; user: { id: string; username: string; fullName: string | null } };
type Prize = {
  id: string; name: string; description: string | null; imageUrl: string | null; prizeType: string;
  declaredValueCents: number | null; redemptionInstructions: string | null; status: "ACTIVE" | "PAUSED" | "CLOSED" | "ARCHIVED";
  participationMode: "PAID_ONLY" | "FREE_ONLY" | "PAID_AND_FREE"; paidPriceCents: number | null;
  targetGroupSize: number; winnersPerGroup: number; ruleVersion: number;
  queue: { id: string; status: string; groups: { id: string; sequence: number; status: string; eligibleCount: number; targetGroupSize: number }[] } | null;
};
type EventItem = {
  id: string; name: string; description: string | null; startsAt: string | null; endsAt: string | null;
  status: "ACTIVE" | "PAUSED" | "CLOSED" | "ARCHIVED"; operator: Operator | null; prizes: Prize[];
};
type EventForm = { name: string; description: string; startsAt: string; endsAt: string; operatorFullName: string; operatorUsername: string; operatorPassword: string };
type PrizeForm = {
  name: string; description: string; imageUrl: string; prizeType: string; declaredValue: string;
  redemptionInstructions: string; status: "ACTIVE" | "PAUSED" | "CLOSED" | "ARCHIVED";
  participationMode: "PAID_ONLY" | "FREE_ONLY" | "PAID_AND_FREE"; paidPrice: string;
  targetGroupSize: string; winnersPerGroup: string;
};

const emptyEvent: EventForm = { name: "", description: "", startsAt: "", endsAt: "", operatorFullName: "", operatorUsername: "", operatorPassword: "" };
const emptyPrize: PrizeForm = { name: "", description: "", imageUrl: "", prizeType: "MONETARY", declaredValue: "", redemptionInstructions: "", status: "ACTIVE", participationMode: "PAID_ONLY", paidPrice: "5,00", targetGroupSize: "250", winnersPerGroup: "1" };

function moneyToCents(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value.trim().replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : null;
}
function centsToMoney(value: number | null): string {
  return value == null ? "" : (value / 100).toFixed(2).replace(".", ",");
}
function dateToInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function AdminEventManager() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [selectedPrizeId, setSelectedPrizeId] = useState("");
  const [createEvent, setCreateEvent] = useState<EventForm>(emptyEvent);
  const [editEvent, setEditEvent] = useState<EventForm>(emptyEvent);
  const [createPrize, setCreatePrize] = useState<PrizeForm>(emptyPrize);
  const [editPrize, setEditPrize] = useState<PrizeForm>(emptyPrize);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/events", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Não foi possível carregar os eventos.");
      const nextEvents = body.events as EventItem[];
      setEvents(nextEvents);
      setSelectedEventId((current) => current && nextEvents.some((event) => event.id === current) ? current : nextEvents[0]?.id ?? "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar eventos.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const selectedEvent = useMemo(() => events.find((event) => event.id === selectedEventId) ?? null, [events, selectedEventId]);
  const selectedPrize = useMemo(() => selectedEvent?.prizes.find((prize) => prize.id === selectedPrizeId) ?? null, [selectedEvent, selectedPrizeId]);

  useEffect(() => {
    if (!selectedEvent) { // eslint-disable-line react-hooks/set-state-in-effect
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditEvent(emptyEvent);
      setSelectedPrizeId(""); return;
    }
    setEditEvent({
      name: selectedEvent.name, description: selectedEvent.description ?? "",
      startsAt: dateToInput(selectedEvent.startsAt), endsAt: dateToInput(selectedEvent.endsAt),
      operatorFullName: selectedEvent.operator?.user.fullName ?? "",
      operatorUsername: selectedEvent.operator?.user.username ?? "", operatorPassword: "",
    });
    setSelectedPrizeId((current) => selectedEvent.prizes.some((prize) => prize.id === current) ? current : selectedEvent.prizes[0]?.id ?? "");
  }, [selectedEvent]);

  useEffect(() => {
    if (!selectedPrize) { // eslint-disable-line react-hooks/set-state-in-effect
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditPrize(emptyPrize); return;
    }
    setEditPrize({
      name: selectedPrize.name, description: selectedPrize.description ?? "", imageUrl: selectedPrize.imageUrl ?? "",
      prizeType: selectedPrize.prizeType, declaredValue: centsToMoney(selectedPrize.declaredValueCents),
      redemptionInstructions: selectedPrize.redemptionInstructions ?? "", status: selectedPrize.status,
      participationMode: selectedPrize.participationMode, paidPrice: centsToMoney(selectedPrize.paidPriceCents),
      targetGroupSize: String(selectedPrize.targetGroupSize), winnersPerGroup: String(selectedPrize.winnersPerGroup),
    });
  }, [selectedPrize]);

  async function send(url: string, method: string, data: unknown) {
    const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "Não foi possível salvar as alterações.");
    return body;
  }

  async function submitCreateEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setSaving(true);
    try {
      const body = await send("/api/admin/events", "POST", {
        name: createEvent.name, description: createEvent.description || null,
        startsAt: createEvent.startsAt ? new Date(createEvent.startsAt).toISOString() : null,
        endsAt: createEvent.endsAt ? new Date(createEvent.endsAt).toISOString() : null,
        operatorFullName: createEvent.operatorFullName, operatorUsername: createEvent.operatorUsername,
        operatorPassword: createEvent.operatorPassword,
      });
      setCreateEvent(emptyEvent); setSelectedEventId(body.event.id);
      setNotice("Evento e usuário operador criados. O operador deverá trocar a senha no primeiro acesso.");
      await load();
      setSelectedEventId(body.event.id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao criar evento."); }
    finally { setSaving(false); }
  }

  async function submitEditEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedEvent) return;
    setError(""); setNotice(""); setSaving(true);
    try {
      await send(`/api/admin/events/${selectedEvent.id}`, "PATCH", {
        name: editEvent.name, description: editEvent.description || null,
        startsAt: editEvent.startsAt ? new Date(editEvent.startsAt).toISOString() : null,
        endsAt: editEvent.endsAt ? new Date(editEvent.endsAt).toISOString() : null,
        operatorFullName: editEvent.operatorFullName, operatorUsername: editEvent.operatorUsername,
        ...(editEvent.operatorPassword ? { operatorPassword: editEvent.operatorPassword } : {}),
        status: selectedEvent.status,
      });
      setEditEvent((current) => ({ ...current, operatorPassword: "" }));
      setNotice("Dados do evento e do usuário operador atualizados.");
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao atualizar evento."); }
    finally { setSaving(false); }
  }

  async function changeEventStatus(status: EventItem["status"]) {
    if (!selectedEvent) return;
    setError(""); setNotice(""); setSaving(true);
    try {
      await send(`/api/admin/events/${selectedEvent.id}`, "PATCH", { status });
      setNotice("Status do evento atualizado."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao alterar status."); }
    finally { setSaving(false); }
  }

  function prizePayload(form: PrizeForm) {
    const targetGroupSize = Number(form.targetGroupSize);
    const winnersPerGroup = Number(form.winnersPerGroup);
    const declaredValueCents = moneyToCents(form.declaredValue);
    const paidPriceCents = form.participationMode === "FREE_ONLY" ? null : moneyToCents(form.paidPrice);
    if (!Number.isSafeInteger(targetGroupSize) || !Number.isSafeInteger(winnersPerGroup) || targetGroupSize < 1 || winnersPerGroup < 1 || winnersPerGroup > targetGroupSize) {
      throw new Error("Confira o tamanho do grupo e a quantidade de ganhadores.");
    }
    if (form.participationMode !== "FREE_ONLY" && (paidPriceCents == null || paidPriceCents < 100)) throw new Error("Informe um valor de participação válido.");
    if (form.declaredValue.trim() && declaredValueCents == null) throw new Error("Informe o valor do prêmio corretamente.");
    return {
      name: form.name, description: form.description || null, imageUrl: form.imageUrl || null, prizeType: form.prizeType,
      declaredValueCents, redemptionInstructions: form.redemptionInstructions || null, status: form.status,
      participationMode: form.participationMode, paidPriceCents, targetGroupSize, winnersPerGroup,
    };
  }

  async function submitCreatePrize(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedEvent) return;
    setError(""); setNotice(""); setSaving(true);
    try {
      const { status: _status, ...payload } = prizePayload(createPrize);
      const body = await send(`/api/admin/events/${selectedEvent.id}/prizes`, "POST", payload);
      setCreatePrize(emptyPrize); setSelectedPrizeId(body.prize.id);
      setNotice("Prêmio e fila independente criados."); await load(); setSelectedPrizeId(body.prize.id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao cadastrar prêmio."); }
    finally { setSaving(false); }
  }

  async function submitEditPrize(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedEvent || !selectedPrize) return;
    setError(""); setNotice(""); setSaving(true);
    try {
      await send(`/api/admin/events/${selectedEvent.id}/prizes/${selectedPrize.id}`, "PATCH", prizePayload(editPrize));
      setNotice("Prêmio atualizado. As novas regras serão aplicadas somente ao próximo grupo."); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao atualizar prêmio."); }
    finally { setSaving(false); }
  }


  async function closePrizeGroupManually() {
    if (!selectedEvent || !selectedPrize) return;
    if (!window.confirm("Confirma o fechamento e o sorteio de todas as participações válidas deste grupo?")) return;
    setError(""); setNotice(""); setSaving(true);
    try {
      const outcome = await send(`/api/admin/events/${selectedEvent.id}/prizes/${selectedPrize.id}/close`, "POST", {});
      setNotice(`Grupo apurado manualmente. Participações válidas: ${outcome.group.eligibleCount}. Ganhadores: ${outcome.winners.map((winner: { code: string }) => winner.code).join(", ")}.`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao finalizar grupo."); }
    finally { setSaving(false); }
  }

  return (
    <div className="feature-card admin-event-manager">
      <h2>Eventos, prêmios e filas independentes</h2>
      <p>Crie eventos com um único usuário operador. O mesmo login pode ser usado em várias maquininhas; não é necessário cadastrar ou identificar os aparelhos.</p>
      {error ? <p role="alert" className="form-error">{error}</p> : null}
      {notice ? <p role="status" className="form-success">{notice}</p> : null}

      <form className="admin-round-create" onSubmit={submitCreateEvent}>
        <h3>Novo evento e usuário operador</h3>
        <label>Nome do evento<input required minLength={2} maxLength={120} value={createEvent.name} onChange={(e) => setCreateEvent({ ...createEvent, name: e.target.value })} /></label>
        <label>Descrição<textarea value={createEvent.description} onChange={(e) => setCreateEvent({ ...createEvent, description: e.target.value })} /></label>
        <div className="admin-round-list">
          <label>Início (opcional)<input type="datetime-local" value={createEvent.startsAt} onChange={(e) => setCreateEvent({ ...createEvent, startsAt: e.target.value })} /></label>
          <label>Fim (opcional)<input type="datetime-local" value={createEvent.endsAt} onChange={(e) => setCreateEvent({ ...createEvent, endsAt: e.target.value })} /></label>
        </div>
        <label>Nome do operador<input required minLength={3} maxLength={120} value={createEvent.operatorFullName} onChange={(e) => setCreateEvent({ ...createEvent, operatorFullName: e.target.value })} /></label>
        <label>Login do operador<input required minLength={3} maxLength={24} autoComplete="off" value={createEvent.operatorUsername} onChange={(e) => setCreateEvent({ ...createEvent, operatorUsername: e.target.value })} /></label>
        <label>Senha inicial do operador<input required type="password" minLength={6} maxLength={1024} autoComplete="new-password" value={createEvent.operatorPassword} onChange={(e) => setCreateEvent({ ...createEvent, operatorPassword: e.target.value })} /></label>
        <button type="submit" disabled={saving}>{saving ? "Salvando..." : "Criar evento"}</button>
      </form>

      {loading ? <p>Carregando eventos...</p> : events.length === 0 ? <p>Nenhum evento cadastrado.</p> : (
        <>
          <label>Evento selecionado
            <select value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)}>
              {events.map((event) => <option key={event.id} value={event.id}>{event.name} — {event.status}</option>)}
            </select>
          </label>
          {selectedEvent ? (
            <>
              <form className="admin-round-create" onSubmit={submitEditEvent}>
                <h3>Editar evento e usuário operador</h3>
                <label>Nome<input required value={editEvent.name} onChange={(e) => setEditEvent({ ...editEvent, name: e.target.value })} /></label>
                <label>Descrição<textarea value={editEvent.description} onChange={(e) => setEditEvent({ ...editEvent, description: e.target.value })} /></label>
                <div className="admin-round-list">
                  <label>Início<input type="datetime-local" value={editEvent.startsAt} onChange={(e) => setEditEvent({ ...editEvent, startsAt: e.target.value })} /></label>
                  <label>Fim<input type="datetime-local" value={editEvent.endsAt} onChange={(e) => setEditEvent({ ...editEvent, endsAt: e.target.value })} /></label>
                </div>
                <label>Nome do operador<input required value={editEvent.operatorFullName} onChange={(e) => setEditEvent({ ...editEvent, operatorFullName: e.target.value })} /></label>
                <label>Login do operador<input required value={editEvent.operatorUsername} onChange={(e) => setEditEvent({ ...editEvent, operatorUsername: e.target.value })} /></label>
                <label>Nova senha (deixe em branco para manter)<input type="password" minLength={6} autoComplete="new-password" value={editEvent.operatorPassword} onChange={(e) => setEditEvent({ ...editEvent, operatorPassword: e.target.value })} /></label>
                <button type="submit" disabled={saving || selectedEvent.status === "CLOSED" || selectedEvent.status === "ARCHIVED"}>Salvar alterações</button>
                <div className="round-actions">
                  <button type="button" disabled={saving || selectedEvent.status === "CLOSED" || selectedEvent.status === "ARCHIVED"} onClick={() => void changeEventStatus("PAUSED")}>Pausar</button>
                  <button type="button" disabled={saving || selectedEvent.status !== "PAUSED"} onClick={() => void changeEventStatus("ACTIVE")}>Reativar</button>
                  <button type="button" disabled={saving || selectedEvent.status === "CLOSED" || selectedEvent.status === "ARCHIVED"} onClick={() => void changeEventStatus("CLOSED")}>Encerrar</button>
                  <button type="button" disabled={saving || selectedEvent.status === "ARCHIVED"} onClick={() => void changeEventStatus("ARCHIVED")}>Arquivar</button>
                </div>
              </form>

              <form className="admin-round-create" onSubmit={submitCreatePrize}>
                <h3>Novo prêmio / sorteio</h3>
                <label>Nome do prêmio<input required value={createPrize.name} onChange={(e) => setCreatePrize({ ...createPrize, name: e.target.value })} /></label>
                <label>Descrição<textarea value={createPrize.description} onChange={(e) => setCreatePrize({ ...createPrize, description: e.target.value })} /></label>
                <label>Tipo do prêmio<input required value={createPrize.prizeType} onChange={(e) => setCreatePrize({ ...createPrize, prizeType: e.target.value })} /></label>
                <label>Valor declarado do prêmio (R$)<input inputMode="decimal" value={createPrize.declaredValue} onChange={(e) => setCreatePrize({ ...createPrize, declaredValue: e.target.value })} /></label>
                <label>Instruções de resgate/entrega<textarea value={createPrize.redemptionInstructions} onChange={(e) => setCreatePrize({ ...createPrize, redemptionInstructions: e.target.value })} /></label>
                <label>Modalidade de participação<select value={createPrize.participationMode} onChange={(e) => setCreatePrize({ ...createPrize, participationMode: e.target.value as PrizeForm["participationMode"] })}><option value="PAID_ONLY">Somente paga</option><option value="FREE_ONLY">Somente gratuita</option><option value="PAID_AND_FREE">Paga e gratuita</option></select></label>
                {createPrize.participationMode !== "FREE_ONLY" ? <label>Valor da participação paga (R$)<input required inputMode="decimal" value={createPrize.paidPrice} onChange={(e) => setCreatePrize({ ...createPrize, paidPrice: e.target.value })} /></label> : null}
                <div className="admin-round-list">
                  <label>Tamanho-alvo do grupo<input required type="number" min="1" max="100000" value={createPrize.targetGroupSize} onChange={(e) => setCreatePrize({ ...createPrize, targetGroupSize: e.target.value })} /></label>
                  <label>Quantidade de ganhadores<input required type="number" min="1" max="100000" value={createPrize.winnersPerGroup} onChange={(e) => setCreatePrize({ ...createPrize, winnersPerGroup: e.target.value })} /></label>
                </div>
                <button type="submit" disabled={saving || selectedEvent.status === "CLOSED" || selectedEvent.status === "ARCHIVED"}>Cadastrar prêmio e fila</button>
              </form>

              <div className="admin-round-create">
                <h3>Prêmios cadastrados</h3>
                {selectedEvent.prizes.length === 0 ? <p>Este evento ainda não possui prêmios.</p> : (
                  <label>Selecionar prêmio
                    <select value={selectedPrizeId} onChange={(e) => setSelectedPrizeId(e.target.value)}>
                      {selectedEvent.prizes.map((prize) => <option key={prize.id} value={prize.id}>{prize.name} — {prize.status}</option>)}
                    </select>
                  </label>
                )}
                {selectedPrize ? (
                  <>
                    <p>Fila: {selectedPrize.queue?.status ?? "não configurada"} · Grupo mais recente: {selectedPrize.queue?.groups[0]?.sequence ?? "ainda não aberto"} · Cupons elegíveis no grupo: {selectedPrize.queue?.groups[0]?.eligibleCount ?? 0} / {selectedPrize.queue?.groups[0]?.targetGroupSize ?? selectedPrize.targetGroupSize}</p>
                    {selectedPrize.queue?.groups[0]?.status === "OPEN" ? <button type="button" disabled={saving} onClick={() => void closePrizeGroupManually()}>Fechar grupo e sortear agora</button> : null}
                    <form onSubmit={submitEditPrize}>
                      <h3>Editar prêmio e regras da fila</h3>
                      <label>Nome<input required value={editPrize.name} onChange={(e) => setEditPrize({ ...editPrize, name: e.target.value })} /></label>
                      <label>Descrição<textarea value={editPrize.description} onChange={(e) => setEditPrize({ ...editPrize, description: e.target.value })} /></label>
                      <label>URL da imagem<input type="url" value={editPrize.imageUrl} onChange={(e) => setEditPrize({ ...editPrize, imageUrl: e.target.value })} /></label>
                      <label>Tipo do prêmio<input required value={editPrize.prizeType} onChange={(e) => setEditPrize({ ...editPrize, prizeType: e.target.value })} /></label>
                      <label>Valor declarado (R$)<input inputMode="decimal" value={editPrize.declaredValue} onChange={(e) => setEditPrize({ ...editPrize, declaredValue: e.target.value })} /></label>
                      <label>Instruções de resgate/entrega<textarea value={editPrize.redemptionInstructions} onChange={(e) => setEditPrize({ ...editPrize, redemptionInstructions: e.target.value })} /></label>
                      <label>Status<select value={editPrize.status} onChange={(e) => setEditPrize({ ...editPrize, status: e.target.value as PrizeForm["status"] })}><option value="ACTIVE">Ativo</option><option value="PAUSED">Pausado</option><option value="CLOSED">Encerrado</option><option value="ARCHIVED">Arquivado</option></select></label>
                      <label>Modalidade<select value={editPrize.participationMode} onChange={(e) => setEditPrize({ ...editPrize, participationMode: e.target.value as PrizeForm["participationMode"] })}><option value="PAID_ONLY">Somente paga</option><option value="FREE_ONLY">Somente gratuita</option><option value="PAID_AND_FREE">Paga e gratuita</option></select></label>
                      {editPrize.participationMode !== "FREE_ONLY" ? <label>Valor da participação paga (R$)<input required inputMode="decimal" value={editPrize.paidPrice} onChange={(e) => setEditPrize({ ...editPrize, paidPrice: e.target.value })} /></label> : null}
                      <div className="admin-round-list">
                        <label>Tamanho-alvo do próximo grupo<input required type="number" min="1" max="100000" value={editPrize.targetGroupSize} onChange={(e) => setEditPrize({ ...editPrize, targetGroupSize: e.target.value })} /></label>
                        <label>Ganhadores por grupo<input required type="number" min="1" max="100000" value={editPrize.winnersPerGroup} onChange={(e) => setEditPrize({ ...editPrize, winnersPerGroup: e.target.value })} /></label>
                      </div>
                      <p>As mudanças de preço, modalidade, tamanho e ganhadores serão aplicadas ao próximo grupo. O grupo aberto mantém as regras originais.</p>
                      <button type="submit" disabled={saving || selectedPrize.status === "CLOSED" || selectedPrize.status === "ARCHIVED"}>Salvar prêmio e regras</button>
                    </form>
                  </>
                ) : null}
              </div>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
