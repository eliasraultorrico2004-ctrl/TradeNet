import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router";
import { usePreview } from "../app/usePreview";
import { useAuth } from "../app/useAuth";
import { useAvatarUrl, useRemoteProfile } from "../app/useRemoteProfile";
import { createProfileService, isProfileId } from "../lib/supabase/profiles";
import type { RemoteProfile } from "../lib/supabase/profiles";
import { getSupabase } from "../lib/supabase/client";
import { validateName } from "../lib/supabase/auth-helpers";
import { isAvailable } from "../lib/catalog";
import { readImage } from "../lib/images";
import {
  Avatar,
  DataState,
  EmptyState,
  Notice,
  PageHeading,
} from "../components/Ui";
import { ProductCard } from "../components/ProductCard";

export function PublicProfilePage() {
  const { id = "" } = useParams();
  return isProfileId(id) ? (
    <RealPublicProfile id={id} key={id} />
  ) : (
    <DemoPublicProfile id={id} />
  );
}

function DemoPublicProfile({ id }: { id: string }) {
  const { getProfile, products } = usePreview();
  const seller = getProfile(id);
  if (!seller)
    return (
      <div className="container inner-page">
        <EmptyState
          title="No encontramos este perfil"
          headingLevel={1}
          description="El enlace no corresponde a un perfil disponible."
          action={
            <Link className="button button-dark" to="/explorar">
              Volver al catálogo
            </Link>
          }
        />
      </div>
    );
  const listings = products.filter(
    (item) => item.sellerId === seller.id && isAvailable(item),
  );
  return (
    <div className="container inner-page">
      <DataState>
        <div className="public-profile-heading">
          <Avatar name={seller.name} src={seller.avatar} large />
          <div>
            <p className="eyebrow">CONOCE A LA COMUNIDAD</p>
            <h1>{seller.name}</h1>
            <p className="helper-text">
              En TradeNet desde{" "}
              {new Intl.DateTimeFormat("es-BO", {
                month: "long",
                year: "numeric",
              }).format(new Date(`${seller.joined}T12:00:00`))}
            </p>
          </div>
          <span className="pill">Perfil de ejemplo</span>
        </div>
        <div className="section-heading">
          <h2>Sus publicaciones de ejemplo</h2>
          <span className="helper-text">{listings.length} disponibles</span>
        </div>
        {listings.length ? (
          <div className="product-grid">
            {listings.map((product) => (
              <ProductCard product={product} key={product.id} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="Todavía no tiene publicaciones activas"
            description="Los próximos productos de este vendedor aparecerán aquí."
          />
        )}
      </DataState>
    </div>
  );
}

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
          <Notice>
            Las publicaciones de cuentas reales estarán disponibles al conectar
            el catálogo en la siguiente fase.
          </Notice>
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
    } catch {
      setError(true);
      setFeedback(
        "No pudimos guardar tu perfil. Revisa tu conexión y que tu correo esté confirmado. Conservamos tus cambios para que vuelvas a intentar.",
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
