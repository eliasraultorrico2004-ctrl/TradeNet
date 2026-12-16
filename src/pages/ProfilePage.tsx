/**
 * src/pages/ProfilePage.tsx
 * Perfil público del vendedor y editor de la cuenta actual. El correo solo aparece en la sección privada; las fotos usan URLs temporales.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { useAuth } from "../app/useAuth";
import { useAvatarUrl, useRemoteProfile } from "../app/useRemoteProfile";
import { createProfileService, isProfileId } from "../lib/supabase/profiles";
import type { RemoteProfile } from "../lib/supabase/profiles";
import { getSupabase } from "../lib/supabase/client";
import { validateName } from "../lib/supabase/auth-helpers";
import { readImage } from "../lib/images";
import { Avatar, EmptyState, Notice, PageHeading } from "../components/Ui";
import { productService, useProductResource } from "../app/useProducts";
import { BlockControl } from "../components/Safety";
import { ImageUploadError } from "../lib/supabase/image-upload";
import {
  CatalogEmpty,
  ListingGrid,
  Pagination,
  ResourceState,
} from "../components/Listing";

/** Valida el perfil solicitado y organiza su carga pública. */
export function PublicProfilePage() {
  const { id = "" } = useParams();
  if (!isProfileId(id))
    return (
      <div className="container inner-page">
        <EmptyState
          title="No encontramos este perfil"
          headingLevel={1}
          description="Revisa el enlace del vendedor e intenta de nuevo."
        />
      </div>
    );
  return <RealPublicProfile id={id} key={id} />;
}

/** Solicita las publicaciones activas del vendedor con paginación real. */
function SellerCatalog({ id }: { id: string }) {
  const [params, setParams] = useSearchParams();
  const listings = useProductResource(`seller:${id}:${params}`, () =>
    productService().catalog(params, id),
  );
  const pageCount = Math.max(1, Math.ceil((listings.data?.count ?? 0) / 20));
  if (listings.data && listings.data.page > pageCount) {
    const next = new URLSearchParams(params);
    next.set("pagina", String(pageCount));
    return <Navigate replace to={`/usuarios/${id}?${next}`} />;
  }
  return (
    <>
      <div className="section-heading">
        <h2>Sus publicaciones activas</h2>
        <span className="helper-text">
          {listings.data?.count ?? "…"} disponibles
        </span>
      </div>
      <ResourceState {...listings} />
      {listings.data &&
        (listings.data.products.length ? (
          <ListingGrid products={listings.data.products} />
        ) : (
          <CatalogEmpty />
        ))}
      <Pagination
        page={listings.data?.page ?? 1}
        count={listings.data?.count ?? 0}
        change={(page) => {
          const next = new URLSearchParams(params);
          next.set("pagina", String(page));
          setParams(next);
        }}
      />
    </>
  );
}

/** Presenta los datos públicos y los controles de contacto o bloqueo autorizados. */
function RealPublicProfile({ id }: { id: string }) {
  const { profile, loading, error, reload } = useRemoteProfile(id);
  const avatar = useAvatarUrl(profile?.avatar_path);
  return (
    <div className="container inner-page">
      {loading ? (
        <Notice>Cargando perfil…</Notice>
      ) : error ? (
        <Notice error>
          {error}{" "}
          <button className="subtle-button" onClick={reload}>
            Volver a intentar
          </button>
        </Notice>
      ) : profile ? (
        <>
          <div className="public-profile-heading">
            <Avatar name={profile.display_name} src={avatar} large />
            <div>
              <p className="eyebrow">CONOCE A LA COMUNIDAD</p>
              <h1>{profile.display_name}</h1>
              <p className="helper-text">
                En TradeNet desde{" "}
                {new Intl.DateTimeFormat("es-BO", {
                  month: "long",
                  year: "numeric",
                }).format(new Date(profile.created_at))}
              </p>
            </div>
          </div>
          <SellerCatalog id={id} />
          <BlockControl id={id} />
        </>
      ) : (
        <EmptyState
          headingLevel={1}
          title="No encontramos este perfil"
          description="El perfil no está disponible. Revisa el enlace e intenta de nuevo."
        />
      )}
    </div>
  );
}

/** Carga el perfil de la cuenta actual y monta su formulario de edición. */
export function MyProfilePage() {
  const { session } = useAuth();
  const { profile, loading, error, reload } = useRemoteProfile(
    session?.user.id,
  );
  if (loading && !profile) return <Notice>Cargando tu perfil…</Notice>;
  if (!profile)
    return (
      <Notice error>
        {error || "No se encontró el perfil de tu cuenta."}{" "}
        <button className="subtle-button" onClick={reload}>
          Volver a intentar
        </button>
      </Notice>
    );
  return (
    <>
      {error && (
        <Notice error>
          {error}{" "}
          <button className="subtle-button" onClick={reload}>
            Volver a intentar
          </button>
        </Notice>
      )}
      <ProfileEditor key={profile.id} profile={profile} />
    </>
  );
}

/** Mantiene el borrador de nombre/avatar, previsualiza cambios y actualiza la revisión compartida tras guardarlos. */
function ProfileEditor({ profile }: { profile: RemoteProfile }) {
  const auth = useAuth();
  const [avatar, setAvatar] = useState<File | null | undefined>(undefined);
  const [preview, setPreview] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(profile.display_name);
  const [saved, setSaved] = useState(profile);
  const [savedAvatarOverride, setSavedAvatarOverride] = useState<string | null>(
    null,
  );
  const savedAvatar = useAvatarUrl(saved.avatar_path);
  const image =
    avatar === null
      ? ""
      : avatar
        ? preview
        : (savedAvatarOverride ?? savedAvatar);

  /** Guarda la edición del perfil, informa si queda limpieza de archivos pendiente y actualiza la identidad visible. */
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || reading) return;
    try {
      validateName(name);
    } catch (cause) {
      setError(true);
      setFeedback((cause as Error).message);
      return;
    }
    setSaving(true);
    setFeedback("");
    try {
      const result = await createProfileService(getSupabase()).save(
        name,
        avatar,
      );
      setSaved(result.profile);
      setName(result.profile.display_name);
      setSavedAvatarOverride(avatar === null ? "" : avatar ? preview : null);
      setAvatar(undefined);
      setError(false);
      setFeedback(
        result.cleanupPending
          ? "Perfil guardado. La imagen anterior quedó pendiente de limpieza en el almacenamiento."
          : "Perfil guardado. Tus cambios ya están disponibles en tu perfil público.",
      );
      auth.refreshProfile();
    } catch (cause) {
      setError(true);
      setFeedback(
        cause instanceof ImageUploadError
          ? cause.message
          : "No pudimos guardar tu perfil. Revisa tu conexión y que tu correo esté confirmado. Conservamos tus cambios para que vuelvas a intentar.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeading
        title="Un perfil, muchas oportunidades."
        description="Así te verá la comunidad al encontrar tus publicaciones."
      />
      <form className="panel stack-form" onSubmit={save} aria-busy={saving}>
        <fieldset className="auth-fields" disabled={saving || reading}>
          <div className="profile-avatar-editor">
            <Avatar name={name} src={image} large />
            <div>
              <label className="button button-outline button-small file-label">
                {reading ? "Leyendo imagen…" : "Cambiar imagen"}
                <input
                  className="sr-only"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Cambiar imagen de perfil"
                  onChange={async (event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (!file) return;
                    setReading(true);
                    try {
                      const data = await readImage(file);
                      setPreview(data);
                      setAvatar(file);
                      setFeedback("");
                    } catch (cause) {
                      setError(true);
                      setFeedback(
                        cause instanceof Error
                          ? cause.message
                          : "No pudimos leer la imagen.",
                      );
                    } finally {
                      setReading(false);
                    }
                  }}
                />
              </label>
              <p className="helper-text">JPEG, PNG o WebP · Máximo 5 MB</p>
              {(image || saved.avatar_path) && avatar !== null && (
                <button
                  type="button"
                  className="subtle-button"
                  onClick={() => {
                    setAvatar(null);
                    setFeedback("");
                  }}
                >
                  Quitar imagen
                </button>
              )}
            </div>
          </div>
          <div className="field">
            <label htmlFor="profile-name">Nombre visible</label>
            <input
              id="profile-name"
              name="name"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="nickname"
            />
            <small>Aparece en tu perfil y tus publicaciones.</small>
          </div>
          <div className="field">
            <label htmlFor="profile-email">Correo de tu cuenta</label>
            <input
              id="profile-email"
              type="email"
              value={auth.session?.user.email ?? ""}
              readOnly
            />
            <small>
              Privado · Correo confirmado. El cambio de correo no está
              disponible en esta fase.
            </small>
          </div>
          <div className="privacy-note">
            <strong>Tu privacidad primero.</strong>
            <p>
              Tu perfil público muestra tu nombre, imagen y fecha de
              incorporación. Tu correo y tus conversaciones son privados.
            </p>
          </div>
          <div className="form-actions">
            <Link className="text-link" to={`/usuarios/${profile.id}`}>
              Ver mi perfil público ↗
            </Link>
            <button className="button button-dark" disabled={reading || saving}>
              {saving ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </fieldset>
        {feedback && <Notice error={error}>{feedback}</Notice>}
      </form>
      <div className="account-security">
        <Link
          className="text-link"
          to="/actualizar-contrasena"
          onClick={auth.clearCallbackError}
        >
          Cambiar contraseña
        </Link>
      </div>
    </>
  );
}
