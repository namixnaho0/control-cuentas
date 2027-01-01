import Image from "next/image";
import { Music2, TvMinimal, Video } from "lucide-react";

const brands: Record<string, { original: string; highlight: string; wordmark?: boolean }> = {
  netflix: { original: "#e50914", highlight: "#ff294b" },
  "disney-plus": { original: "#3457c5", highlight: "#528eff", wordmark: true },
  "prime-video": { original: "#1487ba", highlight: "#28d5f4", wordmark: true },
  "hbo-max": { original: "#7548c8", highlight: "#b554f6", wordmark: true },
  "paramount-plus": { original: "#1662bd", highlight: "#5d86ff" },
  crunchyroll: { original: "#e36716", highlight: "#ff810f" },
  vix: { original: "#dc541a", highlight: "#ff9c31" },
  spotify: { original: "#1b9a55", highlight: "#29cf6b" },
  youtube: { original: "#c72b35", highlight: "#ff3951" },
};

export function platformAccent(slug: string, color: string) {
  const brand = brands[slug];
  if (brand?.original === color.toLowerCase()) return brand.highlight;
  return slug === "iptv" && color.toLowerCase() === "#277e83" ? "#a879ef" : color;
}

export function PlatformLogo({ slug, icon }: { slug: string; icon?: string }) {
  const brand = Object.hasOwn(brands, slug) ? brands[slug] : undefined;
  const Fallback = icon === "music" ? Music2 : icon === "video" ? Video : TvMinimal;
  return brand
    ? <Image className={brand.wordmark ? "platform-wordmark" : "platform-logo"} src={`/plataformas/${slug}.svg`} width={brand.wordmark ? 35 : 29} height={29} alt="" unoptimized />
    : <Fallback className="platform-icon" size={23} aria-hidden="true" />;
}
