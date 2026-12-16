/**
 * src/pages/AuthPage.tsx
 * Pantallas de ingreso, registro, recuperación y confirmación. Conservan el destino interno y coordinan validaciones, CAPTCHA y respuestas de Auth.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../app/useAuth";
import { getSupabase } from "../lib/supabase/client";
import { createAccountService } from "../lib/supabase/accounts";
import {
  authErrorMessage,
  safeDestination,
  validateName,
} from "../lib/supabase/auth-helpers";
import { Icon } from "../components/Icon";
import { Notice } from "../components/Ui";
import { Captcha, captchaSiteKey } from "../components/Captcha";

type AuthKind = "login" | "register" | "recover" | "password";
const copy = {
  login: {
    title: "Qué bueno verte de nuevo.",
    intro: "Entra y sigue encontrando nuevas oportunidades.",
    button: "Ingresar",
  },
  register: {
    title: "Tu próximo hallazgo empieza aquí.",
    intro: "Un espacio para comprar, vender y conectar en Bolivia.",
    button: "Crear cuenta",
  },
  recover: {
    title: "Volvamos a conectar.",
    intro: "Ingresa tu correo para recuperar el acceso a tu cuenta.",
    button: "Solicitar recuperación",
  },
  password: {
    title: "Un nuevo comienzo.",
    intro: "Elige una contraseña para volver a tu cuenta.",
    button: "Actualizar contraseña",
  },
};

/** Selecciona el formulario de Auth, valida entradas y conserva el retorno interno después del ingreso. */
export function AuthPage({ kind }: { kind: AuthKind }) {
  const auth = useAuth();
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaRevision, setCaptchaRevision] = useState(0);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const text = copy[kind];
  const next = safeDestination(params.get("continuar"));
  const suffix = `?continuar=${encodeURIComponent(next)}`;
  const isPassword = kind === "password";
  const sessionReady = auth.status === "ready";
  const passwordAllowed = !!auth.session && sessionReady && !auth.callbackError;

  /** Valida el formulario de la variante activa y coordina CAPTCHA, operación Auth y retorno seguro. */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !auth.configured || !sessionReady) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const resend =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "resend";
    const emailInput = form.elements.namedItem(
      "email",
    ) as HTMLInputElement | null;
    if (resend && !emailInput?.reportValidity()) return;
    const password = String(fields.get("password") ?? "");
    if (
      !resend &&
      (kind === "register" || isPassword) &&
      password !== fields.get("confirm")
    ) {
      setError(true);
      setNotice("Las contraseñas no coinciden. Revisa ambos campos.");
      return;
    }
    if (!resend && kind === "register") {
      try {
        validateName(String(fields.get("name") ?? ""));
      } catch (cause) {
        setError(true);
        setNotice((cause as Error).message);
        return;
      }
    }
    if (isPassword && !passwordAllowed) return;
    if (!isPassword && captchaSiteKey && !captchaToken) {
      setError(true);
      setNotice("Completa la verificación de seguridad antes de continuar.");
      return;
    }
    setBusy(true);
    setNotice("");
    setError(false);
    try {
      const accounts = createAccountService(getSupabase());
      const email = String(fields.get("email") ?? "");
      if (resend) {
        await accounts.resendConfirmation(
          email,
          window.location.origin,
          next,
          captchaToken || undefined,
        );
        setNotice(
          "Si tu cuenta necesita confirmación, recibirás un nuevo enlace. Revisa también la carpeta de correo no deseado.",
        );
      } else if (kind === "register") {
        const data = await accounts.register(
          email,
          password,
          String(fields.get("name")),
          window.location.origin,
          next,
          captchaToken || undefined,
        );
        if (data.session) navigate(next, { replace: true });
        else {
          setSent(true);
          setNotice(
            "Revisa tu correo para confirmar la cuenta. Si ya tienes una, puedes ingresar o recuperar tu acceso.",
          );
        }
      } else if (kind === "login") {
        await accounts.login(email, password, captchaToken || undefined);
        auth.clearCallbackError();
        navigate(next, { replace: true });
      } else if (kind === "recover") {
        await accounts.recover(
          email,
          window.location.origin,
          captchaToken || undefined,
        );
        setSent(true);
        setNotice(
          "Si existe una cuenta con ese correo, recibirás un enlace para elegir una nueva contraseña. Revisa también el correo no deseado.",
        );
      } else {
        await accounts.updatePassword(password);
        auth.finishRecovery();
        setSent(true);
        setNotice("Contraseña actualizada. Ya puedes volver a tu perfil.");
      }
      if (!resend)
        for (const name of ["password", "confirm"]) {
          const input = form.elements.namedItem(name);
          if (input instanceof HTMLInputElement) input.value = "";
        }
    } catch (cause) {
      setError(true);
      setNotice(authErrorMessage(cause));
    } finally {
      setCaptchaToken("");
      setCaptchaRevision((value) => value + 1);
      setBusy(false);
    }
  }

  return (
    <div className="container auth-layout">
      <aside className="auth-story">
        <p className="eyebrow">DE MANO EN MANO</p>
        <h2>
          Algo para ti.
          <br />
          Una oportunidad
          <br />
          <em>para alguien más.</em>
        </h2>
        <div className="auth-illustration" aria-hidden="true">
          <Icon name="bag" size={105} />
          <span>
            Un nuevo lugar
            <br />
            para conectar ↗
          </span>
        </div>
        <p>
          Productos nuevos y usados.
          <br />
          Personas que están más cerca de lo que crees.
        </p>
      </aside>
      <section className="auth-panel">
        <p className="eyebrow">TU CUENTA TRADENET</p>
        <h1>{text.title}</h1>
        <p className="page-description">{text.intro}</p>
        {!auth.configured && <Notice error>{auth.error}</Notice>}
        {auth.status === "loading" && <Notice>Comprobando tu sesión…</Notice>}
        {auth.configured && auth.status === "error" && (
          <Notice error>
            {auth.error}{" "}
            <button
              className="subtle-button"
              onClick={() => window.location.reload()}
            >
              Volver a intentar
            </button>
          </Notice>
        )}
        {auth.callbackError && <Notice error>{auth.callbackError}</Notice>}
        {isPassword && sessionReady && !passwordAllowed ? (
          <Notice error>
            Abre el enlace de recuperación que recibiste por correo. Si venció,{" "}
            <Link to="/recuperar-acceso">solicita uno nuevo</Link>.
          </Notice>
        ) : null}
        {!isPassword && auth.session && (
          <Notice>
            Ya tienes una sesión abierta.{" "}
            <Link to="/mi-perfil">Ir a mi perfil</Link> o ciérrala desde el menú
            para ingresar con otra cuenta.
          </Notice>
        )}
        {(!isPassword || passwordAllowed) && !sent && (
          <form className="stack-form" onSubmit={submit} aria-busy={busy}>
            <fieldset
              className="auth-fields"
              disabled={
                busy ||
                !auth.configured ||
                !sessionReady ||
                (!isPassword && !!auth.session?.user.email_confirmed_at)
              }
            >
              {kind === "register" && (
                <div className="field">
                  <label htmlFor="auth-name">Nombre visible</label>
                  <input
                    id="auth-name"
                    name="name"
                    required
                    minLength={2}
                    maxLength={60}
                    autoComplete="nickname"
                    placeholder="Cómo te verá la comunidad"
                  />
                </div>
              )}
              {!isPassword && (
                <div className="field">
                  <label htmlFor="auth-email">Correo electrónico</label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    placeholder="ejemplo@correo.com"
                  />
                </div>
              )}
              {kind !== "recover" && (
                <>
                  <div className="field">
                    <label htmlFor="auth-password">
                      {isPassword ? "Nueva contraseña" : "Contraseña"}
                    </label>
                    <div className="password-field">
                      <input
                        id="auth-password"
                        name="password"
                        type={visible ? "text" : "password"}
                        required
                        minLength={kind === "login" ? 1 : 8}
                        maxLength={128}
                        autoComplete={
                          kind === "login" ? "current-password" : "new-password"
                        }
                        aria-describedby={
                          kind === "login" ? undefined : "password-hint"
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setVisible(!visible)}
                        aria-pressed={visible}
                      >
                        {visible ? "Ocultar" : "Mostrar"}
                      </button>
                    </div>
                    {kind !== "login" && (
                      <small id="password-hint">
                        Usa al menos 8 caracteres. Combina letras, números y
                        símbolos.
                      </small>
                    )}
                  </div>
                  {(kind === "register" || isPassword) && (
                    <div className="field">
                      <label htmlFor="auth-confirm">Repetir contraseña</label>
                      <input
                        id="auth-confirm"
                        name="confirm"
                        type={visible ? "text" : "password"}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                      />
                    </div>
                  )}
                </>
              )}
              {kind === "login" && (
                <Link
                  className="text-link auth-recovery"
                  to="/recuperar-acceso"
                >
                  Olvidé mi contraseña
                </Link>
              )}
              {!isPassword && (
                <Captcha onToken={setCaptchaToken} revision={captchaRevision} />
              )}
              <button
                className="button button-dark full-width"
                type="submit"
                disabled={!isPassword && !!captchaSiteKey && !captchaToken}
              >
                {busy ? "Procesando…" : text.button}
                <Icon name="arrow" size={18} />
              </button>
              {(kind === "login" || kind === "register") && (
                <button
                  className="subtle-button"
                  name="action"
                  value="resend"
                  type="submit"
                  formNoValidate
                >
                  Reenviar confirmación de correo
                </button>
              )}
            </fieldset>
          </form>
        )}
        {notice && <Notice error={error}>{notice}</Notice>}
        {sent && (
          <div className="auth-links">
            {isPassword ? (
              <Link className="button button-dark" to="/mi-perfil">
                Ir a mi perfil
              </Link>
            ) : (
              <button
                className="subtle-button"
                onClick={() => {
                  setSent(false);
                  setNotice("");
                }}
              >
                Usar otro correo o volver a intentar
              </button>
            )}
          </div>
        )}
        <div className="auth-links">
          {kind === "login" ? (
            <p>
              ¿Primera vez aquí?{" "}
              <Link to={`/registro${suffix}`}>Crear una cuenta</Link>
            </p>
          ) : (
            <Link to={`/ingresar${suffix}`}>Volver a ingresar</Link>
          )}
        </div>
      </section>
    </div>
  );
}

/** Presenta confirmación o error del enlace de correo y ofrece el siguiente paso para entrar. */
export function ConfirmationPage() {
  const auth = useAuth();
  const [params] = useSearchParams();
  if (
    !auth.callbackError &&
    auth.status === "ready" &&
    auth.session?.user.email_confirmed_at
  )
    return <Navigate replace to={safeDestination(params.get("continuar"))} />;
  return (
    <div className="container inner-page">
      <h1>Confirmación de correo</h1>
      <Notice error={!!auth.callbackError || auth.status === "error"}>
        {auth.callbackError ||
          auth.error ||
          (auth.status === "loading"
            ? "Comprobando el enlace…"
            : "Abre el enlace de confirmación enviado a tu correo. Si ya confirmaste tu cuenta, ingresa para continuar.")}
      </Notice>
      <Link
        className="button button-dark"
        to={`/ingresar?continuar=${encodeURIComponent(safeDestination(params.get("continuar")))}`}
      >
        Ingresar o reenviar confirmación
      </Link>
    </div>
  );
}
