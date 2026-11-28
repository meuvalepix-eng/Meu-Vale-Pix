import Link from "next/link";

export function SiteHeader({ linkHome = true, showLogin = false }: { linkHome?: boolean; showLogin?: boolean }) {
  const brand = <span className="site-header-wordmark">MEU VALE PIX</span>;

  return (
    <header className="site-header site-header-scenery" aria-label="Cabeçalho Meu Vale Pix">
      {linkHome ? (
        <Link className="site-header-home-link" href="/" aria-label="Meu Vale Pix — página inicial">
          {brand}
        </Link>
      ) : brand}
      {showLogin && (
        <Link className="site-header-login" href="/login" aria-label="Entrar no Meu Vale Pix">
          <span>Entrar</span>
        </Link>
      )}
    </header>
  );
}
