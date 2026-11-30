import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PreventPullToRefresh } from "@/components/prevent-pull-to-refresh";
import { AndroidBrowserClass } from "@/components/android-browser-class";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  title: {
    default: "Meu Vale Pix | Plataforma de Benefícios",
    template: "%s | Meu Vale Pix",
  },
  description: "Plataforma de cupons promocionais com QR Code para estabelecimentos comerciais e consumidores.",
  applicationName: "Meu Vale Pix",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Meu Vale Pix",
  },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "Meu Vale Pix",
    images: [{ url: "/images/brand/meu-vale-pix-compartilhamento.svg", width: 1200, height: 630, alt: "Meu Vale Pix — Plataforma de Benefícios" }],
    title: "Meu Vale Pix | Plataforma de Benefícios",
    description: "Cupons promocionais com QR Code para lojas e consumidores.",
  },
  twitter: {
    card: "summary",
    title: "Meu Vale Pix",
    description: "Plataforma de Benefícios para estabelecimentos comerciais.",
    images: ["/images/brand/meu-vale-pix-compartilhamento.svg"],
  },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#062B72",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body><AndroidBrowserClass /><PreventPullToRefresh />{children}</body>
    </html>
  );
}
