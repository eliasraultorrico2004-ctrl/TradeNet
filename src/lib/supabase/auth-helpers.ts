/**
 * src/lib/supabase/auth-helpers.ts
 * Validación de nombres y destinos internos, construcción de retornos de correo y traducción de errores de Auth sin exponer tokens o detalles sensibles.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
/** Admite solo rutas internas conocidas y descarta protocolos, dominios y parámetros que permitirían redirecciones inseguras. */
export function safeDestination(value: string | null) {
  return value &&
    /^\/(?:publicar|mi-perfil|mis-publicaciones|favoritos|seguridad|mensajes(?:\/[a-zA-Z0-9-]+)?|productos\/[a-zA-Z0-9-]+(?:\/editar)?)$/.test(
      value,
    )
    ? value
    : "/mi-perfil";
}

/** Construye el enlace de retorno de Auth a partir del origen del sitio y un destino interno permitido. */
export function authRedirect(
  origin: string,
  recovery = false,
  next: string | null = null,
) {
  const url = new URL(
    recovery ? "/actualizar-contrasena" : "/confirmar-correo",
    origin,
  );
  if (!recovery) url.searchParams.set("continuar", safeDestination(next));
  return url.href;
}

/** Lee errores de enlaces de Auth sin conservar o mostrar tokens recibidos en la URL. */
export function callbackErrorFromUrl(url: string): string | null {
  const parsed = new URL(url);
  const hash = new URLSearchParams(parsed.hash.slice(1));
  // Never render provider error_description: it may contain sensitive or untrusted data.
  return [parsed.searchParams, hash].some(
    (params) =>
      params.has("error") ||
      params.has("error_code") ||
      params.has("error_description"),
  )
    ? "El enlace no es válido o ya venció. Solicita uno nuevo para continuar."
    : null;
}

/** Traduce fallos de Auth a mensajes útiles sin exponer credenciales ni detalles internos. */
export function authErrorMessage(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
  const messages: Record<string, string> = {
    invalid_credentials: "El correo o la contraseña no son correctos.",
    email_not_confirmed:
      "Confirma tu correo antes de ingresar. Puedes solicitar otro enlace de confirmación.",
    user_already_exists:
      "No se pudo completar el registro. Intenta ingresar o recuperar tu acceso.",
    weak_password:
      "Elige una contraseña más segura, con al menos 8 caracteres, letras y números.",
    same_password: "Elige una contraseña diferente de la anterior.",
    over_email_send_rate_limit:
      "Se alcanzó el límite de correos. Espera unos minutos antes de volver a solicitar uno.",
    over_request_rate_limit:
      "Demasiados intentos. Espera unos minutos y vuelve a intentar.",
    email_address_invalid: "Revisa la dirección de correo electrónico.",
    email_address_not_authorized:
      "El servicio de correo todavía no permite enviar a esta dirección. Falta configurar el envío de correos en Supabase.",
    signup_disabled: "El registro no está habilitado en este momento.",
    otp_expired: "El enlace ya venció o fue utilizado. Solicita uno nuevo.",
    session_not_found: "Tu sesión venció. Ingresa de nuevo para continuar.",
    refresh_token_not_found:
      "Tu sesión venció. Ingresa de nuevo para continuar.",
    refresh_token_already_used:
      "Tu sesión venció. Ingresa de nuevo para continuar.",
    reauthentication_needed:
      "Por seguridad, vuelve a ingresar antes de cambiar tu contraseña.",
    captcha_failed:
      "No se pudo verificar la solicitud. Revisa la configuración de acceso e intenta de nuevo.",
  };
  if (messages[code]) return messages[code];
  if (
    error instanceof TypeError ||
    (error &&
      typeof error === "object" &&
      "name" in error &&
      error.name === "AuthRetryableFetchError")
  )
    return "No pudimos conectar con Supabase. Revisa tu conexión y vuelve a intentar.";
  return "No pudimos completar la operación. Inténtalo de nuevo en unos momentos.";
}

/** Recorta y valida el nombre público antes de enviarlo a Auth o al perfil. */
export function validateName(value: string) {
  const name = value.trim();
  if ([...name].length < 2 || [...name].length > 60)
    throw new Error(
      "El nombre debe tener entre 2 y 60 caracteres, sin contar espacios externos.",
    );
  return name;
}
