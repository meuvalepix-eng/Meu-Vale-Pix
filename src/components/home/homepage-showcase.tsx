"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./homepage-showcase.module.css";
import { BrandLogo } from "@/components/brand-logo";

type CampaignSlide = {
  id: string;
  store: string;
  headline: string;
  description: string;
  image: string;
  href: string | null;
  eyebrow: string;
  imageAlt: string;
};

// Fotos demonstrativas temporárias (Unsplash). Substitua cada URL por uma imagem
// oficial da loja quando houver uma campanha real cadastrada.
const campaignSlides: CampaignSlide[] = [
  {
    id: "demo-supermercado",
    store: "Exemplo demonstrativo · Supermercado",
    headline: "Sua loja pode ganhar destaque aqui.",
    description: "Este espaço será personalizado com a foto, a identidade e a campanha de uma loja participante.",
    image: "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1600&q=85",
    href: null,
    eyebrow: "Imagem ilustrativa · Não é parceiro cadastrado",
    imageAlt: "Setor de frutas e verduras de um supermercado",
  },
  {
    id: "demo-moda",
    store: "Exemplo demonstrativo · Moda",
    headline: "Mostre seus produtos para mais pessoas.",
    description: "Quando sua loja participar, esta área poderá divulgar seus produtos, novidades e campanhas.",
    image: "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=85",
    href: null,
    eyebrow: "Imagem ilustrativa · Não é parceiro cadastrado",
    imageAlt: "Pessoas escolhendo roupas em uma loja",
  },
  {
    id: "demo-eletronicos",
    store: "Exemplo demonstrativo · Eletrônicos",
    headline: "Uma vitrine para o seu negócio.",
    description: "A imagem e as informações serão trocadas pelos materiais oficiais do estabelecimento.",
    image: "https://images.unsplash.com/photo-1498049794561-7780e7231661?auto=format&fit=crop&w=1600&q=85",
    href: null,
    eyebrow: "Imagem ilustrativa · Não é parceiro cadastrado",
    imageAlt: "Produtos eletrônicos expostos em uma loja",
  },
  {
    id: "demo-farmacia",
    store: "Exemplo demonstrativo · Farmácia",
    headline: "Sua marca também pode aparecer por aqui.",
    description: "Um espaço de divulgação que será personalizado quando houver uma loja participante.",
    image: "https://images.unsplash.com/photo-1576602976047-174e57a47881?auto=format&fit=crop&w=1600&q=85",
    href: null,
    eyebrow: "Imagem ilustrativa · Não é parceiro cadastrado",
    imageAlt: "Prateleiras de produtos em uma farmácia",
  },
  {
    id: "demo-restaurante",
    store: "Exemplo demonstrativo · Restaurante",
    headline: "Aproxime seu estabelecimento dos consumidores.",
    description: "Use este espaço para apresentar seu ambiente, seus produtos e suas campanhas.",
    image: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=85",
    href: null,
    eyebrow: "Imagem ilustrativa · Não é parceiro cadastrado",
    imageAlt: "Ambiente interno de um restaurante",
  },
];

const partnerSlots = [
  { id: "demo-loja-01", title: "Exemplo ilustrativo · Mercado", image: campaignSlides[0].image, alt: campaignSlides[0].imageAlt },
  { id: "demo-loja-02", title: "Exemplo ilustrativo · Moda", image: campaignSlides[1].image, alt: campaignSlides[1].imageAlt },
  { id: "demo-loja-03", title: "Exemplo ilustrativo · Restaurante", image: campaignSlides[4].image, alt: campaignSlides[4].imageAlt },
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
        <BrandLogo className={styles.wordmark} imageClassName={styles.wordmarkImage} imageStyle={{ width: "clamp(150px, 42vw, 220px)", height: "auto" }} />
        <Link className={styles.loginButton} href="/login">Entrar <span aria-hidden="true">→</span></Link>
      </header>

      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <span className={styles.kicker}>Uma rede de benefícios para todos</span>
          <h1 id="hero-title">Sua próxima compra pode trazer mais vantagens.</h1>
          <p>Descubra lojas participantes, aproveite as oportunidades e acompanhe seus cupons em um só lugar.</p>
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
            <h2 id="campaign-title">Veja como a vitrine pode ficar</h2>
          </div>
          <span className={styles.slideCount}>{String(activeSlide + 1).padStart(2, "0")} / {String(campaignSlides.length).padStart(2, "0")}</span>
        </div>

        <div className={styles.carousel} aria-roledescription="carrossel" aria-label="Imagens demonstrativas de segmentos comerciais">
          <div className={styles.slide} key={slide.id}>
            <div className={styles.slideImage} style={{ backgroundImage: `url("${slide.image}")` }} role="img" aria-label={slide.imageAlt}>
              <span className={styles.demoImageTag}>Imagem demonstrativa</span>
              <span className={styles.brandStamp}><img src="/images/brand/favicon.png" alt="" /><strong>Meu Vale Pix</strong></span>
            </div>
            <div className={styles.slideContent}>
              <span className={styles.slideEyebrow}>{slide.eyebrow}</span>
              <span className={styles.slideStore}>{slide.store}</span>
              <h3>{slide.headline}</h3>
              <p>{slide.description}</p>
            </div>
          </div>
          <button className={styles.carouselArrow} type="button" onClick={() => moveSlide(-1)} aria-label="Campanha anterior">‹</button>
          <button className={styles.carouselArrowNext} type="button" onClick={() => moveSlide(1)} aria-label="Próxima campanha">›</button>
          <div className={styles.dots} aria-label="Selecionar campanha">
            {campaignSlides.map((item, index) => (
              <button key={item.id} type="button" className={index === activeSlide ? styles.activeDot : styles.dot} onClick={() => setActiveSlide(index)} aria-label={`Mostrar campanha demonstrativa ${index + 1}`} aria-current={index === activeSlide ? "true" : undefined} />
            ))}
          </div>
        </div>
        <p className={styles.carouselHint}>Fotos ilustrativas para apresentação. Não representam lojas parceiras cadastradas. As imagens serão substituídas pelas oficiais.</p>
      </section>

      <section className={styles.partnersSection} aria-labelledby="partners-title">
        <div className={styles.sectionHeading}>
          <div>
            <span className={styles.kicker}>Comércio local em destaque</span>
            <h2 id="partners-title">Exemplos de segmentos comerciais</h2>
          </div>
          <p>Imagens de demonstração enquanto as lojas participantes são cadastradas.</p>
        </div>
        <div className={styles.partnerGrid}>
          {partnerSlots.map((partner) => (
            <article className={styles.partnerCard} key={partner.id}>
              <div className={styles.partnerImage} style={{ backgroundImage: `url("${partner.image}")` }} role="img" aria-label={partner.alt}>
                <span className={styles.partnerDemoTag}>Imagem demonstrativa</span>
                <span className={styles.partnerBrandStamp}><img src="/images/brand/favicon.png" alt="" /><strong>Meu Vale Pix</strong></span>
              </div>
              <div className={styles.partnerCardText}><span>{partner.title}</span><small>Foto ilustrativa — não representa um estabelecimento parceiro.</small></div>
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
      </section>

      <footer className={styles.footer}>
        <BrandLogo className={styles.footerBrand} imageStyle={{ width: "150px", height: "auto" }} />
        <span>Benefícios para lojas e consumidores</span>
      </footer>
    </main>
  );
}
