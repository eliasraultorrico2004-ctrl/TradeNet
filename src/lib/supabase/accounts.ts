/**
 * src/lib/supabase/accounts.ts
 * Operaciones de Supabase Auth: registro, ingreso, confirmación, recuperación y salida. Se inyecta el cliente para probar el contrato HTTP sin usuarios reales.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { authRedirect, validateName } from "./auth-helpers.ts";

/** Encapsula el cliente Auth inyectado para que las mismas operaciones puedan probarse con transporte simulado. */
export function createAccountService(client: SupabaseClient<Database>) {
  return {
    /** Envía correo, contraseña, nombre público y retorno validado al registro; Auth decide cuándo confirmar la cuenta. */
    async register(
      email: string,
      password: string,
      name: string,
      origin: string,
      next: string,
      captchaToken?: string,
    ) {
      const result = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          captchaToken,
          data: { display_name: validateName(name) },
          emailRedirectTo: authRedirect(origin, false, next),
        },
      });
      if (result.error) throw result.error;
      return result.data;
    },
    /** Inicia sesión con credenciales mediante el SDK, sin guardar la contraseña en el estado de la aplicación. */
    async login(email: string, password: string, captchaToken?: string) {
      const result = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken },
      });
      if (result.error) throw result.error;
      return result.data;
    },
    /** Solicita un correo de recuperación con retorno al sitio y conserva una respuesta que no revela si existe la cuenta. */
    async recover(email: string, origin: string, captchaToken?: string) {
      const result = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: authRedirect(origin, true),
        captchaToken,
      });
      if (result.error) throw result.error;
    },
    /** Solicita otro enlace de confirmación con un destino interno validado. */
    async resendConfirmation(
      email: string,
      origin: string,
      next: string,
      captchaToken?: string,
    ) {
      const result = await client.auth.resend({
        type: "signup",
        email: email.trim(),
        options: {
          emailRedirectTo: authRedirect(origin, false, next),
          captchaToken,
        },
      });
      if (result.error) throw result.error;
    },
    /** Solicita al SDK el cambio de contraseña usando la sesión de recuperación o cuenta vigente. */
    async updatePassword(password: string) {
      const result = await client.auth.updateUser({ password });
      if (result.error) throw result.error;
    },
    /** Cierra la sesión local mediante el SDK y propaga sus errores para que la interfaz pueda reintentar. */
    async signOut() {
      const result = await client.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
    },
  };
}
