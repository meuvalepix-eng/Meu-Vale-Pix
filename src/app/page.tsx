import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";

export const metadata: Metadata = {
  title: "MEU VALE PIX | Promoções para consumidores e lojas",
  description: "Plataforma de cupons promocionais com QR Code para estabelecimentos comerciais.",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

export default function HomePage() {
  return (
    <main className="home-page">
      <header className="site-header">
        <Link href="/" aria-label="MEU VALE PIX"><Image src="/images/brand/meu-vale-pix-logo.svg" alt="Meu Vale Pix" width={190} height={45} priority style={{ width: "190px", height: "auto", display: "block" }} /></Link>
        <nav aria-label="Acessos da plataforma"><Link href="/login">Área administrativa</Link><Link href="/cashier-app-login">Acesso da maquininha</Link></nav>
      </header>
      <section className="home-entry">
        <p className="eyebrow">Promoções para o comércio</p>
        <h1>MEU VALE PIX</h1>
        <p>Uma plataforma de cupons promocionais com QR Code para conectar lojas e consumidores.</p>
        <p>A cada compra elegível, a loja emite um cupom. O consumidor consulta o cupom pelo QR Code e acompanha se foi contemplado.</p>
      </section>
    </main>
  );
}
