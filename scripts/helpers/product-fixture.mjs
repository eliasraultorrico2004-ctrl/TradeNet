/**
 * scripts/helpers/product-fixture.mjs
 * Contrato HTTP de catálogo y publicación para el SDK real. La semántica de RLS se prueba aparte con PostgreSQL, no se deduce de este simulador.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
// HTTP contract fixture for the real SDK. SQL/RLS behavior is independently tested in test-database.mjs.
import {
  createAuthFixture,
  firstUserId,
  secondUserId,
} from "./auth-fixture.mjs";
import { categories as categoryConfig } from "../../src/config/market.ts";

/** Extiende Auth con productos, fotos y endpoints locales de publicación y catálogo. */
export function createProductFixture() {
  const auth = createAuthFixture();
  const categories = categoryConfig.map((category, index) => ({
    id: category.id,
    name: category.name,
    sort_order: index,
  }));
  const cities = [
    ["la-paz", "La Paz"],
    ["el-alto", "El Alto"],
    ["santa-cruz", "Santa Cruz de la Sierra"],
    ["cochabamba", "Cochabamba"],
    ["sucre", "Sucre"],
    ["oruro", "Oruro"],
    ["potosi", "Potosí"],
    ["tarija", "Tarija"],
    ["trinidad", "Trinidad"],
    ["cobija", "Cobija"],
  ].map(([id, name]) => ({ id, name, country_code: "BO" }));
  const products = new Map();
  const images = new Map();
  const requests = [];
  const failure = {
    catalog: false,
    save: false,
    uploadAt: 0,
    cleanup: false,
    sign: false,
  };
  let uploads = 0;
  let clock = Date.now();
  /** Avanza el reloj sintético para producir un orden determinista entre registros de prueba. */
  const timestamp = () => new Date(++clock).toISOString();
  /** Normaliza el texto de búsqueda de los productos sintéticos como espera la consulta del SDK. */
  const normalized = (text) =>
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  /** Construye la respuesta JSON del contrato local, incluyendo conteo cuando se requiere paginación. */
  const response = (data, status = 200, count) =>
    new Response(data === undefined ? null : JSON.stringify(data), {
      status,
      headers: {
        "content-type": "application/json",
        "x-supabase-api-version": "2024-01-01",
        ...(count === undefined
          ? {}
          : { "content-range": `0-${Math.max(0, count - 1)}/${count}` }),
      },
    });
  /** Simula un rechazo de la API con código PostgreSQL/PostgREST para probar el manejo de errores. */
  const error = (code = "42501", status = 403) =>
    response({ code, message: "isolated fixture rejection" }, status);
  /** Comprueba propiedad y cuenta confirmada dentro del modelo simulado. */
  const owner = (id, userId) =>
    products.get(id)?.seller_id === userId &&
    !!auth.users.get(userId)?.email_confirmed_at;
  /** Decide qué publicación expone este transporte local según propietario y estado. */
  const readable = (product, userId) =>
    product.seller_id === userId ||
    (!product.deleted_at &&
      !product.hidden_at &&
      ["activa", "vendida"].includes(product.status));
  /** Completa las relaciones de una publicación con fotos, categoría, ciudad y perfil sintéticos. */
  const joined = (product) => ({
    ...product,
    product_images: [...images.values()]
      .filter((image) => image.product_id === product.id)
      .map((image) => ({ ...image })),
    categories: categories.find((item) => item.id === product.category_id),
    cities: cities.find((item) => item.id === product.city_id),
    profiles: { ...auth.profiles.get(product.seller_id) },
  });
  /** Inserta una publicación sintética en memoria y devuelve el registro para preparar el escenario. */
  const addProduct = (fields = {}) => {
    const date = timestamp();
    const id = crypto.randomUUID();
    const product = {
      id,
      seller_id: firstUserId,
      title: "Cámara de prueba",
      description: "Una cámara de prueba con accesorios y estuche.",
      category_id: "tecnologia",
      city_id: "la-paz",
      price: 450,
      currency: "BOB",
      condition: "Usado",
      status: "activa",
      hidden_at: null,
      hidden_reason: null,
      deleted_at: null,
      created_at: date,
      updated_at: date,
      ...fields,
    };
    product.search_text = normalized(`${product.title} ${product.description}`);
    products.set(id, product);
    return product;
  };
  /** Asocia una imagen sintética al producto y registra su ruta en el almacenamiento local de prueba. */
  const addImage = (product, position = 0) => {
    const path = `${product.seller_id}/${product.id}/${crypto.randomUUID()}.png`;
    auth.files.add(path);
    const image = {
      id: crypto.randomUUID(),
      product_id: product.id,
      storage_path: path,
      position,
      created_at: timestamp(),
    };
    images.set(image.id, image);
    return image;
  };
  /** Interpreta los filtros PostgREST usados por las pruebas sobre una colección en memoria. */
  function filter(rows, params) {
    return rows.filter((row) =>
      [...params].every(([key, value]) => {
        if (["select", "order", "limit", "offset"].includes(key)) return true;
        if (value === "is.null") return row[key] === null;
        if (value.startsWith("eq.")) return String(row[key]) === value.slice(3);
        if (value.startsWith("gte."))
          return Number(row[key]) >= Number(value.slice(4));
        if (value.startsWith("lte."))
          return Number(row[key]) <= Number(value.slice(4));
        if (value.startsWith("ilike.")) {
          const raw = value.slice(6);
          const word = raw.slice(1, -1).replace(/\\([\\%_])/g, "$1");
          return String(row[key]).toLowerCase().includes(word.toLowerCase());
        }
        return true;
      }),
    );
  }
  /** Responde al contrato HTTP del SDK con mapas y permisos simulados; la seguridad efectiva se verifica además en SQL. */
  async function fetchFixture(input, options = {}) {
    const url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
    );
    const headers = new Headers(options.headers);
    const method = options.method ?? "GET";
    let body = options.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {}
    }
    let userId = null;
    try {
      userId = JSON.parse(
        Buffer.from(
          headers
            .get("authorization")
            .replace(/^Bearer /i, "")
            .split(".")[1],
          "base64url",
        ).toString(),
      ).sub;
    } catch {}
    requests.push({ url, method, body, headers });
    if (
      url.pathname === "/functions/v1/process-image" &&
      body instanceof FormData &&
      body.get("bucket") === "product-images"
    ) {
      const productId = String(body.get("product_id"));
      if (!owner(productId, userId) || ++uploads === failure.uploadAt)
        return error();
      const path = `${userId}/${productId}/${crypto.randomUUID()}.webp`;
      auth.files.add(path);
      return response({ path, bytes: 100, contentType: "image/webp" });
    }
    if (url.pathname === "/rest/v1/categories") return response(categories);
    if (url.pathname === "/rest/v1/cities") return response(cities);
    if (url.pathname === "/rest/v1/products") {
      if (failure.catalog && ["GET", "HEAD"].includes(method))
        return error("test_offline", 503);
      if (method === "POST") {
        if (!auth.users.get(userId)?.email_confirmed_at) return error();
        const product = addProduct({
          ...body,
          seller_id: userId,
          status: "borrador",
        });
        return response({ ...product });
      }
      let rows = filter(
        [...products.values()].filter((product) => readable(product, userId)),
        url.searchParams,
      );
      if (method === "PATCH") {
        const row = rows.find(
          (product) => owner(product.id, userId) && !product.deleted_at,
        );
        if (!row) return error("PGRST116", 406);
        if (
          (row.status === "vendida" &&
            body.status &&
            body.status !== "vendida") ||
          (row.hidden_at &&
            body.status !== undefined &&
            body.status !== row.status)
        )
          return error("23514", 400);
        if (
          ["activa", "vendida"].includes(body.status) &&
          ![...images.values()].some((image) => image.product_id === row.id)
        )
          return error("23514", 400);
        Object.assign(row, body, { updated_at: timestamp() });
        return response({ ...row });
      }
      const total = rows.length;
      const orders = (url.searchParams.get("order") ?? "id.asc").split(",");
      rows.sort((a, b) => {
        for (const order of orders) {
          const [key, direction] = order.split(".");
          const comparison =
            typeof a[key] === "number"
              ? a[key] - b[key]
              : String(a[key]).localeCompare(String(b[key]));
          if (comparison)
            return direction === "desc" ? -comparison : comparison;
        }
        return 0;
      });
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? 1000);
      return response(
        rows.slice(offset, offset + limit).map(joined),
        200,
        total,
      );
    }
    if (url.pathname === "/rest/v1/product_images") {
      const visible = [...images.values()].filter((image) =>
        readable(products.get(image.product_id), userId),
      );
      return response(filter(visible, url.searchParams));
    }
    if (url.pathname === "/rest/v1/rpc/save_product_details") {
      const product = products.get(body.p_product_id);
      if (!product || !owner(product.id, userId) || product.deleted_at)
        return error();
      if (failure.save) return error("test_save_failed", 400);
      if (body.p_expected_updated_at !== product.updated_at)
        return error("40001", 409);
      const paths = body.p_paths;
      if (
        paths.length > 5 ||
        new Set(paths).size !== paths.length ||
        paths.some(
          (path) =>
            !auth.files.has(path) ||
            !path.startsWith(`${userId}/${product.id}/`),
        ) ||
        (!paths.length && ["activa", "vendida"].includes(body.p_status))
      )
        return error("23514", 400);
      if (product.hidden_at && body.p_status !== product.status) return error();
      if (product.status === "vendida" && body.p_status !== "vendida")
        return error("23514", 400);
      const old = [...images.values()].filter(
        (image) => image.product_id === product.id,
      );
      for (const image of old) images.delete(image.id);
      paths.forEach((path, position) => {
        const image = {
          id:
            old.find((item) => item.storage_path === path)?.id ??
            crypto.randomUUID(),
          product_id: product.id,
          storage_path: path,
          position,
          created_at: timestamp(),
        };
        images.set(image.id, image);
      });
      Object.assign(product, {
        title: body.p_title.trim(),
        description: body.p_description.trim(),
        category_id: body.p_category_id,
        city_id: body.p_city_id,
        price: body.p_price,
        condition: body.p_condition,
        status: body.p_status,
        updated_at: timestamp(),
      });
      product.search_text = normalized(
        `${product.title} ${product.description}`,
      );
      return response({ ...product });
    }
    if (url.pathname === "/storage/v1/object/sign/product-images") {
      if (failure.sign) return error("test_sign_failed", 503);
      return response(
        body.paths.map((path) => {
          const image = [...images.values()].find(
            (item) => item.storage_path === path,
          );
          const product = image
            ? products.get(image.product_id)
            : products.get(path.split("/")[1]);
          const allowed =
            product &&
            (owner(product.id, userId) || (image && readable(product, userId)));
          return auth.files.has(path) && allowed
            ? {
                path,
                signedURL: `/object/sign/product-images/${path}?token=isolated-${Date.now()}`,
              }
            : { path, error: "not available", signedURL: null };
        }),
      );
    }
    if (
      url.pathname.startsWith("/storage/v1/object/product-images/") &&
      method === "POST"
    ) {
      const path = decodeURIComponent(
        url.pathname.slice("/storage/v1/object/product-images/".length),
      );
      if (
        !owner(path.split("/")[1], userId) ||
        path.split("/")[0] !== userId ||
        ++uploads === failure.uploadAt
      )
        return error();
      auth.files.add(path);
      return response({ Key: `product-images/${path}` });
    }
    if (
      url.pathname === "/storage/v1/object/product-images" &&
      method === "DELETE"
    ) {
      if (failure.cleanup) return error("test_cleanup_failed", 503);
      for (const path of body.prefixes) {
        if (
          path.split("/")[0] !== userId ||
          [...images.values()].some((image) => image.storage_path === path)
        )
          return error();
        auth.files.delete(path);
      }
      return response(body.prefixes.map((name) => ({ name })));
    }
    return auth.fetch(input, options);
  }
  return {
    ...auth,
    fetch: fetchFixture,
    products,
    images,
    requests,
    failure,
    categories,
    cities,
    addProduct,
    addImage,
    firstUserId,
    secondUserId,
  };
}
