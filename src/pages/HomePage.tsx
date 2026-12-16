/**
 * src/pages/HomePage.tsx
 * Inicio del marketplace. Presenta búsqueda, acceso por categorías, publicaciones recientes reales y el recorrido para vender un producto.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { Link } from "react-router";
import { categories } from "../config/market";
import { Icon } from "../components/Icon";
import { SearchForm } from "../components/SearchForm";
import { MarketplaceArtwork } from "../components/MarketplaceArtwork";
import { productService, useProductResource } from "../app/useProducts";
import {
  CatalogEmpty,
  ListingGrid,
  ResourceState,
} from "../components/Listing";

/** Consulta productos recientes reales y presenta los accesos principales de búsqueda, categorías y venta. */
export function HomePage() {
  const recent = useProductResource("home", () =>
    productService().catalog(new URLSearchParams()),
  );
  return (
    <div className="container home-page">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow hero-eyebrow">DE MANO EN MANO, EN BOLIVIA</p>
          <h1>
            Buenos hallazgos.
            <br />
            Nuevas <em>historias.</em>
          </h1>
          <p className="hero-description">
            Encuentra eso que necesitas. Dale una segunda vida a lo que ya no
            usas. Compra y vende cerca de ti.
          </p>
          <SearchForm className="search-form">
            <Icon name="search" />
            <label className="sr-only" htmlFor="home-search">
              Buscar productos
            </label>
            <input
              id="home-search"
              name="q"
              type="search"
              maxLength={100}
              placeholder="¿Qué estás buscando?"
            />
            <button className="button button-dark" type="submit">
              Buscar
            </button>
          </SearchForm>
          <div className="hero-popular">
            <span>Empieza por</span>
            <Link to="/explorar?categoria=tecnologia">Tecnología</Link>
            <Link to="/explorar?categoria=hogar">Hogar</Link>
            <Link to="/explorar?categoria=deportes">Deportes</Link>
          </div>
          <p className="hero-caption">
            Productos nuevos y usados <span>·</span> Precios en bolivianos
          </p>
        </div>
        <MarketplaceArtwork />
      </section>
      <div className="market-benefits">
        <div>
          <Icon name="pin" />
          <span>
            <strong>Encuentra cerca de ti</strong>Filtra por tu ciudad.
          </span>
        </div>
        <div>
          <Icon name="message" />
          <span>
            <strong>Habla con el vendedor</strong>Resuelve tus dudas en el chat.
          </span>
        </div>
        <Link to="/seguridad">
          <Icon name="shield" />
          <span>
            <strong>Compra con información</strong>Revisa nuestros consejos.
          </span>
        </Link>
      </div>
      <section
        className="categories-section"
        aria-labelledby="categories-heading"
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">POR DÓNDE EMPEZAR</p>
            <h2 id="categories-heading">Encuentra tu próximo hallazgo</h2>
          </div>
          <Link className="text-link" to="/explorar">
            Explorar todo
          </Link>
        </div>
        <div className="category-grid">
          {categories.map((category) => (
            <Link
              className="category-card"
              to={`/explorar?categoria=${category.id}`}
              key={category.id}
            >
              <span className="category-icon">
                <Icon name={category.icon} size={27} />
              </span>
              <span>{category.name}</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="recent-section" aria-labelledby="recent-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">NUEVAS OPORTUNIDADES</p>
            <h2 id="recent-heading">Recién llegados a TradeNet</h2>
          </div>
          <Link className="text-link" to="/explorar">
            Ver todos
          </Link>
        </div>
        <ResourceState {...recent} />
        {recent.data &&
          (recent.data.products.length ? (
            <ListingGrid products={recent.data.products.slice(0, 4)} />
          ) : (
            <CatalogEmpty />
          ))}
      </section>
      <section className="start-banner">
        <div>
          <p className="eyebrow">DALE OTRA VUELTA</p>
          <h2>¿Ya no lo usas? Alguien lo está buscando.</h2>
          <p>Haz espacio para lo que viene y conecta con un nuevo comprador.</p>
        </div>
        <Link className="button button-dark" to="/publicar">
          Publicar un producto <Icon name="plus" size={19} />
        </Link>
      </section>
    </div>
  );
}
