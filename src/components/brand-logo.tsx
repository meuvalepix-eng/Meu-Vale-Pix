import Link from "next/link";

type BrandLogoProps = {
  className?: string;
  imageClassName?: string;
  imageStyle?: React.CSSProperties;
  label?: string;
};

/** Wordmark textual da Plataforma Meu Vale Pix. */
export function BrandLogo({
  className = "",
  label = "Meu Vale Pix — página inicial",
}: BrandLogoProps) {
  return <Link href="/" className={className} aria-label={label}>MEU VALE PIX</Link>;
}
