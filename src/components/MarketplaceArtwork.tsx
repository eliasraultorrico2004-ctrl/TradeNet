/**
 * src/components/MarketplaceArtwork.tsx
 * Ilustración editorial del inicio hecha con SVG y CSS. Es decorativa y está fuera del árbol accesible; no representa publicaciones disponibles.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { Icon } from "./Icon";

/** Ilustración editorial propia: representa categorías, sin simular anuncios en venta. */
export function MarketplaceArtwork() {
  return (
    <div className="marketplace-artwork" aria-hidden="true">
      <div className="artwork-caption">
        <span>BUENAS COSAS.</span>
        <span>NUEVAS HISTORIAS.</span>
      </div>
      <div className="artwork-chair">
        <svg viewBox="0 0 320 340" fill="none">
          <ellipse
            cx="162"
            cy="309"
            rx="106"
            ry="11"
            fill="#244e3e"
            opacity=".12"
          />
          <path
            d="m105 235-17 73m133-73 18 73"
            stroke="#715237"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M85 197c-13-36-11-85-5-123 4-26 26-40 51-40h54c30 0 50 17 54 45l7 91-22 68H101z"
            fill="#d5dfaa"
          />
          <path d="M95 201h129v39H95z" fill="#a6b77e" />
          <path
            d="M63 170c-2-14 19-21 27-8l24 43h92l24-43c8-13 29-6 27 8l-10 53c-2 14-12 22-26 22H99c-14 0-24-8-26-22z"
            fill="#b7c88c"
          />
          <path d="M125 56v137m66-137v137" stroke="#c1ce96" strokeWidth="3" />
        </svg>
        <span>Para darle vida a tu espacio.</span>
      </div>
      <div className="artwork-camera">
        <svg viewBox="0 0 230 160" fill="none">
          <rect x="24" y="47" width="184" height="98" rx="15" fill="#263e35" />
          <path d="m66 47 14-22h54l15 22" fill="#3e5649" />
          <path d="M24 77h184v42H24z" fill="#526454" />
          <circle cx="119" cy="96" r="45" fill="#1c3029" />
          <circle cx="119" cy="96" r="32" fill="#809583" />
          <circle cx="119" cy="96" r="24" fill="#223d35" />
          <circle cx="111" cy="88" r="9" fill="#a8c4af" opacity=".6" />
          <rect x="164" y="56" width="26" height="13" rx="3" fill="#dce4cb" />
        </svg>
        <span>Para capturar lo que viene.</span>
      </div>
      <div className="artwork-note">
        <Icon name="heart" size={20} />
        <span>
          Lo que buscas
          <br />
          <strong>puede estar más cerca.</strong>
        </span>
      </div>
      <div className="artwork-seal">
        DE MANO
        <br />
        <strong>EN MANO</strong>
      </div>
    </div>
  );
}
