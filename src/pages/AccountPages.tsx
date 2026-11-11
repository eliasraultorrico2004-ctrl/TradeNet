import { sortedImages } from "../lib/supabase/products";
import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { useAuth } from "../app/useAuth";
import {
  productService,
  useProductImageUrls,
  useProductResource,
} from "../app/useProducts";
import {
  catalogFilters,
  listingError,
  listingStatuses,
  statusLabels,
} from "../lib/supabase/products";
import type { Listing, ListingStatus } from "../lib/supabase/products";
import { money } from "../lib/catalog";
import { ListingImage, Pagination, ResourceState } from "../components/Listing";
import { Dialog, EmptyState, Notice, PageHeading } from "../components/Ui";
import { Icon } from "../components/Icon";

export function UpcomingPage({ kind }: { kind: "favorites" | "messages" }) {
  return (
    <EmptyState
      headingLevel={1}
      title={
        kind === "favorites"
          ? "Tus próximos favoritos"
          : "Pronto podrás conversar aquí"
      }
      description={
        kind === "favorites"
          ? "Podrás guardar productos de la comunidad en la siguiente fase."
          : "El chat entre compradores y vendedores se conectará en la siguiente fase."
      }
      action={
        <Link className="button button-dark" to="/explorar">
          Explorar productos
        </Link>
      }
    />
  );
}

export function ListingsPage() {
  const { session } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = catalogFilters(
    new URLSearchParams({ pagina: params.get("pagina") ?? "1" }),
  ).page;
  const status = params.get("estado") ?? "todas";
  const resource = useProductResource(
    `own:${session?.user.id}:${status}:${page}`,
    () => productService().own(session!.user.id, status, page),
  );
  const [confirmation, setConfirmation] = useState<{
    product: Listing;
    action: "deleted" | "vendida";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const products = resource.data?.products ?? [];
  const { urls, reload: reloadImages } = useProductImageUrls(
    products.flatMap((product) =>
      sortedImages(product)
        .slice(0, 1)
        .map((image) => image.storage_path),
    ),
  );
  const pageCount = Math.max(1, Math.ceil((resource.data?.count ?? 0) / 20));
  if (resource.data && page > pageCount) {
    const next = new URLSearchParams(params);
    next.set("pagina", String(pageCount));
    return <Navigate replace to={`/mis-publicaciones?${next}`} />;
  }
  function updateParams(state: string, pageNumber = 1) {
    const next = new URLSearchParams();
    if (state !== "todas") next.set("estado", state);
    if (pageNumber > 1) next.set("pagina", String(pageNumber));
    setParams(next);
  }
  async function change(product: Listing, target: ListingStatus | "deleted") {
    if (busy) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await productService().changeStatus(product, target);
      setFeedback(
        target === "deleted"
          ? "Publicación eliminada. Se retiró del catálogo."
          : `Publicación ${statusLabels[target].toLowerCase()}.`,
      );
      setConfirmation(null);
      resource.reload();
    } catch (cause) {
      setError(listingError(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Lo que vendes, en un solo lugar."
        description="Administra tus publicaciones y dales una nueva oportunidad."
        action={
          <Link className="button button-dark button-small" to="/publicar">
            <Icon name="plus" size={18} />
            Publicar
          </Link>
        }
      />
      {(params.has("guardado") || feedback) && (
        <Notice>
          {feedback ||
            "Publicación guardada. Tus cambios se conservarán al recargar."}
        </Notice>
      )}
      {params.get("limpieza") === "pendiente" && (
        <Notice>
          La publicación se guardó. Algunas fotos anteriores quedaron pendientes
          de limpieza en el almacenamiento.
        </Notice>
      )}
      {error && (
        <Notice error>
          {error}{" "}
          <button className="subtle-button" onClick={resource.reload}>
            Actualizar publicaciones
          </button>
        </Notice>
      )}
      <nav className="tabs" aria-label="Estado de mis publicaciones">
        {["todas", ...listingStatuses].map((value) => (
          <button
            key={value}
            disabled={busy}
            aria-pressed={status === value}
            className={status === value ? "active" : ""}
            onClick={() => updateParams(value)}
          >
            {value === "todas"
              ? "Todas"
              : ({
                  borrador: "Borradores",
                  activa: "Activas",
                  pausada: "Pausadas",
                  vendida: "Vendidas",
                }[value] ?? value)}
          </button>
        ))}
      </nav>
      <ResourceState {...resource} />
      {resource.data &&
        (products.length ? (
          <>
            <p className="helper-text">
              {resource.data.count} publicaciones en esta vista
            </p>
            <div className="listing-list">
              {products.map((product) => (
                <article className="listing-row" key={product.id}>
                  <div className="listing-thumb">
                    <ListingImage
                      src={urls[sortedImages(product)[0]?.storage_path]}
                      title={product.title}
                    />
                  </div>
                  <div className="listing-information">
                    <div className="detail-tags">
                      <span className={`pill status-${product.status}`}>
                        {product.hidden_at
                          ? "Oculta por moderación"
                          : statusLabels[product.status]}
                      </span>
                    </div>
                    <h2>
                      <Link to={`/productos/${product.id}`}>
                        {product.title}
                      </Link>
                    </h2>
                    {product.hidden_at && (
                      <p className="helper-text">
                        Motivo de moderación:{" "}
                        {product.hidden_reason ?? "Publicación en revisión"}
                      </p>
                    )}
                    <p>
                      {money(product.price)}{" "}
                      <span>· {product.cities?.name ?? "Bolivia"}</span>
                    </p>
                    <div className="listing-actions">
                      <Link to={`/productos/${product.id}/editar`}>
                        {product.status === "borrador"
                          ? "Completar borrador"
                          : "Editar"}
                      </Link>
                      {!product.hidden_at && product.status !== "vendida" && (
                        <>
                          {product.status === "borrador" ? (
                            product.product_images.length > 0 && (
                              <button
                                disabled={busy}
                                onClick={() => change(product, "activa")}
                              >
                                Publicar
                              </button>
                            )
                          ) : (
                            <button
                              disabled={busy}
                              onClick={() =>
                                change(
                                  product,
                                  product.status === "activa"
                                    ? "pausada"
                                    : "activa",
                                )
                              }
                            >
                              {product.status === "activa"
                                ? "Pausar"
                                : "Reactivar"}
                            </button>
                          )}
                          {product.status !== "borrador" && (
                            <button
                              disabled={busy}
                              onClick={() =>
                                setConfirmation({ product, action: "vendida" })
                              }
                            >
                              Marcar vendida
                            </button>
                          )}
                        </>
                      )}
                      <button
                        disabled={busy}
                        className="danger-text"
                        onClick={() =>
                          setConfirmation({ product, action: "deleted" })
                        }
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <button className="subtle-button" onClick={reloadImages}>
              Actualizar fotos
            </button>
            <Pagination
              page={page}
              count={resource.data.count}
              change={(next) => updateParams(status, next)}
            />
          </>
        ) : (
          <EmptyState
            title="Aquí empieza tu próxima venta"
            description="No tienes publicaciones en esta vista. Puedes crear una nueva o revisar las otras pestañas."
            action={
              <Link className="button button-dark" to="/publicar">
                Publicar un producto
              </Link>
            }
          />
        ))}
      {confirmation && (
        <Dialog
          title={
            confirmation.action === "deleted"
              ? "¿Eliminar esta publicación?"
              : "¿Ya encontraste un comprador?"
          }
          onClose={() => {
            if (!busy) setConfirmation(null);
          }}
        >
          <p className="dialog-description">{confirmation.product.title}</p>
          <p className="helper-text">
            {confirmation.action === "deleted"
              ? "Se retirará de tu lista y del catálogo. Se conservará la referencia para el historial de conversaciones."
              : "Dejará de aparecer entre los productos disponibles. La venta no se puede reactivar."}
          </p>
          {error && <Notice error>{error}</Notice>}
          <div className="form-actions">
            <button
              className="button button-outline"
              disabled={busy}
              onClick={() => setConfirmation(null)}
            >
              Cancelar
            </button>
            <button
              className={`button ${confirmation.action === "deleted" ? "button-danger" : "button-dark"}`}
              disabled={busy}
              onClick={() => change(confirmation.product, confirmation.action)}
            >
              {busy
                ? "Guardando…"
                : confirmation.action === "deleted"
                  ? "Confirmar eliminación"
                  : "Confirmar venta"}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
