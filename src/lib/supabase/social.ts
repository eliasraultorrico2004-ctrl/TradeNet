/**
 * src/lib/supabase/social.ts
 * Persistencia de favoritos, conversaciones y mensajes. Usa RLS, paginación por cursor y client_nonce para reconciliar un envío cuya respuesta se perdió.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { isUuid, selectListing } from "./products.ts";
import type { Listing } from "./products";
import { rateLimitMessage } from "../rate-limit.ts";

export type Message = Database["public"]["Tables"]["messages"]["Row"];
type Profile = { id: string; display_name: string; avatar_path: string | null };
export type Conversation =
  Database["public"]["Tables"]["conversations"]["Row"] & {
    buyer: Profile | null;
    seller: Profile | null;
    products: {
      id: string;
      title: string;
      status: string;
      hidden_at: string | null;
      deleted_at: string | null;
    } | null;
  };
export type Favorite = {
  product_id: string;
  created_at: string;
  products: Listing | null;
};
export class SocialError extends Error {}
/** Traduce restricciones, bloqueos y fallos del chat o favoritos a mensajes que permiten recuperar la operación. */
export function socialError(error: unknown) {
  const limited = rateLimitMessage(error);
  if (limited) return limited;
  if (error instanceof SocialError) return error.message;
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  if (code === "42501" || code === "PGRST116")
    return "No tienes acceso o la publicación ya no está disponible. Actualiza la página y revisa tu sesión.";
  if (code === "23514" || code === "22023")
    return "Revisa los datos. Los mensajes deben tener entre 1 y 2.000 caracteres.";
  return "No pudimos conectar. Revisa tu conexión y vuelve a intentar; tu texto se conserva.";
}
/** Comprueba estado activo y ausencia de ocultamiento o eliminación para decidir qué información presentar. */
export const availableProduct = (
  p: {
    status: string;
    hidden_at: string | null;
    deleted_at: string | null;
  } | null,
) => !!p && p.status === "activa" && !p.hidden_at && !p.deleted_at;
const conversationSelect =
  "*,buyer:profiles!conversations_buyer_id_fkey(id,display_name,avatar_path),seller:profiles!conversations_seller_id_fkey(id,display_name,avatar_path),products(id,title,status,hidden_at,deleted_at)";
/** Normaliza el número de página para no enviar offsets negativos o valores no enteros. */
const pageNumber = (page: number) =>
  Number.isSafeInteger(page) && page > 0 ? page : 1;
/** Ordena mensajes por fecha y desempata por UUID, igual que el cursor del historial. */
export const compareMessages = (a: Message, b: Message) =>
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
/** Encapsula favoritos y mensajería con el cliente inyectado; las identidades y permisos proceden del servidor. */
export function createSocialService(client: SupabaseClient<Database>) {
  /** Consulta el usuario actual al servidor y exige una cuenta confirmada antes de una operación de escritura. */
  async function identity() {
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    if (!data.user?.email_confirmed_at)
      throw new SocialError(
        "Ingresa con una cuenta y confirma tu correo para continuar.",
      );
    return data.user.id;
  }
  return {
    /** Consulta por lote los IDs guardados del conjunto visible; no carga todos los favoritos de la cuenta. */
    async favoriteIds(userId: string, ids: string[]) {
      if (!ids.length) return [];
      const { data, error } = await client
        .from("favorites")
        .select("product_id")
        .eq("user_id", userId)
        .in("product_id", ids);
      if (error) throw error;
      return data.map((row) => row.product_id);
    },
    /** Aplica el estado deseado de guardado; tolera inserciones duplicadas y limita la eliminación a la identidad actual. */
    async favorite(productId: string, saved: boolean) {
      const uid = await identity();
      const result = saved
        ? await client.from("favorites").insert({ product_id: productId })
        : await client
            .from("favorites")
            .delete()
            .eq("user_id", uid)
            .eq("product_id", productId);
      if (result.error && !(saved && result.error.code === "23505"))
        throw result.error;
    },
    /** Carga una página de favoritos con relación opcional al producto y sustituye el contenido no disponible por null. */
    async favorites(userId: string, page: number) {
      const start = (pageNumber(page) - 1) * 20;
      const { data, error, count } = await client
        .from("favorites")
        .select(`product_id,created_at,products(${selectListing})`, {
          count: "exact",
        })
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("product_id", { ascending: false })
        .range(start, start + 19);
      if (error) throw error;
      // Keep the favorite even when RLS removes its related publication.
      return {
        items: (data as unknown as Favorite[]).map((row) => ({
          ...row,
          products: availableProduct(row.products) ? row.products : null,
        })),
        count: count ?? 0,
      };
    },
    /** Recupera el hilo existente o lo crea enviando solo el producto. Si otra ventana se adelanta, recupera el mismo hilo. */
    async startConversation(productId: string) {
      const uid = await identity();
      /** Busca la conversación del comprador actual para ese producto antes o después de una inserción concurrente. */
      const existing = () =>
        client
          .from("conversations")
          .select("id")
          .eq("buyer_id", uid)
          .eq("product_id", productId)
          .maybeSingle();
      const before = await existing();
      if (before.error) throw before.error;
      if (before.data) return before.data.id;
      // Generated types cannot infer the BEFORE INSERT trigger's required fields.
      // Send only product_id; the database sets seller, buyer and title snapshot.
      const payload = {
        product_id: productId,
      } as Database["public"]["Tables"]["conversations"]["Insert"];
      const result = await client
        .from("conversations")
        .insert(payload)
        .select("id")
        .single();
      if (!result.error) return result.data.id;
      // Handles two tabs creating the same conversation at the same time.
      if (result.error.code === "23505") {
        const after = await existing();
        if (!after.error && after.data) return after.data.id;
      }
      throw result.error;
    },
    /** Carga 20 conversaciones ordenadas por actividad; RLS filtra las filas por participación. */
    async inbox(page: number) {
      const start = (pageNumber(page) - 1) * 20;
      const { data, error, count } = await client
        .from("conversations")
        .select(conversationSelect, { count: "exact" })
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, start + 19);
      if (error) throw error;
      return { items: data as unknown as Conversation[], count: count ?? 0 };
    },
    /** Valida el UUID y consulta el hilo bajo RLS; un ID ajeno devuelve el mismo estado de no disponible. */
    async conversation(id: string) {
      if (!isUuid(id)) return null;
      const { data, error } = await client
        .from("conversations")
        .select(conversationSelect)
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Conversation | null;
    },
    /** Carga hasta 51 filas por cursor para presentar 50 mensajes y saber si existe una página siguiente. */
    async messages(
      id: string,
      cursor?: Pick<Message, "id" | "created_at">,
      direction: "older" | "newer" = "older",
    ) {
      const { data, error } = await client.rpc("list_conversation_messages", {
        p_conversation_id: id,
        p_cursor_at: cursor?.created_at,
        p_cursor_id: cursor?.id,
        p_direction: direction,
        p_limit: 51,
      });
      if (error) throw error;
      return {
        items: data.slice(0, 50).sort(compareMessages),
        more: data.length > 50,
      };
    },
    /** Envía texto con el nonce del intento. Si la respuesta falla, busca el mismo envío y comprueba hilo, autor y contenido. */
    async send(id: string, text: string, nonce: string) {
      const uid = await identity();
      const body = text.trim();
      if (!body || [...body].length > 2000 || !isUuid(nonce))
        throw new SocialError("Escribe un mensaje de 1 a 2.000 caracteres.");
      const result = await client
        .from("messages")
        .insert({ conversation_id: id, body, client_nonce: nonce })
        .select("*")
        .single();
      if (!result.error) return result.data;
      // Also reconciles a successful insert whose HTTP response was lost.
      const recovered = await client
        .from("messages")
        .select("*")
        .eq("sender_id", uid)
        .eq("client_nonce", nonce)
        .maybeSingle();
      if (
        !recovered.error &&
        recovered.data?.conversation_id === id &&
        recovered.data.body === body
      )
        return recovered.data;
      throw result.error;
    },
  };
}
