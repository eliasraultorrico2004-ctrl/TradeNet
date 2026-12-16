/**
 * src/components/SafeText.tsx
 * Renderizado de contenido aportado por usuarios sin interpretar HTML. Los enlaces internos usan Router y los externos requieren revisar un diálogo con su destino.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { safeLinkParts } from "../lib/safe-links";
import type { TextPart } from "../lib/safe-links";
import { Dialog } from "./Ui";

/** Divide el contenido en texto y enlaces seguros. Los destinos externos se revisan antes de abrirlos en otra pestaña. */
export function SafeText({ children }: { children: string }) {
  const [destination, setDestination] = useState<TextPart | null>(null);
  return (
    <>
      {safeLinkParts(children, window.location.origin).map((part, index) =>
        !part.href ? (
          <span key={index}>{part.text}</span>
        ) : !part.external ? (
          <Link key={index} to={part.href}>
            {part.text}
          </Link>
        ) : (
          <a
            key={index}
            href={part.href}
            className="external-link"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            onClick={(event) => {
              event.preventDefault();
              setDestination(part);
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault();
                setDestination(part);
              }
            }}
          >
            {part.text}
            <span className="external-link-host"> ↗ {part.host}</span>
          </a>
        ),
      )}
      {destination &&
        createPortal(
          <Dialog
            title="Vas a salir de TradeNet"
            onClose={() => setDestination(null)}
          >
            <p>
              Este enlace abre un sitio externo. TradeNet no verifica su
              contenido.
            </p>
            <p className="external-destination">
              <strong>{destination.host}</strong>
            </p>
            <p className="external-destination-url">{destination.href}</p>
            {destination.insecure && (
              <p>Este enlace usa HTTP y no cifra la conexión.</p>
            )}
            <p>
              No compartas contraseñas ni códigos de verificación. Desconfía de
              solicitudes de pago o ingreso fuera de TradeNet.
            </p>
            <div className="safety-actions">
              <button
                className="button button-outline"
                onClick={() => setDestination(null)}
              >
                Quedarme en TradeNet
              </button>
              <a
                className="button button-dark"
                href={destination.href}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                Abrir sitio externo ↗
              </a>
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
