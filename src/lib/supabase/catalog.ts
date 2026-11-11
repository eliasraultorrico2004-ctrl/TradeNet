import { getSupabase } from "./client";
import { createProductService } from "./products";

// Compatibility entry points; all queries share the production product service.
export function loadReferenceData() {
  return createProductService(getSupabase()).references();
}

export function loadPublicProducts(page = 1, filters = new URLSearchParams()) {
  if (!Number.isInteger(page) || page < 1)
    throw new Error("La página debe ser un entero positivo.");
  const params = new URLSearchParams(filters);
  params.set("pagina", String(page));
  return createProductService(getSupabase()).catalog(params);
}
