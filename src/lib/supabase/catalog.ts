/**
 * src/lib/supabase/catalog.ts
 * Consultas públicas auxiliares de categorías, ciudades y productos. El servicio completo de catálogo, edición y búsqueda está en products.ts.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { getSupabase } from "./client";
import { createProductService } from "./products";

// Compatibility entry points; all queries share the production product service.
/** Carga las categorías y ciudades públicas y propaga errores de la API. */
export function loadReferenceData() {
  return createProductService(getSupabase()).references();
}

/** Obtiene publicaciones accesibles por la API y respeta las políticas del servidor. */
export function loadPublicProducts(page = 1, filters = new URLSearchParams()) {
  if (!Number.isInteger(page) || page < 1)
    throw new Error("La página debe ser un entero positivo.");
  const params = new URLSearchParams(filters);
  params.set("pagina", String(page));
  return createProductService(getSupabase()).catalog(params);
}
