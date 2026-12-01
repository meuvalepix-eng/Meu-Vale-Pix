"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./homepage-showcase.module.css";

type CampaignSlide = {
  id: string;
  store: string;
  headline: string;
  description: string;
  image: string | null;
  href: string | null;
  eyebrow: string;
};

// Quando as imagens oficiais forem adicionadas à pasta public, informe os caminhos
// em image (por exemplo: /images/partners/campanha-01.webp).
const campaignSlides: CampaignSlide[] = [
  {
    id: "parceiro-01",
    store: "Sua loja pode aparecer aqui",
    headline: "Destaque sua loja para novos clientes",
    description: "Este espaço será reservado para a campanha de um estabelecimento participante.",
    image: null,
    href: null,
    eyebrow: "Vitrine de lojas parceiras",
  },
  {
    id: "parceiro-02",
    store: "Divulgue seus produtos e serviços",
    headline: "Sua próxima campanha pode estar aqui",
    description: "Apresente ofertas, novidades e benefícios para os consumidores da região.",
    image: null,
    href: null,
    eyebrow: "Publicidade dos participantes",
  },
  {
    id: "parceiro-03",
    store: "Faça parte do Meu Vale Pix",
    headline: "Mais visibilidade para o seu negócio",
    description: "Um espaço de divulgação pensado para aproximar lojas e consumidores.",
    image: null,
    href: null,
    eyebrow: "Participe do programa",
  },
];

const partnerSlots = [
  { id: "loja-01", title: "Espaço para loja participante" },
  { id: "loja-02", title: "Espaço para loja participante" },
  { id: "loja-03", title: "Espaço para loja participante" },
];

export function HomepageShowcase() {
  const [activeSlide, setActiveSlide] = useState(0);
  const slide = campaignSlides[activeSlide];

  useEffect(() => {
    if (campaignSlides.length < 2) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) return;
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % campaignSlides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  function moveSlide(direction: number) {
    setActiveSlide((current) => (current + direction + campaignSlides.length) % campaignSlides.length);
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.wordmark} href="/" aria-label="Meu Vale Pix — início">
          <span>Meu Vale <strong>Pix</strong></span>
          <small>BENEFÍCIOS • LOJAS • CONSUMIDORES</small>
        </Link>
        <Link className={styles.loginButton} href="/login">Entrar <span aria-hidden="true">→</span></Link>
      </header>

      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <span className={styles.kicker}>Uma rede de benefícios para todos</span>
          <h1 id="hero-title">Sua próxima compra pode trazer mais vantagens.</h1>
          <p>Descubra lojas participantes, aproveite as oportunidades e acompanhe seus cupons em um só lugar.</p>
          <Link className={styles.heroLink} href="/login">Acessar minha conta <span aria-hidden="true">→</span></Link>
        </div>
        <div className={styles.heroNote} aria-hidden="true">
          <span className={styles.heroNoteIcon}>%</span>
          <span>Vantagens que aproximam<br />lojas e consumidores</span>
        </div>
      </section>

      <section className={styles.campaignSection} aria-labelledby="campaign-title">
        <div className={styles.sectionHeading}>
          <div>
            <span className={styles.kicker}>Vitrine de parceiros</span>
            <h2 id="campaign-title">Lojas que fazem parte</h2>
          </div>
          <span className={styles.slideCount}>{String(activeSlide + 1).padStart(2, "0")} / {String(campaignSlides.length).padStart(2, "0")}</span>
        </div>

        <div className={styles.carousel} aria-roledescription="carrossel" aria-label="Campanhas das lojas participantes">
          <div className={styles.slide} key={slide.id}>
            {slide.image ? (
              <div className={styles.slideImage} style={{ backgroundImage: `url("${slide.image}")` }} role="img" aria-label={slide.store} />
            ) : (
              <div className={styles.imagePlaceholder}>
                <span className={styles.placeholderMark}>MV</span>
                <span>Imagem da campanha da loja</span>
                <small>Espaço reservado para arquivo enviado à pasta public</small>
              </div>
            )}
            <div className={styles.slideContent}>
              <span className={styles.slideEyebrow}>{slide.eyebrow}</span>
              <span className={styles.slideStore}>{slide.store}</span>
              <h3>{slide.headline}</h3>
              <p>{slide.description}</p>
              {slide.href ? <Link href={slide.href} className={styles.slideLink}>Conhecer loja <span aria-hidden="true">→</span></Link> : null}
            </div>
          </div>
          <button className={styles.carouselArrow} type="button" onClick={() => moveSlide(-1)} aria-label="Campanha anterior">‹</button>
          <button className={styles.carouselArrowNext} type="button" onClick={() => moveSlide(1)} aria-label="Próxima campanha">›</button>
          <div className={styles.dots} aria-label="Selecionar campanha">
            {campaignSlides.map((item, index) => (
              <button key={item.id} type="button" className={index === activeSlide ? styles.activeDot : styles.dot} onClick={() => setActiveSlide(index)} aria-label={`Mostrar campanha ${index + 1}`} aria-current={index === activeSlide ? "true" : undefined} />
            ))}
          </div>
        </div>
        <p className={styles.carouselHint}>As campanhas passam automaticamente. Use as setas para navegar.</p>
      </section>

      <section className={styles.partnersSection} aria-labelledby="partners-title">
        <div className={styles.sectionHeading}>
          <div>
            <span className={styles.kicker}>Comércio local em destaque</span>
            <h2 id="partners-title">Conheça nossos parceiros</h2>
          </div>
          <p>Um espaço para apresentar os estabelecimentos participantes.</p>
        </div>
        <div className={styles.partnerGrid}>
          {partnerSlots.map((partner, index) => (
            <article className={styles.partnerCard} key={partner.id}>
              <div className={styles.partnerImage}><span>Imagem da loja {index + 1}</span></div>
              <div className={styles.partnerCardText}><span>{partner.title}</span><small>Logomarca, foto e informações serão adicionadas aqui</small></div>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.howSection} aria-labelledby="how-title">
        <span className={styles.kicker}>Simples de participar</span>
        <h2 id="how-title">Benefícios que conectam</h2>
        <div className={styles.steps}>
          <article><span>01</span><h3>Compre em uma loja participante</h3><p>Faça uma compra elegível e receba seu cupom.</p></article>
          <article><span>02</span><h3>Acompanhe seu cupom</h3><p>Consulte as informações usando o código ou QR Code.</p></article>
          <article><span>03</span><h3>Fique de olho nos resultados</h3><p>Acompanhe os sorteios e as novidades da plataforma.</p></article>
        </div>
      </section>

      <section className={styles.storeCallout}>
        <div><span className={styles.kicker}>Para estabelecimentos comerciais</span><h2>Traga sua loja para o Meu Vale Pix.</h2><p>Participe de uma rede que aproxima seu negócio dos consumidores.</p></div>
        <Link href="/login" className={styles.calloutLink}>Conheça a plataforma <span aria-hidden="true">→</span></Link>
      </section>

      <footer className={styles.footer}>
        <span>Meu Vale Pix</span>
        <span>Benefícios para lojas e consumidores</span>
      </footer>
    </main>
  );
}
