"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./homepage-showcase.module.css";
import { BrandLogo } from "@/components/brand-logo";

type StoreBanner = {
  id: string;
  category: string;
  title: string;
  description: string;
  image: string;
  alt: string;
};

const banners: StoreBanner[] = [
  {
    id: "market",
    category: "Mercado · imagem demonstrativa",
    title: "Sua próxima compra pode valer vantagens.",
    description: "Descubra oportunidades nas lojas participantes do Meu Vale Pix.",
    image: "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1600&q=85",
    alt: "Bancas de frutas e verduras em um supermercado",
  },
  {
    id: "fashion",
    category: "Moda · imagem demonstrativa",
    title: "Mais visibilidade para o comércio local.",
    description: "Uma vitrine para conhecer lojas, novidades e campanhas.",
    image: "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=85",
    alt: "Clientes olhando roupas em uma loja",
  },
  {
    id: "restaurant",
    category: "Restaurante · imagem demonstrativa",
    title: "Comércio local em destaque.",
    description: "Acompanhe as novidades e os benefícios da nossa rede.",
    image: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=85",
    alt: "Interior de um restaurante",
  },
];

const segments = [
  { title: "Mercados", image: banners[0].image, alt: banners[0].alt },
  { title: "Moda", image: banners[1].image, alt: banners[1].alt },
  { title: "Restaurantes", image: banners[2].image, alt: banners[2].alt },
];

export function HomepageShowcase() {
  const [active, setActive] = useState(0);
  const banner = banners[active];

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % banners.length), 7000);
    return () => window.clearInterval(timer);
  }, []);

  function move(direction: number) {
    setActive((current) => (current + direction + banners.length) % banners.length);
  }

  return (
    <main className={styles.page}>
      <header className={styles.header} aria-label="Cabeçalho Meu Vale Pix">
        <BrandLogo className={styles.wordmark} imageClassName={styles.wordmarkImage} imageStyle={{ width: "clamp(150px, 38vw, 210px)", height: "auto" }} />
      </header>

      <section className={styles.hero} aria-labelledby="hero-title">
        <span className={styles.kicker}>Uma rede de benefícios</span>
        <h1 id="hero-title">Sua compra pode trazer mais vantagens.</h1>
        <p>Encontre lojas participantes e acompanhe seus cupons em um só lugar.</p>
      </section>

      <section className={styles.bannerSection} aria-labelledby="banner-title">
        <div className={styles.sectionHeading}>
          <div><span className={styles.kicker}>Vitrine Meu Vale Pix</span><h2 id="banner-title">Lojas em destaque</h2></div>
          <span className={styles.slideCount}>{String(active + 1).padStart(2, "0")} / 03</span>
        </div>
        <article className={styles.storeBanner} key={banner.id}>
          <div className={styles.bannerImage} style={{ backgroundImage: `url("${banner.image}")` }} role="img" aria-label={banner.alt}>
            <span className={styles.demoTag}>Exemplo ilustrativo</span>
            <div className={styles.bannerControls}>
              <button type="button" onClick={() => move(-1)} aria-label="Banner anterior">‹</button>
              <button type="button" onClick={() => move(1)} aria-label="Próximo banner">›</button>
            </div>
          </div>
          <div className={styles.bannerCopy}>
            <span className={styles.bannerCategory}>{banner.category}</span>
            <h3>{banner.title}</h3>
            <p>{banner.description}</p>
            <Link className={styles.bannerButton} href="/login">Acessar a plataforma <span aria-hidden="true">→</span></Link>
          </div>
        </article>
        <div className={styles.bannerDots} aria-label="Selecionar banner">
          {banners.map((item, index) => <button key={item.id} type="button" onClick={() => setActive(index)} className={index === active ? styles.activeDot : styles.dot} aria-label={`Mostrar banner ${index + 1}`} aria-current={index === active ? "true" : undefined} />)}
        </div>
        <p className={styles.disclaimer}>Imagens ilustrativas. Não representam lojas parceiras cadastradas.</p>
      </section>

      <section className={styles.segmentSection} aria-labelledby="segments-title">
        <div className={styles.sectionHeading}>
          <div><span className={styles.kicker}>Comércio local</span><h2 id="segments-title">Diferentes lojas, uma só rede.</h2></div>
        </div>
        <div className={styles.segmentGrid}>
          {segments.map((item) => (
            <article className={styles.segmentCard} key={item.title}>
              <div className={styles.segmentImage} style={{ backgroundImage: `url("${item.image}")` }} role="img" aria-label={item.alt} />
              <h3>{item.title}</h3>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.howSection} aria-labelledby="how-title">
        <span className={styles.kicker}>Simples de participar</span>
        <h2 id="how-title">Como funciona</h2>
        <div className={styles.steps}>
          <article><span>01</span><div><h3>Compre em uma loja participante</h3><p>Faça sua compra e receba o cupom.</p></div></article>
          <article><span>02</span><div><h3>Acompanhe seu cupom</h3><p>Consulte pelo código ou QR Code.</p></div></article>
          <article><span>03</span><div><h3>Confira os resultados</h3><p>Fique por dentro dos sorteios.</p></div></article>
        </div>
      </section>

      <section className={styles.storeCallout}>
        <div><span className={styles.kicker}>Para estabelecimentos comerciais</span><h2>Sua loja pode ganhar destaque aqui.</h2><p>Faça parte de uma rede que aproxima lojas e consumidores.</p></div>
        <Link className={styles.bannerButton} href="/login">Entrar na plataforma <span aria-hidden="true">→</span></Link>
      </section>

      <footer className={styles.footer}>
        <BrandLogo className={styles.footerBrand} imageStyle={{ width: "145px", height: "auto" }} />
        <span>Benefícios para lojas e consumidores</span>
      </footer>
    </main>
  );
}
