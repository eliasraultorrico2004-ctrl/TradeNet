/**
 * src/pages/ExplorePage.tsx
 * Catálogo público con URL como fuente de verdad. Separa filtros y resultados; el mismo formulario es lateral en escritorio y desplegable en celular.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { productService, useProductResource } from "../app/useProducts";
import { Icon } from "../components/Icon";
import { SearchForm } from "../components/SearchForm";
import {
  CatalogEmpty,
  ListingGrid,
  Pagination,
  ResourceState,
} from "../components/Listing";
import { PageHeading } from "../components/Ui";

/** Catálogo: la URL es la fuente de verdad de búsqueda, filtros, orden y página. */
export function ExplorePage() {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(
    () => window.matchMedia("(min-width: 901px)").matches,
  );
  // Este quiebre debe coincidir con experience.css; el filtro cerrado usa hidden para teclado y lectores.
  useEffect(() => {
    const media = window.matchMedia("(min-width: 901px)");
    /** Sincroniza la apertura de filtros con el cambio entre escritorio y celular. */
    const sync = () => setFiltersOpen(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const catalog = useProductResource(`catalog:${params}`, () =>
    productService().catalog(params),
  );
  const refs = useProductResource("references", () =>
    productService().references(),
  );
  const { categories = [], cities = [] } = refs.data ?? {};
  const page = catalog.data?.page ?? 1;
  const pageCount = Math.max(1, Math.ceil((catalog.data?.count ?? 0) / 20));
  const filterLabels: Record<string, string> = {
    q: `Búsqueda: ${params.get("q") ?? ""}`,
    categoria:
      categories.find((item) => item.id === params.get("categoria"))?.name ??
      "Categoría seleccionada",
    ciudad:
      cities.find((item) => item.id === params.get("ciudad"))?.name ??
      "Ciudad seleccionada",
    condicion: params.get("condicion") ?? "",
    min: `Desde Bs ${params.get("min") ?? ""}`,
    max: `Hasta Bs ${params.get("max") ?? ""}`,
  };
  const applied = Object.entries(filterLabels).filter(([key]) =>
    params.get(key),
  );
  /** Cambia el parámetro de página conservando filtros y orden y vuelve al inicio de los resultados. */
  function changePage(value: number) {
    const next = new URLSearchParams(params);
    next.set("pagina", String(value));
    setParams(next);
    window.scrollTo(0, 0);
  }
  /** Elimina un criterio de la URL y reinicia la página para evitar resultados fuera del rango. */
  function removeFilter(key: string) {
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete("pagina");
    setParams(next);
  }
  if (catalog.data && page > pageCount) {
    const next = new URLSearchParams(params);
    next.set("pagina", String(pageCount));
    return <Navigate replace to={`/explorar?${next}`} />;
  }
  return (
    <div className="container inner-page explore-page">
      <PageHeading
        eyebrow="ENCUENTRA TU PRÓXIMO HALLAZGO"
        title="Algo bueno te está esperando."
        description="Productos nuevos y usados. Personas cerca de ti. Precios en bolivianos."
      />
      <div className="catalog-layout">
        <aside className="catalog-filters" aria-label="Filtros del catálogo">
          <button
            className="mobile-filter-toggle button button-outline"
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="catalog-filter-content"
            onClick={() => setFiltersOpen((value) => !value)}
          >
            <Icon name="filter" size={19} />
            Filtros
            {applied.length > 0 && (
              <span className="filter-count">{applied.length}</span>
            )}
            <Icon name={filtersOpen ? "close" : "plus"} size={17} />
          </button>
          <div id="catalog-filter-content" hidden={!filtersOpen}>
            <div className="filter-heading">
              <h2>
                <Icon name="filter" size={18} />
                Filtrar productos
              </h2>
              {applied.length > 0 && <Link to="/explorar">Limpiar</Link>}
            </div>
            <SearchForm
              className="filter-form"
              // Remontar al llegar referencias aplica defaultValue después de crear las opciones.
              key={`${params}:${refs.data ? "ready" : "loading"}`}
              onSearch={() => {
                if (window.matchMedia("(max-width: 900px)").matches)
                  setFiltersOpen(false);
              }}
            >
              <input type="hidden" name="q" value={params.get("q") ?? ""} />
              <input
                type="hidden"
                name="orden"
                value={params.get("orden") ?? "recientes"}
              />
              <div className="field">
                <label htmlFor="catalog-category">Categoría</label>
                <select
                  id="catalog-category"
                  name="categoria"
                  defaultValue={params.get("categoria") ?? ""}
                >
                  <option value="">Todas las categorías</option>
                  {categories.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="catalog-city">Ciudad</label>
                <select
                  id="catalog-city"
                  name="ciudad"
                  defaultValue={params.get("ciudad") ?? ""}
                >
                  <option value="">Toda Bolivia</option>
                  {cities.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="catalog-condition">Condición</label>
                <select
                  id="catalog-condition"
                  name="condicion"
                  defaultValue={params.get("condicion") ?? ""}
                >
                  <option value="">Nuevo y usado</option>
                  <option>Nuevo</option>
                  <option>Usado</option>
                </select>
              </div>
              <fieldset className="price-filter">
                <legend>Precio en bolivianos</legend>
                <div className="form-row">
                  <div className="field">
                    <label htmlFor="catalog-min">Desde (Bs)</label>
                    <input
                      id="catalog-min"
                      name="min"
                      type="number"
                      min="0"
                      step="0.01"
                      defaultValue={params.get("min") ?? ""}
                      placeholder="0"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="catalog-max">Hasta (Bs)</label>
                    <input
                      id="catalog-max"
                      name="max"
                      type="number"
                      min="0"
                      step="0.01"
                      defaultValue={params.get("max") ?? ""}
                      placeholder="Sin máximo"
                    />
                  </div>
                </div>
              </fieldset>
              <button
                className="button button-dark"
                type="submit"
                disabled={!refs.data}
              >
                Aplicar filtros
              </button>
            </SearchForm>
            <p className="filter-tip">
              <Icon name="pin" size={16} /> Elige tu ciudad para encontrar
              productos cerca.
            </p>
          </div>
        </aside>
        <section
          className="catalog-results"
          aria-label="Resultados de productos"
        >
          <SearchForm className="catalog-query-form" key={`query:${params}`}>
            <Icon name="search" size={20} />
            <label className="sr-only" htmlFor="catalog-query">
              ¿Qué estás buscando?
            </label>
            <input
              id="catalog-query"
              type="search"
              name="q"
              maxLength={100}
              defaultValue={params.get("q") ?? ""}
              placeholder="¿Qué estás buscando?"
            />
            {["categoria", "ciudad", "condicion", "min", "max", "orden"].map(
              (key) => (
                <input
                  key={key}
                  type="hidden"
                  name={key}
                  value={params.get(key) ?? ""}
                />
              ),
            )}
            <button className="button button-dark" type="submit">
              Buscar
            </button>
          </SearchForm>
          <div className="catalog-toolbar">
            <p role="status">
              <strong>{catalog.data?.count ?? "…"}</strong>{" "}
              {catalog.data?.count === 1 ? "producto" : "productos"}
              {params.get("q") && <> para «{params.get("q")}»</>}
            </p>
            <label className="sort-control">
              <span>Ordenar por</span>
              <select
                aria-label="Ordenar productos"
                value={params.get("orden") ?? "recientes"}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  next.set("orden", event.target.value);
                  next.delete("pagina");
                  setParams(next);
                }}
              >
                <option value="recientes">Más recientes</option>
                <option value="precio-asc">Menor precio</option>
                <option value="precio-desc">Mayor precio</option>
              </select>
            </label>
          </div>
          {applied.length > 0 && (
            <div className="applied-filters" aria-label="Filtros aplicados">
              {applied.map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => removeFilter(key)}
                  aria-label={`Quitar filtro ${label}`}
                >
                  {label}
                  <Icon name="close" size={14} />
                </button>
              ))}
              <Link to="/explorar">Limpiar todo</Link>
            </div>
          )}
          {refs.error && <ResourceState {...refs} loading={false} />}
          <ResourceState {...catalog} />
          {catalog.data &&
            (catalog.data.products.length ? (
              <ListingGrid products={catalog.data.products} />
            ) : (
              <CatalogEmpty filtered={applied.length > 0} />
            ))}
          <Pagination
            page={page}
            count={catalog.data?.count ?? 0}
            change={changePage}
          />
        </section>
      </div>
    </div>
  );
}
