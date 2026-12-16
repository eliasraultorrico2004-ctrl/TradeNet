/**
 * src/components/Listing.tsx
 * Presentación del catálogo real: foto con recuperación, tarjetas, carga/error/vacío y paginación. Recibe datos; no inventa productos ni aplica autorización.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Listing } from "../lib/supabase/products";
import { sortedImages } from "../lib/supabase/products";
import { money } from "../lib/catalog";
import { useProductImageUrls } from "../app/useProducts";
import { Icon } from "./Icon";
import { EmptyState, Notice } from "./Ui";
import { useAuth } from "../app/useAuth";
import { useFavoriteSet } from "../app/useSocial";
import { FavoriteControl } from "./Social";

/** Muestra la foto o una alternativa recuperable si el enlace falla; reinicia el estado cuando cambia la URL. */
export function ListingImage({
  src,
  title,
  retry,
  emptyLabel = "Foto no disponible",
}: {
  src?: string;
  title: string;
  retry?: () => void;
  emptyLabel?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (src && !broken)
    return (
      <img
        className="product-photo"
        src={src}
        alt={title}
        loading="lazy"
        onError={() => setBroken(true)}
      />
    );
  return (
    <div className="listing-photo-placeholder">
      <Icon name="box" size={35} />
      <span>{emptyLabel}</span>
      {retry && (
        <button
          type="button"
          className="subtle-button"
          onClick={() => {
            setBroken(false);
            retry();
          }}
        >
          Reintentar foto
        </button>
      )}
    </div>
  );
}

/** Renderiza productos reales, consulta favoritos por lote y obtiene enlaces temporales para sus portadas. */
export function ListingGrid({ products }: { products: Listing[] }) {
  const { session } = useAuth();
  const favorites = useFavoriteSet(products.map((product) => product.id));
  const { urls, reload } = useProductImageUrls(
    products.flatMap((product) =>
      sortedImages(product)
        .slice(0, 1)
        .map((image) => image.storage_path),
    ),
  );
  return (
    <div className="product-grid">
      {products.map((product) => (
        <article className="product-card" key={product.id}>
          <div className="product-media">
            <Link
              to={`/productos/${product.id}`}
              aria-label={`Ver ${product.title}`}
            >
              <ListingImage
                src={urls[sortedImages(product)[0]?.storage_path]}
                title={product.title}
                retry={reload}
              />
            </Link>
            <span className="condition-tag">{product.condition}</span>
            <FavoriteControl
              key={session?.user.id ?? "visitor"}
              compact
              id={product.id}
              saved={favorites.data?.includes(product.id) ?? false}
              loading={!!session && !favorites.data}
            />
          </div>
          <div className="product-card-body">
            <p className="product-price">{money(product.price)}</p>
            <h3>
              <Link to={`/productos/${product.id}`}>{product.title}</Link>
            </h3>
            <p className="product-location">
              <Icon name="pin" size={13} />
              {product.cities?.name ?? "Bolivia"}
            </p>
            <p className="listing-seller">
              <Icon name="user" size={14} />
              {product.profiles?.display_name ?? "Vendedor de TradeNet"}
            </p>
          </div>
        </article>
      ))}
      {session && favorites.error && (
        <Notice error>
          No pudimos actualizar tus favoritos.{" "}
          <button className="subtle-button" onClick={favorites.reload}>
            Reintentar
          </button>
        </Notice>
      )}
    </div>
  );
}

/** Presenta carga o error con reintento. No convierte un fallo de conexión en un catálogo vacío. */
export function ResourceState({
  loading,
  error,
  reload,
}: {
  loading: boolean;
  error: string;
  reload: () => void;
}) {
  if (error)
    return (
      <Notice error>
        {error}{" "}
        <button type="button" className="subtle-button" onClick={reload}>
          Volver a intentar
        </button>
      </Notice>
    );
  if (loading)
    return (
      <div
        className="skeleton-grid"
        role="status"
        aria-label="Cargando publicaciones"
      >
        {[1, 2, 3].map((item) => (
          <div className="skeleton" key={item}>
            <div />
            <span />
            <span />
          </div>
        ))}
      </div>
    );
  return null;
}

/** Distingue una búsqueda sin coincidencias de un catálogo sin publicaciones y ofrece una salida pertinente. */
export function CatalogEmpty({ filtered = false }: { filtered?: boolean }) {
  return (
    <EmptyState
      title={
        filtered
          ? "No encontramos productos con esos filtros"
          : "Aquí empieza el próximo hallazgo"
      }
      description={
        filtered
          ? "Prueba otras palabras o amplía la ciudad, el precio y la categoría para encontrar más opciones."
          : "Todavía no hay publicaciones disponibles. Dale una nueva oportunidad a algo que ya no usas."
      }
      action={
        <Link
          className="button button-dark"
          to={filtered ? "/explorar" : "/publicar"}
        >
          {filtered ? "Limpiar filtros" : "Publicar un producto"}
        </Link>
      }
    />
  );
}

/** Calcula el número de páginas de 20 registros y deshabilita avances fuera del rango disponible. */
export function Pagination({
  page,
  count,
  change,
}: {
  page: number;
  count: number;
  change: (page: number) => void;
}) {
  const total = Math.max(1, Math.ceil(count / 20));
  if (total <= 1) return null;
  return (
    <nav className="pagination" aria-label="Páginas del catálogo">
      <button
        className="button button-outline"
        disabled={page <= 1}
        onClick={() => change(page - 1)}
      >
        Anterior
      </button>
      <span>
        Página {page} de {total}
      </span>
      <button
        className="button button-outline"
        disabled={page >= total}
        onClick={() => change(page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}
