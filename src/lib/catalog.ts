/**
 * src/lib/catalog.ts
 * Utilidades puras de formato y filtrado de la demostración. money también formatea los precios BOB de las pantallas reales.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import type { Product } from "../data/demo";
import { market } from "../config/market";

/** Comprueba la visibilidad del producto en el modelo local de la demostración. */
export const isVisible = (product: Product) =>
  !product.hidden && !product.deleted;
/** Restringe el modelo local a artículos visibles y activos. */
export const isAvailable = (product: Product) =>
  isVisible(product) && product.status === "activa";
/** Formatea un número con el formato regional y el símbolo monetario de Bolivia. */
export const money = (price: number) =>
  `${market.currencySymbol} ${new Intl.NumberFormat(market.locale, { minimumFractionDigits: Number.isInteger(price) ? 0 : 2, maximumFractionDigits: 2 }).format(price)}`;
/** Normaliza texto para comparar búsquedas de la demostración sin diferencias de mayúsculas o acentos. */
export const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
export { safeDestination } from "./supabase/auth-helpers";
/** Aplica los filtros del catálogo sobre la colección de demostración en memoria. */
export function filterProducts(products: Product[], params: URLSearchParams) {
  const words = normalize(params.get("q") ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const min = params.get("min");
  const max = params.get("max");
  return products
    .filter(
      (product) =>
        isAvailable(product) &&
        words.every((word) =>
          normalize(`${product.title} ${product.description}`).includes(word),
        ) &&
        (!params.get("categoria") ||
          product.category === params.get("categoria")) &&
        (!params.get("ciudad") || product.city === params.get("ciudad")) &&
        (!params.get("condicion") ||
          product.condition === params.get("condicion")) &&
        (!min || product.price >= Number(min)) &&
        (!max || product.price <= Number(max)),
    )
    .sort((a, b) =>
      params.get("orden") === "precio-asc"
        ? a.price - b.price
        : params.get("orden") === "precio-desc"
          ? b.price - a.price
          : b.createdAt.localeCompare(a.createdAt),
    );
}
