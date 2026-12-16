/**
 * src/pages/ProductPage.tsx
 * Detalle de publicación real: galería, precio, ubicación, vendedor, contacto, reporte y relacionados. Distingue productos propios y estados no disponibles.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { sortedImages } from "../lib/supabase/products";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../app/useAuth";
import {
  productService,
  useProductImageUrls,
  useProductResource,
} from "../app/useProducts";
import { useAvatarUrl } from "../app/useRemoteProfile";
import { money } from "../lib/catalog";
import { statusLabels } from "../lib/supabase/products";
import type { Listing } from "../lib/supabase/products";
import { Avatar, EmptyState, Notice } from "../components/Ui";
import { Icon } from "../components/Icon";
import { ProductSocial } from "../components/Social";
import { ReportControl } from "../components/Safety";
import { availableProduct } from "../lib/supabase/social";
import { SafeText } from "../components/SafeText";
import {
  ListingGrid,
  ListingImage,
  ResourceState,
} from "../components/Listing";

/** Carga el producto por ID y distingue carga, error y ausencia antes de montar el detalle. */
export function ProductPage() {
  const { id = "" } = useParams();
  const resource = useProductResource(`product:${id}`, () =>
    productService().get(id),
  );
  if (resource.loading || resource.error)
    return (
      <div className="container inner-page">
        <ResourceState {...resource} />
      </div>
    );
  if (!resource.data)
    return (
      <div className="container inner-page">
        <EmptyState
          headingLevel={1}
          title="Este producto no está disponible"
          description="La publicación pudo haber sido retirada, pausada o eliminada. Revisa otras oportunidades en el catálogo."
          action={
            <Link className="button button-dark" to="/explorar">
              Explorar productos
            </Link>
          }
        />
      </div>
    );
  return <ProductDetail key={resource.data.id} product={resource.data} />;
}

/** Presenta fotos ordenadas, vendedor y acciones según propiedad y estado de la publicación. */
function ProductDetail({ product }: { product: Listing }) {
  const { session } = useAuth();
  const [selected, setSelected] = useState(0);
  const images = sortedImages(product);
  const { urls, reload } = useProductImageUrls(
    images.map((image) => image.storage_path),
  );
  const avatar = useAvatarUrl(product.profiles?.avatar_path);
  const own = session?.user.id === product.seller_id;
  const seller = product.profiles?.display_name ?? "Vendedor de TradeNet";
  const related = useProductResource(
    `related:${product.id}:${product.category_id}`,
    () =>
      productService().catalog(
        new URLSearchParams({ categoria: product.category_id }),
      ),
  );
  return (
    <div className="container inner-page product-detail-page">
      <nav className="breadcrumbs" aria-label="Ubicación">
        <Link to="/explorar">Explorar</Link>
        <span>/</span>
        <Link to={`/explorar?categoria=${product.category_id}`}>
          {product.categories?.name ?? "Categoría"}
        </Link>
        <span>/</span>
        <span>{product.title}</span>
      </nav>
      {own && (product.hidden_at || product.status !== "activa") && (
        <Notice>
          {product.hidden_at
            ? `Oculta por moderación: ${product.hidden_reason ?? "Publicación en revisión"}. Editarla no restaura su visibilidad.`
            : `Estado: ${statusLabels[product.status]}. ${product.status === "vendida" ? "Ya no aparece entre los productos disponibles." : "Esta publicación solo es visible para ti."}`}
        </Notice>
      )}
      <div className="product-detail-grid">
        <section className="product-gallery" aria-label="Fotos del producto">
          <div className="gallery-main">
            <ListingImage
              src={urls[images[selected]?.storage_path]}
              title={product.title}
              retry={reload}
            />
            {product.status === "vendida" && (
              <span className="sold-overlay">Vendido</span>
            )}
          </div>
          <div className="gallery-thumbnails">
            {images.map((image, index) => (
              <button
                key={image.id}
                className={selected === index ? "selected" : ""}
                aria-label={`Ver imagen ${index + 1}`}
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
              >
                <ListingImage
                  src={urls[image.storage_path]}
                  title={`Foto ${index + 1} de ${product.title}`}
                />
              </button>
            ))}
          </div>
        </section>
        <section className="product-info">
          <div className="detail-tags">
            <span className="pill">{product.condition}</span>
            <span className="pill pill-light">
              {statusLabels[product.status]}
            </span>
          </div>
          <h1>{product.title}</h1>
          <p className="detail-price">
            {money(product.price)} <span>BOB</span>
          </p>
          <p className="product-location">
            <Icon name="pin" size={17} />
            {product.cities?.name ?? "Bolivia"}, Bolivia
          </p>
          {/* La acción principal precede a la información secundaria del vendedor. */}
          <ProductSocial
            key={session?.user.id ?? "visitor"}
            id={product.id}
            own={own}
            available={availableProduct(product)}
            sellerId={product.seller_id}
          />
          <hr />
          <Link className="seller-card" to={`/usuarios/${product.seller_id}`}>
            <Avatar name={seller} src={avatar} />
            <div>
              <span>Publicado por</span>
              <strong>{seller}</strong>
              <span>Ver perfil del vendedor</span>
            </div>
          </Link>
          {own && (
            <Link
              className="button button-dark full-width"
              to={`/productos/${product.id}/editar`}
            >
              <Icon name="edit" size={18} />
              Editar mi publicación
            </Link>
          )}
          {!own && <ReportControl type="product" id={product.id} />}
        </section>
      </div>
      <section className="description-section">
        <h2>Un poco más sobre este hallazgo</h2>
        <p>
          <SafeText key={product.id}>{product.description}</SafeText>
        </p>
      </section>
      {related.data &&
        related.data.products.some((item) => item.id !== product.id) && (
          <section className="recent-section">
            <div className="section-heading">
              <h2>Más por descubrir</h2>
            </div>
            <ListingGrid
              products={related.data.products
                .filter((item) => item.id !== product.id)
                .slice(0, 4)}
            />
          </section>
        )}
    </div>
  );
}
