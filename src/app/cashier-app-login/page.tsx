import { redirect } from "next/navigation";

// Mantém o endereço antigo compatível, mas concentra todo acesso na tela única.
export default function CashierAppLoginPage() {
  redirect("/login");
}
