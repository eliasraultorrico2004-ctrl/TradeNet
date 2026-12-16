/**
 * src/components/Social.tsx
 * Acciones de favoritos y contacto. Bloquea clics concurrentes, recupera errores y deriva la identidad y participantes del servidor.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../app/useAuth";
import {
  refreshFavorites,
  socialService,
  useFavoriteSet,
  useSocialQuery,
} from "../app/useSocial";
import { socialError } from "../lib/supabase/social";
import { Icon } from "./Icon";
import { Notice } from "./Ui";
import { BlockControl } from "./Safety";
import { safetyService } from "../app/useSafety";

/** Guarda o elimina el favorito de forma explícita, serializa clics y comunica invalidación a otras vistas. */
export function FavoriteControl({
  id,
  saved,
  loading = false,
  compact = false,
  onSaved,
}: {
  id: string;
  saved: boolean;
  loading?: boolean;
  compact?: boolean;
  onSaved?: () => void;
}) {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  // El ref bloquea un segundo clic incluso antes de que React pinte disabled={busy}.
  const label = saved ? "Quitar de favoritos" : "Guardar en favoritos";
  const className = compact
    ? `favorite-button ${saved ? "is-saved" : ""}`
    : "button button-outline full-width";
  if (!session)
    return (
      <div className={compact ? "favorite-action" : "social-action"}>
        <Link
          className={className}
          aria-label={label}
          to={`/ingresar?continuar=${encodeURIComponent(`/productos/${id}`)}`}
        >
          <Icon name="heart" size={19} />
          {!compact && label}
        </Link>
      </div>
    );
  return (
    <div className={compact ? "favorite-action" : "social-action"}>
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-pressed={saved}
        disabled={loading || busy}
        onClick={async () => {
          if (lock.current) return;
          lock.current = true;
          setBusy(true);
          setError("");
          try {
            await socialService().favorite(id, !saved);
            refreshFavorites();
            onSaved?.();
          } catch (cause) {
            setError(socialError(cause));
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        <Icon name="heart" size={19} />
        {!compact && (busy ? "Guardando…" : label)}
      </button>
      {error && (
        <span className="favorite-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Comprueba contacto y muestra favoritos o conversación según disponibilidad y relación con el vendedor. */
export function ProductSocial({
  id,
  own,
  available,
  sellerId,
}: {
  id: string;
  own: boolean;
  available: boolean;
  sellerId: string;
}) {
  const { session } = useAuth();
  const favorites = useFavoriteSet([id]);
  const contact = useSocialQuery(
    `contact:${sellerId}`,
    () => safetyService().contact(sellerId),
    5000,
  );
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  return (
    <div className="product-social">
      {session && !own && contact.data === false && (
        <Notice>El contacto con esta cuenta no está disponible.</Notice>
      )}
      {session && !own && contact.error && (
        <Notice error>
          No pudimos comprobar si puedes contactar a esta cuenta.{" "}
          <button className="subtle-button" onClick={contact.reload}>
            Reintentar
          </button>
        </Notice>
      )}
      {available && (
        <>
          {!own &&
            (session ? (
              <button
                type="button"
                disabled={busy || contact.data !== true}
                className="button button-dark full-width"
                onClick={async () => {
                  if (lock.current) return;
                  lock.current = true;
                  setBusy(true);
                  setError("");
                  try {
                    const conversation =
                      await socialService().startConversation(id);
                    navigate(`/mensajes/${conversation}`);
                  } catch (cause) {
                    setError(socialError(cause));
                  } finally {
                    lock.current = false;
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Abriendo conversación…" : "Contactar al vendedor"}
              </button>
            ) : (
              <Link
                className="button button-dark full-width"
                to={`/ingresar?continuar=${encodeURIComponent(`/productos/${id}`)}`}
              >
                Contactar al vendedor
              </Link>
            ))}
          <FavoriteControl
            key={session?.user.id ?? "visitor"}
            id={id}
            saved={favorites.data?.includes(id) ?? false}
            loading={!!session && !favorites.data}
          />
          {session && favorites.error && (
            <Notice error>
              {favorites.error}{" "}
              <button className="subtle-button" onClick={favorites.reload}>
                Reintentar
              </button>
            </Notice>
          )}
        </>
      )}
      {error && <Notice error>{error}</Notice>}
      {/* El bloqueo sigue accesible, después de contactar o guardar el producto. */}
      {session && !own && (
        <BlockControl id={sellerId} onChange={contact.reload} />
      )}
      {!available && (
        <p className="contact-note">
          Esta publicación no admite nuevas conversaciones. Puedes continuar las
          anteriores desde{" "}
          <Link className="text-link" to="/mensajes">
            Mensajes
          </Link>
          .
        </p>
      )}
    </div>
  );
}
