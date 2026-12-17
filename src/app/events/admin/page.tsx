import { AreaShell } from "@/components/area-shell";
import { AdminEventManager } from "@/components/admin/admin-event-manager";
import { requireEventRole } from "@/lib/events/require-role";

export const dynamic = "force-dynamic";

export default async function EventsAdminPage() {
  const user = await requireEventRole("ADMIN");
  return (
    <AreaShell title="Administrador Geral" username={user.username} description="Gestão independente de eventos, prêmios, filas e operadores.">
      <AdminEventManager />
    </AreaShell>
  );
}
