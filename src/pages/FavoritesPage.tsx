/**
 * src/pages/FavoritesPage.tsx
 * Favoritos privados con páginas de 20. Conserva registros de productos retirados como entradas genéricas que se pueden quitar sin revelar su contenido.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../app/useAuth";
import { socialService, useSocialQuery } from "../app/useSocial";
import { ListingGrid, Pagination, ResourceState } from "../components/Listing";
import { FavoriteControl } from "../components/Social";
import { EmptyState, PageHeading } from "../components/Ui";

/** Muestra favoritos paginados y permite quitar también entradas de productos retirados. */
export function FavoritesPage() {
  const { session } = useAuth();
  const [page, setPage] = useState(1);
  const resource = useSocialQuery(
    `favorites:${page}`,
    () => socialService().favorites(session!.user.id, page),
    15000,
    true,
  );
  const visible =
    resource.data?.items.flatMap((item) =>
      item.products ? [item.products] : [],
    ) ?? [];
  return (
    <>
      <PageHeading
        eyebrow="TUS PRÓXIMOS HALLAZGOS"
        title="Guardados para después."
        description="Vuelve a los productos que te gustaron y contacta a sus vendedores."
      />
      <ResourceState {...resource} />
      {resource.data && (
        <>
          {!!visible.length && <ListingGrid products={visible} />}
          {resource.data.items
            .filter((item) => !item.products)
            .map((item) => (
              <article className="unavailable-favorite" key={item.product_id}>
                <div>
                  <h2>Publicación no disponible</h2>
                  <p>Este producto ya no está disponible en el catálogo.</p>
                </div>
                <FavoriteControl
                  id={item.product_id}
                  saved
                  onSaved={resource.reload}
                />
              </article>
            ))}
          {!resource.data.items.length && (
            <EmptyState
              title={
                page > 1
                  ? "Esta página quedó vacía"
                  : "Tu próxima compra empieza aquí"
              }
              description="Guarda productos con el corazón del catálogo para encontrarlos después."
              action={
                page > 1 ? (
                  <button
                    className="button button-outline"
                    onClick={() => setPage(1)}
                  >
                    Volver al inicio
                  </button>
                ) : (
                  <Link className="button button-dark" to="/explorar">
                    Explorar productos
                  </Link>
                )
              }
            />
          )}
          <Pagination
            page={page}
            count={resource.data.count}
            change={setPage}
          />
        </>
      )}
    </>
  );
}
