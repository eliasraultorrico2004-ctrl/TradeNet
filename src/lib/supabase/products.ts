/**
 * src/lib/supabase/products.ts
 * Servicio de publicaciones. Aplica filtros en PostgREST, valida borradores, procesa fotos y guarda cambios con una RPC atómica y control de versión.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { uploadProcessedImage, ImageUploadError } from "./image-upload.ts";
import { rateLimitMessage } from "../rate-limit.ts";

export type ProductRow = Database["public"]["Tables"]["products"]["Row"];
export type ProductImage =
  Database["public"]["Tables"]["product_images"]["Row"];
export type Listing = ProductRow & {
  product_images: Pick<ProductImage, "id" | "storage_path" | "position">[];
  categories: { name: string } | null;
  cities: { name: string } | null;
  profiles: {
    id: string;
    display_name: string;
    avatar_path: string | null;
  } | null;
};
/** Devuelve una copia de las fotos ordenadas por posición sin mutar los datos recibidos. */
export const sortedImages = (product: Listing) =>
  [...product.product_images].sort((a, b) => a.position - b.position);
export type ListingDraft = {
  title: string;
  description: string;
  category_id: string;
  city_id: string;
  price: string;
  condition: "Nuevo" | "Usado";
};
export type PhotoDraft = {
  key: string;
  preview: string;
  storagePath?: string;
  file?: File;
};
export const pageSize = 20;
export const listingStatuses = [
  "borrador",
  "activa",
  "pausada",
  "vendida",
] as const;
export type ListingStatus = (typeof listingStatuses)[number];
export const statusLabels: Record<string, string> = {
  borrador: "Borrador",
  activa: "Activa",
  pausada: "Pausada",
  vendida: "Vendida",
};
/** Valida la estructura del identificador antes de enviarlo a filtros o consultas. */
export const isUuid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
/** Normaliza palabras para buscar sobre la columna preparada del catálogo. */
export const normalizeSearch = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export const selectListing =
  "*,product_images(id,storage_path,position),categories(name),cities(name),profiles!products_seller_id_fkey(id,display_name,avatar_path)";
const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export class ListingError extends Error {}
/** Traduce conflictos de versión, permisos y formato a errores recuperables de publicación. */
export function listingError(error: unknown) {
  const limited = rateLimitMessage(error);
  if (limited) return limited;
  if (error instanceof ListingError || error instanceof ImageUploadError)
    return error.message;
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
  if (code === "40001")
    return "La publicación cambió en otra ventana. Revisa Mis publicaciones y vuelve a abrir el editor antes de guardar.";
  if (code === "42501" || code === "PGRST116")
    return "No se pudo modificar la publicación. Revisa que siga disponible y que estés usando la cuenta de su propietario.";
  if (code === "23514")
    return "Revisa los datos y las fotos. Una publicación activa o vendida debe conservar al menos una imagen.";
  return "No pudimos conectar con el catálogo. Revisa tu conexión y vuelve a intentar.";
}
/** Valida título, descripción, categoría, ciudad, condición y precio BOB y produce los campos admitidos para guardar. */
export function validateListing(draft: ListingDraft) {
  const title = draft.title.trim();
  const description = draft.description.trim();
  if (
    [...title].length < 5 ||
    [...title].length > 100 ||
    [...description].length < 20 ||
    [...description].length > 3000
  )
    throw new ListingError(
      "Escribe un título de 5 a 100 caracteres y una descripción de 20 a 3.000 caracteres.",
    );
  if (
    !/^\d{1,12}(\.\d{1,2})?$/.test(draft.price) ||
    !Number.isFinite(Number(draft.price)) ||
    Number(draft.price) <= 0
  )
    throw new ListingError(
      "Ingresa un precio positivo en bolivianos, con hasta dos decimales.",
    );
  if (
    !draft.category_id ||
    !draft.city_id ||
    !["Nuevo", "Usado"].includes(draft.condition)
  )
    throw new ListingError(
      "Selecciona la categoría, la ciudad y la condición del producto.",
    );
  return {
    title,
    description,
    price: Number(draft.price),
    category_id: draft.category_id,
    city_id: draft.city_id,
    condition: draft.condition,
  };
}
/** Rechaza archivos vacíos, demasiado grandes o de tipos no admitidos antes del procesamiento definitivo en el servidor. */
export function validatePhoto(file: File) {
  if (!extensions[file.type] || file.size === 0 || file.size > 5242880)
    throw new ListingError(
      "Usa fotos JPEG, PNG o WebP de hasta 5 MB cada una.",
    );
}
/** Interpreta los parámetros de la URL, normaliza palabras y valida precios, orden y número de página. */
export function catalogFilters(params: URLSearchParams) {
  /** Convierte un límite de precio y rechaza valores no numéricos o fuera de rango. */
  const numeric = (key: string) => {
    const raw = params.get(key);
    if (!raw) return undefined;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 999999999999.99)
      throw new ListingError(
        "Los filtros de precio deben ser números positivos válidos.",
      );
    return value;
  };
  const min = numeric("min");
  const max = numeric("max");
  if (min !== undefined && max !== undefined && min > max)
    throw new ListingError(
      "El precio máximo debe ser mayor o igual al mínimo.",
    );
  const page = Number(params.get("pagina"));
  return {
    page: Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : 1,
    words: normalizeSearch((params.get("q") ?? "").trim().slice(0, 100))
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 15),
    category: params.get("categoria"),
    city: params.get("ciudad"),
    condition: params.get("condicion"),
    order: params.get("orden"),
    min,
    max,
  };
}

/** Agrupa consultas y cambios del catálogo, con cliente inyectable y autorización efectiva en Supabase. */
export function createProductService(client: SupabaseClient<Database>) {
  /** Consulta el usuario actual al servidor y exige una cuenta confirmada antes de una operación de escritura. */
  async function identity() {
    const result = await client.auth.getUser();
    if (result.error || !result.data.user?.email_confirmed_at)
      throw new ListingError(
        "Ingresa con una cuenta de correo confirmado para administrar tus publicaciones.",
      );
    return result.data.user;
  }
  return {
    /** Carga por separado categorías y ciudades de referencia y rechaza resultados incompletos por error de API. */
    async references() {
      const [categories, cities] = await Promise.all([
        client
          .from("categories")
          .select("id,name,sort_order")
          .order("sort_order"),
        client.from("cities").select("id,name,country_code").order("name"),
      ]);
      if (categories.error) throw categories.error;
      if (cities.error) throw cities.error;
      return { categories: categories.data, cities: cities.data };
    },
    /** Construye filtros y orden en PostgREST y solicita una página de 20 productos activos, visibles y no eliminados. */
    async catalog(params: URLSearchParams, sellerId?: string) {
      const filters = catalogFilters(params);
      let query = client
        .from("products")
        .select(selectListing, { count: "exact" })
        .eq("status", "activa")
        .is("hidden_at", null)
        .is("deleted_at", null);
      for (const word of filters.words)
        query = query.ilike(
          "search_text",
          `%${word.replace(/[\\%_]/g, "\\$&")}%`,
        );
      if (sellerId) query = query.eq("seller_id", sellerId);
      if (filters.category) query = query.eq("category_id", filters.category);
      if (filters.city) query = query.eq("city_id", filters.city);
      if (filters.condition) query = query.eq("condition", filters.condition);
      if (filters.min !== undefined) query = query.gte("price", filters.min);
      if (filters.max !== undefined) query = query.lte("price", filters.max);
      if (filters.order === "precio-asc" || filters.order === "precio-desc")
        query = query.order("price", {
          ascending: filters.order === "precio-asc",
        });
      query = query.order("created_at", { ascending: false }).order("id");
      const result = await query.range(
        (filters.page - 1) * pageSize,
        filters.page * pageSize - 1,
      );
      if (result.error) throw result.error;
      return {
        products: result.data as Listing[],
        count: result.count ?? 0,
        page: filters.page,
      };
    },
    /** Obtiene una página de las publicaciones propias y permite filtrar por estado sin exponer borrados lógicos. */
    async own(userId: string, status: string, page: number) {
      let query = client
        .from("products")
        .select(selectListing, { count: "exact" })
        .eq("seller_id", userId)
        .is("deleted_at", null);
      if (listingStatuses.includes(status as ListingStatus))
        query = query.eq("status", status);
      const result = await query
        .order("created_at", { ascending: false })
        .order("id")
        .range((page - 1) * pageSize, page * pageSize - 1);
      if (result.error) throw result.error;
      return {
        products: result.data as Listing[],
        count: result.count ?? 0,
        page,
      };
    },
    /** Valida el ID y obtiene un detalle disponible bajo RLS; devuelve null cuando el recurso no es visible. */
    async get(id: string) {
      if (!isUuid(id)) return null;
      const result = await client
        .from("products")
        .select(selectListing)
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle();
      if (result.error) throw result.error;
      return result.data as Listing | null;
    },
    /** Crea un borrador validado. El servidor asigna propietario y exige fotos antes de permitir su publicación. */
    async createDraft(draft: ListingDraft) {
      await identity();
      const result = await client
        .from("products")
        .insert(validateListing(draft))
        .select()
        .single();
      if (result.error) throw result.error;
      return result.data;
    },
    /** Sube fotos nuevas, llama al guardado atómico con updated_at y limpia archivos reemplazados o cargas fallidas sin borrar imágenes vinculadas. */
    async save(
      product: ProductRow,
      draft: ListingDraft,
      photos: PhotoDraft[],
      activate: boolean,
    ) {
      const user = await identity();
      if (product.seller_id !== user.id || !isUuid(product.id))
        throw new ListingError("Solo puedes editar tus propias publicaciones.");
      const values = validateListing(draft);
      if (
        photos.length > 5 ||
        (!photos.length &&
          (activate || ["activa", "vendida"].includes(product.status)))
      )
        throw new ListingError(
          "Añade entre 1 y 5 fotos para publicar. Los borradores pueden guardarse sin fotos.",
        );
      photos.forEach((photo) => {
        if (photo.file) validatePhoto(photo.file);
      });
      const before = await client
        .from("product_images")
        .select("storage_path")
        .eq("product_id", product.id);
      if (before.error) throw before.error;
      const uploaded: string[] = [];
      const paths: string[] = [];
      try {
        for (const photo of photos) {
          if (photo.file) {
            const path = await uploadProcessedImage(
              client,
              "product-images",
              photo.file,
              product.id,
            );
            uploaded.push(path);
            paths.push(path);
          } else if (photo.storagePath) paths.push(photo.storagePath);
          else
            throw new ListingError(
              "Vuelve a seleccionar la foto que no se pudo preparar.",
            );
        }
        const result = await client.rpc("save_product_details", {
          p_product_id: product.id,
          p_title: values.title,
          p_description: values.description,
          p_category_id: values.category_id,
          p_city_id: values.city_id,
          p_price: values.price,
          p_condition: values.condition,
          p_paths: paths,
          p_status: activate ? "activa" : product.status,
          p_expected_updated_at: product.updated_at,
        });
        if (result.error) throw result.error;
      } catch (error) {
        // RLS prevents deleting files linked by a commit whose response was lost.
        if (uploaded.length)
          await client.storage
            .from("product-images")
            .remove(uploaded)
            .catch(() => undefined);
        throw error;
      }
      const removed = before.data
        .map((image) => image.storage_path)
        .filter((path) => !paths.includes(path));
      let cleanupPending = false;
      if (removed.length) {
        try {
          cleanupPending = !!(
            await client.storage.from("product-images").remove(removed)
          ).error;
        } catch {
          cleanupPending = true;
        }
      }
      return { id: product.id, cleanupPending };
    },
    /** Cambia el estado de una publicación de la versión esperada y deja a PostgreSQL validar propiedad y transiciones. */
    async changeStatus(product: ProductRow, target: ListingStatus | "deleted") {
      const user = await identity();
      const result = await client
        .from("products")
        .update(
          target === "deleted"
            ? { deleted_at: new Date().toISOString() }
            : { status: target },
        )
        .eq("id", product.id)
        .eq("seller_id", user.id)
        .eq("updated_at", product.updated_at)
        .is("deleted_at", null)
        .select()
        .single();
      if (result.error) throw result.error;
      return result.data;
    },
    /** Firma por lote las rutas de imágenes para lectura temporal; un fallo no concede acceso permanente al bucket. */
    async imageUrls(paths: string[]) {
      const unique = [...new Set(paths)];
      if (!unique.length) return {} as Record<string, string>;
      const result = await client.storage
        .from("product-images")
        .createSignedUrls(unique, 60);
      if (result.error) throw result.error;
      return Object.fromEntries(
        result.data
          .filter((item) => item.signedUrl && item.path)
          .map((item) => [item.path!, item.signedUrl!]),
      );
    },
  };
}
