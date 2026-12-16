/**
 * scripts/test-products.mjs
 * Pruebas del servicio de publicaciones con el SDK real. Comprueba filtros, publicación atómica, fotos y recuperación frente a errores.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  createProductService,
  catalogFilters,
  validateListing,
  listingError,
} from "../src/lib/supabase/products.ts";
import { createAccountService } from "../src/lib/supabase/accounts.ts";
import { createProductFixture } from "./helpers/product-fixture.mjs";
import { fixtureOrigin, fixtureKey } from "./helpers/auth-fixture.mjs";

const draft = {
  title: "Cámara con estuche",
  description: "Una cámara cuidada con todos sus accesorios de prueba.",
  category_id: "tecnologia",
  city_id: "la-paz",
  price: "450.50",
  condition: "Usado",
};
/** Construye un File sintético para probar el contrato de subida sin fotografías personales. */
const photo = () => ({
  key: crypto.randomUUID(),
  preview: "local",
  file: new File(["test image content"], "foto.png", { type: "image/png" }),
});
/** Prepara dependencias y datos de prueba aislados; no utiliza cuentas ni tablas del proyecto remoto. */
function setup() {
  const fixture = createProductFixture();
  const client = createClient(fixtureOrigin, fixtureKey, {
    global: { fetch: fixture.fetch },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return {
    fixture,
    client,
    service: createProductService(client),
    accounts: createAccountService(client),
  };
}

test("validación de filtros y campos evita precios inválidos y limita la búsqueda", () => {
  for (const price of ["NaN", "-1", "0", "1e2", "1.001", "1000000000000"])
    assert.throws(() => validateListing({ ...draft, price }));
  assert.throws(() => validateListing({ ...draft, title: "   " }));
  assert.throws(() =>
    catalogFilters(new URLSearchParams({ min: "100", max: "10" })),
  );
  assert.throws(() => catalogFilters(new URLSearchParams({ min: "NaN" })));
  assert.equal(catalogFilters(new URLSearchParams({ pagina: "-1" })).page, 1);
  assert.deepEqual(
    catalogFilters(new URLSearchParams({ q: "CÁMARA usada" })).words,
    ["camara", "usada"],
  );
  assert.match(listingError({ code: "40001" }), /otra ventana/);
});

test("catálogo real del SDK aplica búsqueda, filtros, estado, orden y paginación en el servidor", async () => {
  const { fixture, service } = setup();
  for (let i = 0; i < 27; i++)
    fixture.addImage(
      fixture.addProduct({ title: `Cámara usada ${i}`, price: i + 10 }),
    );
  for (const fields of [
    { status: "borrador" },
    { status: "vendida" },
    { status: "pausada" },
    { hidden_at: new Date().toISOString() },
    { deleted_at: new Date().toISOString() },
    { city_id: "cochabamba" },
    { category_id: "hogar" },
    { condition: "Nuevo" },
  ])
    fixture.addImage(fixture.addProduct(fields));
  const params = new URLSearchParams({
    q: "camara usada",
    categoria: "tecnologia",
    ciudad: "la-paz",
    condicion: "Usado",
    min: "10",
    max: "36",
    orden: "precio-asc",
    pagina: "2",
  });
  const result = await service.catalog(params);
  assert.equal(result.count, 27);
  assert.equal(result.products.length, 7);
  assert.equal(result.products[0].price, 30);
  const query = fixture.requests.at(-1).url.searchParams;
  assert.equal(query.get("offset"), "20");
  assert.equal(query.get("limit"), "20");
  assert.equal(query.getAll("search_text").length, 2);
  assert.equal(query.get("status"), "eq.activa");
  assert.equal(query.get("hidden_at"), "is.null");
  assert.match(query.get("order"), /^price.asc,created_at.desc,id.asc$/);
  await service.catalog(new URLSearchParams({ q: "%_(x),status.eq.activa" }));
  assert.equal(fixture.requests.at(-1).url.searchParams.get("or"), null);
  assert.match(
    fixture.requests.at(-1).url.searchParams.get("search_text"),
    /\\%\\_/,
  );
});

test("borrador, subida y publicación persisten y solo el propietario los administra", async () => {
  const { fixture, service, accounts } = setup();
  await assert.rejects(service.createDraft(draft));
  await accounts.login("ana@example.test", "Prueba-12345");
  const created = await service.createDraft(draft);
  assert.equal(created.status, "borrador");
  assert.equal((await service.catalog(new URLSearchParams())).count, 0);
  await service.save(created, draft, [photo(), photo()], true);
  const product = await service.get(created.id);
  assert.equal(product.status, "activa");
  assert.equal(product.product_images.length, 2);
  assert.equal(
    (await service.catalog(new URLSearchParams(), fixture.firstUserId)).count,
    1,
  );
  const urls = await service.imageUrls(
    product.product_images.map((image) => image.storage_path),
  );
  assert.equal(Object.keys(urls).length, 2);
  await accounts.signOut();
  assert.equal((await service.get(product.id)).title, draft.title);
  await accounts.login("beto@example.test", "Prueba-12345");
  await assert.rejects(service.save(product, draft, [], false), /propias/);
  await assert.rejects(service.changeStatus(product, "pausada"));
  assert.equal((await service.own(fixture.secondUserId, "todas", 1)).count, 0);
});

test("falla de subida o transacción conserva fotos anteriores y limpia archivos nuevos", async () => {
  const { fixture, service, accounts } = setup();
  await accounts.login("ana@example.test", "Prueba-12345");
  const row = await service.createDraft(draft);
  await service.save(row, draft, [photo()], true);
  const product = await service.get(row.id);
  const previous = product.product_images[0].storage_path;
  fixture.failure.save = true;
  await assert.rejects(
    service.save(
      product,
      { ...draft, title: "Nuevo título fallido" },
      [photo()],
      false,
    ),
  );
  assert.equal(fixture.files.size, 1);
  assert.ok(fixture.files.has(previous));
  assert.equal(fixture.products.get(row.id).title, draft.title);
  fixture.failure.save = false;
  fixture.failure.uploadAt = 3;
  await assert.rejects(service.save(product, draft, [photo(), photo()], false));
  assert.equal(fixture.files.size, 1);
  fixture.failure.uploadAt = 0;
  await service.save(product, draft, [photo()], false);
  assert.equal(fixture.files.size, 1);
  assert.equal(fixture.files.has(previous), false);
});

test("portada, reemplazo completo, borradores y control de versión usan la operación atómica", async () => {
  const { fixture, service, accounts } = setup();
  await accounts.login("ana@example.test", "Prueba-12345");
  const created = await service.createDraft(draft);
  await service.save(created, draft, [], false);
  let product = await service.get(created.id);
  assert.equal(product.status, "borrador");
  await service.save(product, draft, Array.from({ length: 5 }, photo), true);
  product = await service.get(created.id);
  const paths = product.product_images.map((image) => image.storage_path);
  const ordered = [...product.product_images].reverse().map((image) => ({
    key: image.id,
    preview: "",
    storagePath: image.storage_path,
  }));
  await service.save(product, draft, ordered, false);
  assert.deepEqual(
    [...fixture.images.values()].map((image) => image.storage_path),
    [...paths].reverse(),
  );
  await assert.rejects(
    service.save(product, draft, ordered, false),
    (error) => error.code === "40001",
  );
  product = await service.get(created.id);
  await service.save(product, draft, Array.from({ length: 5 }, photo), false);
  assert.equal(fixture.images.size, 5);
  assert.equal(fixture.files.size, 5);
  assert.ok(paths.every((path) => !fixture.files.has(path)));
});

test("pausar, reactivar, vender y eliminar retiran productos del catálogo y respetan permisos", async () => {
  const { fixture, service, accounts } = setup();
  await accounts.login("ana@example.test", "Prueba-12345");
  let product = fixture.addProduct();
  fixture.addImage(product);
  product = await service.get(product.id);
  product = await service.changeStatus(product, "pausada");
  assert.equal((await service.catalog(new URLSearchParams())).count, 0);
  await accounts.signOut();
  assert.equal(await service.get(product.id), null);
  await accounts.login("ana@example.test", "Prueba-12345");
  product = await service.changeStatus(product, "activa");
  product = await service.changeStatus(product, "vendida");
  assert.equal((await service.catalog(new URLSearchParams())).count, 0);
  await assert.rejects(service.changeStatus(product, "activa"));
  await service.changeStatus(product, "deleted");
  assert.equal(await service.get(product.id), null);
  assert.equal((await service.own(fixture.firstUserId, "todas", 1)).count, 0);
});

test("errores de fotos, referencias y red se devuelven sin inventar resultados ni borrar la publicación", async () => {
  const { fixture, service, accounts } = setup();
  await accounts.login("ana@example.test", "Prueba-12345");
  const refs = await service.references();
  assert.equal(refs.categories.length, 6);
  assert.equal(refs.cities.length, 10);
  const row = await service.createDraft(draft);
  await assert.rejects(service.save(row, draft, [], true));
  await assert.rejects(
    service.save(
      row,
      draft,
      [
        {
          ...photo(),
          file: new File(["x"], "mal.svg", { type: "image/svg+xml" }),
        },
      ],
      true,
    ),
  );
  fixture.failure.catalog = true;
  await assert.rejects(service.catalog(new URLSearchParams()));
  fixture.failure.catalog = false;
  await service.save(row, draft, [photo()], true);
  let product = await service.get(row.id);
  fixture.failure.cleanup = true;
  const saved = await service.save(product, draft, [photo()], false);
  assert.equal(saved.cleanupPending, true);
  fixture.failure.sign = true;
  await assert.rejects(service.imageUrls(["path"]));
  assert.equal(await service.get("no-es-un-uuid"), null);
});
