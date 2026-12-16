/**
 * src/pages/PublishPage.tsx
 * Editor de publicación con previsualización. Gestiona borrador, datos, orden de hasta cinco fotos, guardado atómico y limpieza de recursos locales.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { sortedImages } from "../lib/supabase/products";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "../app/useAuth";
import {
  productService,
  useProductImageUrls,
  useProductResource,
} from "../app/useProducts";
import {
  listingError,
  validateListing,
  validatePhoto,
} from "../lib/supabase/products";
import type {
  Listing,
  ListingDraft,
  PhotoDraft,
  ProductRow,
} from "../lib/supabase/products";
import { money } from "../lib/catalog";
import { readImage } from "../lib/images";
import { Icon } from "../components/Icon";
import { EmptyState, Notice, PageHeading } from "../components/Ui";
import { ListingImage, ResourceState } from "../components/Listing";

/** Comprueba acceso al borrador o publicación propia antes de montar el editor. */
export function PublishPage() {
  const { id } = useParams();
  const { session } = useAuth();
  const resource = useProductResource(`edit:${id ?? "new"}`, () =>
    id ? productService().get(id) : Promise.resolve(null),
  );
  if (resource.loading || resource.error)
    return (
      <div className="container inner-page">
        <ResourceState {...resource} />
      </div>
    );
  if (id && (!resource.data || resource.data.seller_id !== session?.user.id))
    return (
      <div className="container inner-page">
        <EmptyState
          title="No puedes editar esta publicación"
          headingLevel={1}
          description="Solo puedes administrar artículos disponibles de tu propia cuenta."
          action={
            <Link className="button button-dark" to="/mis-publicaciones">
              Ver mis publicaciones
            </Link>
          }
        />
      </div>
    );
  return <ListingEditor key={id ?? "new"} existing={resource.data} />;
}

/** Gestiona el borrador de datos y fotos, su previsualización y el guardado transaccional con la versión leída. */
function ListingEditor({ existing }: { existing: Listing | null }) {
  const navigate = useNavigate();
  const refs = useProductResource("references", () =>
    productService().references(),
  );
  const record = useRef<ProductRow | null>(existing);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [draft, setDraft] = useState<ListingDraft>({
    title: existing?.title ?? "",
    description: existing?.description ?? "",
    category_id: existing?.category_id ?? "",
    city_id: existing?.city_id ?? "",
    price: existing?.price.toString() ?? "",
    condition: existing?.condition === "Nuevo" ? "Nuevo" : "Usado",
  });
  const [photos, setPhotos] = useState<PhotoDraft[]>(
    existing
      ? sortedImages(existing).map((image) => ({
          key: image.id,
          preview: "",
          storagePath: image.storage_path,
        }))
      : [],
  );
  const { urls, reload: reloadImages } = useProductImageUrls(
    photos.flatMap((photo) => (photo.storagePath ? [photo.storagePath] : [])),
  );
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState("");
  /** Prefiere la previsualización local de una foto nueva y usa la URL firmada para una imagen ya guardada. */
  const photoUrl = (photo: PhotoDraft | undefined) =>
    photo?.preview ||
    (photo?.storagePath ? urls[photo.storagePath] : undefined);
  const canPublish =
    (!existing || existing.status === "borrador") && !existing?.hidden_at;
  /** Actualiza únicamente el campo indicado del borrador local; todavía no escribe en Supabase. */
  const change = (key: keyof ListingDraft, value: string) =>
    setDraft((previous) => ({ ...previous, [key]: value }));

  /** Valida el borrador, crea el registro si hace falta y guarda datos y fotos. Mantiene referencias y errores para reintentar sin repetir cargas válidas. */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || reading || !refs.data) return;
    const activate =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "publish";
    try {
      validateListing(draft);
      if (activate && !photos.length)
        throw new Error("Añade al menos una foto para publicar tu producto.");
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }
    setSaving(true);
    setError("");
    setProgress("Guardando tu publicación y sus fotos…");
    try {
      const service = productService();
      record.current ??= await service.createDraft(draft);
      const result = await service.save(
        record.current,
        draft,
        photos,
        activate,
      );
      if (active.current)
        navigate(
          `/mis-publicaciones?guardado=${result.id}${result.cleanupPending ? "&limpieza=pendiente" : ""}`,
          { replace: true },
        );
    } catch (cause) {
      if (active.current)
        setError(
          `${listingError(cause)}${!existing && record.current ? " Conservamos un borrador en Mis publicaciones; puedes volver a intentar desde aquí." : " Tus cambios siguen en este formulario."}`,
        );
    } finally {
      if (active.current) {
        setSaving(false);
        setProgress("");
      }
    }
  }

  return (
    <div className="container inner-page">
      <PageHeading
        eyebrow="DALE UNA NUEVA HISTORIA"
        title={
          existing
            ? "Tu publicación, al día."
            : "Lo tuyo puede ser su próximo hallazgo."
        }
        description="Los detalles hacen la diferencia. Cuenta qué vendes y muestra cómo es."
      />
      <ResourceState {...refs} />
      {refs.data && (
        <form onSubmit={submit} aria-busy={saving}>
          <fieldset
            className="publish-fields publish-layout"
            disabled={saving || reading}
          >
            <div className="stack-form">
              <section className="panel">
                <div className="form-section-title">
                  <span>01</span>
                  <div>
                    <h2>Cuéntanos qué vendes</h2>
                    <p>Un buen título hace más fácil encontrarte.</p>
                  </div>
                </div>
                <div className="stack-form">
                  <div className="field">
                    <label htmlFor="product-title">Título</label>
                    <input
                      id="product-title"
                      value={draft.title}
                      onChange={(event) => change("title", event.target.value)}
                      required
                      minLength={5}
                      maxLength={100}
                      placeholder="Ej. Bicicleta urbana aro 26"
                    />
                    <small>{draft.title.length}/100 caracteres</small>
                  </div>
                  <div className="field">
                    <label htmlFor="product-description">Descripción</label>
                    <textarea
                      id="product-description"
                      value={draft.description}
                      onChange={(event) =>
                        change("description", event.target.value)
                      }
                      required
                      minLength={20}
                      maxLength={3000}
                      rows={5}
                      placeholder="Estado, medidas, accesorios incluidos y todo lo que ayude a decidir."
                    />
                    <small>
                      {draft.description.length}/3.000 caracteres · Mínimo 20
                    </small>
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="product-category">Categoría</label>
                      <select
                        id="product-category"
                        required
                        value={draft.category_id}
                        onChange={(event) =>
                          change("category_id", event.target.value)
                        }
                      >
                        <option value="">Seleccionar categoría</option>
                        {refs.data.categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="product-condition">Condición</label>
                      <select
                        id="product-condition"
                        value={draft.condition}
                        onChange={(event) =>
                          change("condition", event.target.value)
                        }
                      >
                        <option>Usado</option>
                        <option>Nuevo</option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>
              <section className="panel">
                <div className="form-section-title">
                  <span>02</span>
                  <div>
                    <h2>Una imagen lo cambia todo</h2>
                    <p>Hasta 5 fotos. La primera será tu portada.</p>
                  </div>
                </div>
                <label className="upload-area">
                  <Icon name="upload" size={30} />
                  <strong>
                    {reading ? "Preparando imágenes…" : "Selecciona tus fotos"}
                  </strong>
                  <span>JPEG, PNG o WebP · Hasta 5 MB por foto</span>
                  <input
                    className="sr-only"
                    aria-label="Fotos del producto"
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      event.currentTarget.value = "";
                      if (!files.length) return;
                      if (files.length + photos.length > 5) {
                        setError(
                          "Puedes añadir hasta 5 fotos por publicación.",
                        );
                        return;
                      }
                      setReading(true);
                      try {
                        files.forEach(validatePhoto);
                        const prepared = await Promise.all(
                          files.map(async (file) => ({
                            key: crypto.randomUUID(),
                            file,
                            preview: await readImage(file),
                          })),
                        );
                        if (active.current) {
                          setPhotos((previous) => [...previous, ...prepared]);
                          setError("");
                        }
                      } catch (cause) {
                        if (active.current)
                          setError(
                            cause instanceof Error
                              ? cause.message
                              : "No pudimos leer las fotos.",
                          );
                      } finally {
                        if (active.current) setReading(false);
                      }
                    }}
                  />
                </label>
                {photos.length > 0 && (
                  <div className="photo-editor">
                    {photos.map((photo, index) => (
                      <div key={photo.key}>
                        <ListingImage
                          src={photoUrl(photo)}
                          title={`Foto ${index + 1} de la publicación`}
                        />
                        <button
                          className="photo-remove"
                          type="button"
                          aria-label={`Quitar foto ${index + 1}`}
                          onClick={() =>
                            setPhotos((previous) =>
                              previous.filter((item) => item.key !== photo.key),
                            )
                          }
                        >
                          <Icon name="close" size={14} />
                        </button>
                        <button
                          className="photo-cover"
                          type="button"
                          disabled={index === 0}
                          onClick={() =>
                            setPhotos((previous) => [
                              photo,
                              ...previous.filter(
                                (item) => item.key !== photo.key,
                              ),
                            ])
                          }
                        >
                          {index === 0 ? "Portada" : "Hacer portada"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {photos.some(
                  (photo) => photo.storagePath && !photoUrl(photo),
                ) && (
                  <button
                    className="subtle-button"
                    type="button"
                    onClick={reloadImages}
                  >
                    Volver a cargar fotos guardadas
                  </button>
                )}
                <p className="helper-text">
                  Para publicar necesitas al menos una foto. Puedes guardar un
                  borrador sin fotos.
                </p>
              </section>
              <section className="panel">
                <div className="form-section-title">
                  <span>03</span>
                  <div>
                    <h2>Precio y ubicación</h2>
                    <p>Una moneda. Más oportunidades cerca de ti.</p>
                  </div>
                </div>
                <div className="form-row">
                  <div className="field">
                    <label htmlFor="product-price">
                      Precio en bolivianos (Bs)
                    </label>
                    <input
                      id="product-price"
                      type="number"
                      min="0.01"
                      max="999999999999.99"
                      step="0.01"
                      required
                      value={draft.price}
                      onChange={(event) => change("price", event.target.value)}
                      placeholder="0,00"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="product-city">Ciudad</label>
                    <select
                      id="product-city"
                      required
                      value={draft.city_id}
                      onChange={(event) =>
                        change("city_id", event.target.value)
                      }
                    >
                      <option value="">Seleccionar ciudad</option>
                      {refs.data.cities.map((city) => (
                        <option key={city.id} value={city.id}>
                          {city.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="helper-text">
                  Mostramos tu ciudad, nunca una dirección exacta.
                </p>
              </section>
              {existing?.hidden_at && (
                <Notice>
                  La publicación está oculta por moderación. Editarla no la
                  vuelve a mostrar en el catálogo.
                </Notice>
              )}
              {existing?.status === "vendida" && (
                <Notice>
                  La venta finalizó. Puedes corregir los detalles, pero no
                  reactivar esta publicación.
                </Notice>
              )}
              <div className="form-actions">
                <Link
                  className="button button-outline"
                  to="/mis-publicaciones"
                  aria-disabled={saving}
                  onClick={(event) => {
                    if (saving) event.preventDefault();
                  }}
                >
                  Cancelar
                </Link>
                <button
                  className="button button-outline"
                  type="submit"
                  value="save"
                >
                  {saving
                    ? "Guardando…"
                    : canPublish
                      ? "Guardar borrador"
                      : "Guardar cambios"}
                </button>
                {canPublish && (
                  <button
                    className="button button-dark"
                    type="submit"
                    value="publish"
                  >
                    Publicar producto
                    <Icon name="arrow" size={18} />
                  </button>
                )}
              </div>
              {progress && <Notice>{progress}</Notice>}
              {error && <Notice error>{error}</Notice>}
            </div>
            <aside className="publish-preview">
              <p className="eyebrow">ASÍ SE VERÁ TU PRODUCTO</p>
              <div className="product-card">
                <ListingImage
                  src={photoUrl(photos[0])}
                  emptyLabel={
                    photos.length
                      ? "Foto no disponible"
                      : "Añade una foto para la portada"
                  }
                  title={draft.title || "Vista previa del producto"}
                />
                <div className="product-card-body">
                  <p className="product-price">
                    {money(Number(draft.price) || 0)}
                  </p>
                  <h3>{draft.title || "El título de tu próximo hallazgo"}</h3>
                  <p className="product-location">
                    <Icon name="pin" size={14} />
                    {refs.data.cities.find((city) => city.id === draft.city_id)
                      ?.name || "Tu ciudad"}{" "}
                    · {draft.condition}
                  </p>
                </div>
              </div>
              <p className="helper-text">
                Al publicar, el producto aparecerá en el catálogo para toda la
                comunidad.
              </p>
            </aside>
          </fieldset>
        </form>
      )}
    </div>
  );
}
