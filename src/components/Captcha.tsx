/**
 * src/components/Captcha.tsx
 * Integración del widget Turnstile. Carga su script una sola vez y entrega o invalida el token que Auth comprueba en el servidor.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect, useRef, useState } from "react";
import { Notice } from "./Ui";

type Turnstile = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}
export const captchaSiteKey =
  import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? "";
let script: Promise<void> | undefined;
/** Comparte la promesa de carga del script para evitar inyectarlo varias veces en la misma página. */
function loadTurnstile() {
  script ??= new Promise<void>((resolve, reject) => {
    if (window.turnstile) return resolve();
    const element = document.createElement("script");
    element.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    element.async = true;
    element.onload = () => resolve();
    element.onerror = () => {
      element.remove();
      script = undefined;
      reject(new Error("captcha"));
    };
    document.head.append(element);
  });
  return script;
}
/** Monta el widget, comunica su token y lo invalida al expirar o desmontarse. */
export function Captcha({
  onToken,
  revision,
}: {
  onToken: (token: string) => void;
  revision: number;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  callback.current = onToken;
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!captchaSiteKey) return;
    let active = true;
    let widget: string | undefined;
    setError(false);
    callback.current("");
    void loadTurnstile()
      .then(() => {
        if (!active || !container.current || !window.turnstile) return;
        widget = window.turnstile.render(container.current, {
          sitekey: captchaSiteKey,
          language: "es",
          size: "flexible",
          /** Entrega el token emitido por Turnstile al formulario propietario del widget. */
          callback: (token: string) => {
            if (active) callback.current(token);
          },
          "expired-callback": () => {
            if (active) callback.current("");
          },
          "error-callback": () => {
            if (active) {
              callback.current("");
              setError(true);
            }
          },
        });
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      if (widget) window.turnstile?.remove(widget);
    };
  }, [revision]);
  if (!captchaSiteKey) return null;
  return (
    <>
      <div ref={container} className="captcha-widget" />
      {error && (
        <Notice error>
          No se pudo cargar la verificación. Revisa tu conexión y vuelve a abrir
          esta pantalla.
        </Notice>
      )}
    </>
  );
}
