/**
 * src/pages/NotFoundPage.tsx
 * Ruta de recuperación para direcciones desconocidas. Permite volver al inicio o al catálogo sin dejar al usuario en una pantalla vacía.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { Link } from "react-router";
import { Icon } from "../components/Icon";

/** Ofrece una salida a inicio o catálogo desde una ruta inexistente. */
export function NotFoundPage() {
  return (
    <div className="container inner-page">
      <p className="eyebrow">404 · PÁGINA NO ENCONTRADA</p>
      <h1>Por aquí todavía no hay nada.</h1>
      <p className="page-description">
        La dirección no existe o la página cambió de lugar.
      </p>
      <Link className="button button-dark" to="/">
        Volver al inicio <Icon name="arrow" size={18} />
      </Link>
    </div>
  );
}
