/**
 * src/lib/supabase/profiles.ts
 * Lectura y edición del perfil público. Valida identidad confirmada, carga avatares procesados y elimina archivos anteriores después de vincular el nuevo.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { validateName } from "./auth-helpers.ts";
import { uploadProcessedImage } from "./image-upload.ts";

export type RemoteProfile = Database["public"]["Tables"]["profiles"]["Row"];
/** Valida un UUID de perfil antes de consultar la API. */
export const isProfileId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const imageExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Agrupa lectura, firma del avatar y edición del perfil con una identidad confirmada. */
export function createProfileService(client: SupabaseClient<Database>) {
  return {
    /** Valida el UUID y carga exclusivamente columnas públicas del perfil; no solicita el correo de Auth. */
    async load(id: string): Promise<RemoteProfile | null> {
      if (!isProfileId(id)) return null;
      const result = await client
        .from("profiles")
        .select("id,display_name,avatar_path,created_at,updated_at")
        .eq("id", id)
        .maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
    /** Genera un enlace de lectura de 60 segundos para el avatar privado. */
    async avatarUrl(path: string) {
      const result = await client.storage
        .from("avatars")
        .createSignedUrl(path, 60);
      if (result.error) throw result.error;
      return result.data.signedUrl;
    },
    /** Guarda nombre y avatar de la identidad confirmada. Un avatar undefined se conserva, null se quita y un File se reprocesa antes de vincularlo. */
    async save(displayName: string, avatar: File | null | undefined) {
      const name = validateName(displayName);
      if (
        avatar &&
        (!imageExtensions[avatar.type] ||
          avatar.size === 0 ||
          avatar.size > 5 * 1024 * 1024)
      )
        throw new Error("Usa una imagen JPEG, PNG o WebP de hasta 5 MB.");
      const identity = await client.auth.getUser();
      if (identity.error) throw identity.error;
      const user = identity.data.user;
      if (!user?.email_confirmed_at)
        throw new Error("Confirma tu correo antes de editar tu perfil.");
      const previous = await this.load(user.id);
      if (!previous) throw new Error("No se encontró el perfil de tu cuenta.");
      let path = previous.avatar_path;
      // undefined conserva, null elimina y File sustituye. No confundir ausencia de cambio con borrado.
      let uploaded: string | null = null;
      if (avatar) {
        path = await uploadProcessedImage(client, "avatars", avatar);
        uploaded = path;
      } else if (avatar === null) path = null;
      const result = await client
        .from("profiles")
        .update({ display_name: name, avatar_path: path })
        .eq("id", user.id)
        .select("id,display_name,avatar_path,created_at,updated_at")
        .single();
      if (result.error) {
        // If the write committed but the response was lost, Storage RLS protects the linked image.
        if (uploaded)
          await client.storage
            .from("avatars")
            .remove([uploaded])
            .catch(() => undefined);
        throw result.error;
      }
      let cleanupPending = false;
      if (previous.avatar_path && previous.avatar_path !== path) {
        try {
          const cleanup = await client.storage
            .from("avatars")
            .remove([previous.avatar_path]);
          cleanupPending = !!cleanup.error;
        } catch {
          cleanupPending = true;
        }
      }
      return { profile: result.data, cleanupPending };
    },
  };
}
