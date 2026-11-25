import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { authRedirect, validateName } from "./auth-helpers.ts";

export function createAccountService(client: SupabaseClient<Database>) {
  return {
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
    async login(email: string, password: string, captchaToken?: string) {
      const result = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken },
      });
      if (result.error) throw result.error;
      return result.data;
    },
    async recover(email: string, origin: string, captchaToken?: string) {
      const result = await client.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: authRedirect(origin, true),
        captchaToken,
      });
      if (result.error) throw result.error;
    },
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
    async updatePassword(password: string) {
      const result = await client.auth.updateUser({ password });
      if (result.error) throw result.error;
    },
    async signOut() {
      const result = await client.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
    },
  };
}
