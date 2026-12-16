/**
 * scripts/test-database.mjs
 * Pruebas de migraciones completas en PostgreSQL PGlite. Los roles y usuarios son locales y se destruyen al finalizar; no toca la base remota.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { runSecurityTests } from "./helpers/security-database.mjs";
import { runRateLimitTests } from "./helpers/rate-limit-database.mjs";

const db = new PGlite({ extensions: { pg_trgm } });
let checks = 0;
/** Genera un UUID determinista de prueba para distinguir propietarios, participantes e intrusos. */
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [seller, buyer, stranger, admin, unconfirmed] = [1, 2, 3, 4, 5].map(uid);
/** Ejecuta la consulta con el rol y UID simulados y restablece el rol al terminar, también si se rechaza el acceso. */
async function as(role, user, sql, params = []) {
  await db.exec(`set role ${role};`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    user ?? "",
  ]);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
/** Ejecuta un escenario, comprueba sus aserciones e incrementa el contador solo si se completa sin fallos. */
async function pass(label, work) {
  await work();
  checks++;
  console.log(`OK ${label}`);
}
/** Comprueba que la operación se rechace con el error esperado; aceptar una escritura no autorizada hace fallar la prueba. */
async function denied(role, user, sql, params, code) {
  await assert.rejects(
    as(role, user, sql, params),
    (e) => !code || e.code === code,
  );
}
/** Extrae el valor escalar de una consulta para compararlo con el resultado esperado. */
const scalar = (result) => Number(Object.values(result.rows[0])[0]);
try {
  await db.exec(
    await readFile(
      new URL("../supabase/tests/bootstrap.sql", import.meta.url),
      "utf8",
    ),
  );
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(dir))
    .filter(
      (f) =>
        f.endsWith(".sql") &&
        !f.includes("processed_image_uploads") &&
        !f.includes("action_rate_limits"),
    )
    .sort())
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  for (const user of [seller, buyer, stranger, admin, unconfirmed])
    await db.query(
      "insert into auth.users(id,email_confirmed_at,raw_user_meta_data) values($1,$2,$3)",
      [
        user,
        user === unconfirmed ? null : new Date().toISOString(),
        JSON.stringify({ display_name: "Persona de prueba", role: "admin" }),
      ],
    );
  await db.query("insert into tradenet_private.admins(user_id) values($1)", [
    admin,
  ]);
  await pass("catálogo de referencia público y perfil automático", async () => {
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.categories")),
      6,
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.cities")),
      10,
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.profiles")),
      5,
    );
  });
  await pass(
    "perfil editable solo por su dueño confirmado y columnas privadas ausentes",
    async () => {
      const change =
        "update public.profiles set display_name=$1 where id=$2 returning id,display_name";
      assert.equal(
        (await as("authenticated", seller, change, ["Nombre propio", seller]))
          .rows[0].display_name,
        "Nombre propio",
      );
      assert.equal(
        (await as("authenticated", stranger, change, ["Nombre ajeno", seller]))
          .rows.length,
        0,
      );
      assert.equal(
        (
          await as("authenticated", unconfirmed, change, [
            "Sin confirmar",
            unconfirmed,
          ])
        ).rows.length,
        0,
      );
      await denied("anon", null, change, ["Anónimo", seller], "42501");
      await denied(
        "authenticated",
        seller,
        "update public.profiles set id=$1 where id=$2",
        [stranger, seller],
        "42501",
      );
      await denied(
        "authenticated",
        seller,
        "update public.profiles set created_at=now() where id=$1",
        [seller],
        "42501",
      );
      await denied("authenticated", seller, change, [" ", seller], "23514");
      await denied(
        "authenticated",
        seller,
        "update public.profiles set avatar_path=$1 where id=$2",
        [`${seller}/${uid(98)}.png`, seller],
        "23514",
      );
      const columns = (
        await db.query(
          "select column_name from information_schema.columns where table_schema='public' and table_name='profiles'",
        )
      ).rows.map((row) => row.column_name);
      assert.equal(columns.includes("email"), false);
      assert.equal(columns.includes("role"), false);
    },
  );
  await pass("RLS activado en todas las tablas del marketplace", async () => {
    const tables = await db.query(
      "select relname,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'",
    );
    assert.equal(tables.rows.length, 11);
    assert(tables.rows.every((t) => t.relrowsecurity));
  });
  await pass("metadatos de usuario no conceden administración", async () => {
    assert.equal(
      (
        await as(
          "authenticated",
          buyer,
          "select tradenet_private.is_admin() as admin",
        )
      ).rows[0].admin,
      false,
    );
    await denied(
      "authenticated",
      buyer,
      "insert into tradenet_private.admins(user_id) values($1)",
      [buyer],
      "42501",
    );
    await denied(
      "authenticated",
      buyer,
      "select public.restore_product($1,$2)",
      [uid(99), "Motivo de prueba"],
      "42501",
    );
  });
  const productSql =
    "insert into public.products(title,description,category_id,city_id,price,condition) values('Artículo de prueba','Una descripción de prueba suficientemente larga','tecnologia','la-paz',450,'Usado') returning id";
  let product;
  await pass("solo cuenta confirmada crea borradores", async () => {
    await denied("anon", null, productSql, [], "42501");
    await denied("authenticated", unconfirmed, productSql, [], "42501");
    product = (await as("authenticated", seller, productSql)).rows[0].id;
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.products")),
      0,
    );
    assert.equal(
      scalar(
        await as(
          "authenticated",
          stranger,
          "select count(*) from public.products",
        ),
      ),
      0,
    );
  });
  await pass(
    "precio positivo, BOB y columnas de propiedad protegidos",
    async () => {
      await denied(
        "authenticated",
        seller,
        "update public.products set price = 0 where id=$1",
        [product],
        "23514",
      );
      await denied(
        "authenticated",
        seller,
        "update public.products set currency='USD' where id=$1",
        [product],
        "42501",
      );
      await denied(
        "authenticated",
        seller,
        "update public.products set seller_id=$2 where id=$1",
        [product, buyer],
        "42501",
      );
      await denied(
        "authenticated",
        seller,
        "update public.products set hidden_at=now() where id=$1",
        [product],
        "42501",
      );
      await denied(
        "authenticated",
        seller,
        "delete from public.products where id=$1",
        [product],
        "42501",
      );
    },
  );
  await pass("publicación ajena no se modifica", async () => {
    assert.equal(
      (
        await as(
          "authenticated",
          stranger,
          "update public.products set title='Intento no permitido' where id=$1 returning id",
          [product],
        )
      ).rows.length,
      0,
    );
  });
  await pass("no se publica sin una foto real en Storage", async () => {
    await denied(
      "authenticated",
      seller,
      "update public.products set status='activa' where id=$1",
      [product],
      "23514",
    );
    await denied(
      "authenticated",
      seller,
      "insert into public.product_images(product_id,storage_path,position) values($1,$2,0)",
      [product, `${seller}/${product}/${uid(20)}.png`],
      "23514",
    );
  });
  const imagePath = `${seller}/${product}/${uid(21)}.png`;
  await pass("carpetas de Storage aisladas por propietario", async () => {
    await denied(
      "authenticated",
      stranger,
      "insert into storage.objects(bucket_id,name) values('product-images',$1)",
      [imagePath],
      "42501",
    );
    await as(
      "authenticated",
      seller,
      "insert into storage.objects(bucket_id,name) values('product-images',$1)",
      [imagePath],
    );
    await as(
      "authenticated",
      seller,
      "insert into public.product_images(product_id,storage_path,position) values($1,$2,0)",
      [product, imagePath],
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from storage.objects")),
      0,
    );
    await as(
      "authenticated",
      seller,
      "update public.products set status='activa' where id=$1",
      [product],
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.products")),
      1,
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from storage.objects")),
      1,
    );
  });
  await pass(
    "foto activa no se borra ni se reemplaza por fuera del catálogo",
    async () => {
      await denied(
        "authenticated",
        seller,
        "delete from public.product_images where product_id=$1",
        [product],
        "23514",
      );
      assert.equal(
        (
          await as(
            "authenticated",
            seller,
            "delete from storage.objects where name=$1 returning id",
            [imagePath],
          )
        ).rows.length,
        0,
      );
      assert.equal(
        (
          await as(
            "authenticated",
            seller,
            "update storage.objects set name=name||'.png' where name=$1 returning id",
            [imagePath],
          )
        ).rows.length,
        0,
      );
    },
  );
  await pass(
    "máximo cinco fotos, portada y reordenamiento sin duplicados",
    async () => {
      for (let position = 1; position < 5; position++) {
        const path = `${seller}/${product}/${uid(21 + position)}.png`;
        await as(
          "authenticated",
          seller,
          "insert into storage.objects(bucket_id,name) values('product-images',$1)",
          [path],
        );
        await as(
          "authenticated",
          seller,
          "insert into public.product_images(product_id,storage_path,position) values($1,$2,$3)",
          [product, path, position],
        );
      }
      const extra = `${seller}/${product}/${uid(26)}.png`;
      await as(
        "authenticated",
        seller,
        "insert into storage.objects(bucket_id,name) values('product-images',$1)",
        [extra],
      );
      await denied(
        "authenticated",
        seller,
        "insert into public.product_images(product_id,storage_path,position) values($1,$2,5)",
        [product, extra],
        "23514",
      );
      const images = (
        await as(
          "authenticated",
          seller,
          "select id from public.product_images where product_id=$1 order by position",
          [product],
        )
      ).rows
        .map((row) => row.id)
        .reverse();
      await as(
        "authenticated",
        seller,
        "select public.reorder_product_images($1,$2::uuid[])",
        [product, images],
      );
      assert.deepEqual(
        (
          await as(
            "authenticated",
            seller,
            "select id from public.product_images where product_id=$1 order by position",
            [product],
          )
        ).rows.map((row) => row.id),
        images,
      );
      await denied(
        "authenticated",
        stranger,
        "select public.reorder_product_images($1,$2::uuid[])",
        [product, images],
        "42501",
      );
      await denied(
        "authenticated",
        seller,
        "select public.reorder_product_images($1,$2::uuid[])",
        [product, [images[0], images[0]]],
        "23514",
      );
      assert.equal(
        scalar(await as("anon", null, "select count(*) from storage.objects")),
        5,
      );
    },
  );
  await pass("pausar retira fotos y reactivar recupera el acceso", async () => {
    await as(
      "authenticated",
      seller,
      "update public.products set status='pausada' where id=$1",
      [product],
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.products")),
      0,
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from storage.objects")),
      0,
    );
    await as(
      "authenticated",
      seller,
      "update public.products set status='activa' where id=$1",
      [product],
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from storage.objects")),
      5,
    );
  });
  await pass("favoritos privados y sin duplicados", async () => {
    await as(
      "authenticated",
      buyer,
      "insert into public.favorites(product_id) values($1)",
      [product],
    );
    await denied(
      "authenticated",
      buyer,
      "insert into public.favorites(product_id) values($1)",
      [product],
      "23505",
    );
    assert.equal(
      scalar(
        await as(
          "authenticated",
          stranger,
          "select count(*) from public.favorites",
        ),
      ),
      0,
    );
    await denied("anon", null, "select * from public.favorites", [], "42501");
  });
  let conversation;
  await pass("conversación solo entre comprador y vendedor", async () => {
    await denied(
      "authenticated",
      seller,
      "insert into public.conversations(product_id) values($1)",
      [product],
      "42501",
    );
    conversation = (
      await as(
        "authenticated",
        buyer,
        "insert into public.conversations(product_id) values($1) returning id",
        [product],
      )
    ).rows[0].id;
    await denied(
      "authenticated",
      buyer,
      "insert into public.conversations(product_id) values($1)",
      [product],
      "23505",
    );
    assert.equal(
      scalar(
        await as(
          "authenticated",
          stranger,
          "select count(*) from public.conversations",
        ),
      ),
      0,
    );
  });
  await pass(
    "mensajes privados, remitente protegido y texto limitado",
    async () => {
      await as(
        "authenticated",
        buyer,
        "insert into public.messages(conversation_id,body) values($1,'Mensaje ficticio')",
        [conversation],
      );
      assert.equal(
        scalar(
          await as(
            "authenticated",
            seller,
            "select count(*) from public.messages",
          ),
        ),
        1,
      );
      assert.equal(
        scalar(
          await as(
            "authenticated",
            stranger,
            "select count(*) from public.messages",
          ),
        ),
        0,
      );
      assert.equal(
        scalar(
          await as(
            "authenticated",
            admin,
            "select count(*) from public.messages",
          ),
        ),
        0,
      );
      await denied(
        "authenticated",
        stranger,
        "insert into public.messages(conversation_id,body) values($1,'Intruso')",
        [conversation],
        "42501",
      );
      await denied(
        "authenticated",
        buyer,
        "insert into public.messages(conversation_id,sender_id,body) values($1,$2,'Suplantación')",
        [conversation, seller],
        "42501",
      );
      await denied(
        "authenticated",
        buyer,
        "insert into public.messages(conversation_id,body) values($1,$2)",
        [conversation, "x".repeat(2001)],
        "23514",
      );
    },
  );
  let report;
  await pass("reportes limitados y privados", async () => {
    report = (
      await as(
        "authenticated",
        buyer,
        "insert into public.reports(product_id,reason) values($1,'other') returning id",
        [product],
      )
    ).rows[0].id;
    await denied(
      "authenticated",
      buyer,
      "insert into public.reports(product_id,reason) values($1,'other')",
      [product],
      "23505",
    );
    await denied(
      "authenticated",
      seller,
      "insert into public.reports(product_id,reason) values($1,'other')",
      [product],
      "42501",
    );
    assert.equal(
      scalar(
        await as(
          "authenticated",
          stranger,
          "select count(*) from public.reports",
        ),
      ),
      0,
    );
    await denied(
      "authenticated",
      buyer,
      "update public.reports set status='descartado' where id=$1",
      [report],
      "42501",
    );
  });
  await pass("moderación oculta también los archivos", async () => {
    await denied(
      "authenticated",
      buyer,
      "select public.moderate_report($1,'oculto','Motivo de prueba')",
      [report],
      "42501",
    );
    await as(
      "authenticated",
      admin,
      "select public.moderate_report($1,'oculto','Motivo de prueba')",
      [report],
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.products")),
      0,
    );
    assert.equal(
      scalar(
        await as("anon", null, "select count(*) from public.product_images"),
      ),
      0,
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from storage.objects")),
      0,
    );
    assert.equal(
      scalar(
        await as(
          "authenticated",
          seller,
          "select count(*) from public.products",
        ),
      ),
      1,
    );
    await denied(
      "authenticated",
      seller,
      "update public.products set status='pausada' where id=$1",
      [product],
      "42501",
    );
    await denied(
      "authenticated",
      seller,
      "update public.products set hidden_at=null where id=$1",
      [product],
      "42501",
    );
    await as(
      "authenticated",
      seller,
      "update public.products set title='Título corregido por el vendedor' where id=$1",
      [product],
    );
    assert.equal(
      scalar(await as("anon", null, "select count(*) from public.products")),
      0,
    );
  });
  await pass(
    "restauración solo administrativa y registro de auditoría",
    async () => {
      await as(
        "authenticated",
        admin,
        "select public.restore_product($1,'Revisión completada')",
        [product],
      );
      assert.equal(
        scalar(await as("anon", null, "select count(*) from public.products")),
        1,
      );
      assert.equal(
        scalar(
          await db.query(
            "select count(*) from tradenet_private.moderation_events",
          ),
        ),
        2,
      );
    },
  );
  await pass(
    "venta conserva historial pero bloquea nuevas conversaciones",
    async () => {
      await as(
        "authenticated",
        seller,
        "update public.products set status='vendida' where id=$1",
        [product],
      );
      await denied(
        "authenticated",
        stranger,
        "insert into public.conversations(product_id) values($1)",
        [product],
        "42501",
      );
      await as(
        "authenticated",
        buyer,
        "insert into public.messages(conversation_id,body) values($1,'Seguimiento de compra')",
        [conversation],
      );
      await denied(
        "authenticated",
        seller,
        "update public.products set status='activa' where id=$1",
        [product],
        "23514",
      );
    },
  );
  await pass(
    "borrado lógico retira archivos sin borrar el historial",
    async () => {
      await as(
        "authenticated",
        seller,
        "update public.products set deleted_at=now() where id=$1",
        [product],
      );
      assert.equal(
        scalar(await as("anon", null, "select count(*) from public.products")),
        0,
      );
      assert.equal(
        scalar(await as("anon", null, "select count(*) from storage.objects")),
        0,
      );
      assert.equal(
        scalar(
          await as(
            "authenticated",
            buyer,
            "select count(*) from public.messages",
          ),
        ),
        2,
      );
      assert.equal(
        (
          await as(
            "authenticated",
            seller,
            "update public.products set deleted_at=null where id=$1 returning id",
            [product],
          )
        ).rows.length,
        0,
      );
    },
  );
  await pass(
    "avatar público solo después de vincularlo al perfil",
    async () => {
      const path = `${buyer}/${uid(30)}.png`;
      await as(
        "authenticated",
        buyer,
        "insert into storage.objects(bucket_id,name) values('avatars',$1)",
        [path],
      );
      assert.equal(
        scalar(
          await as(
            "anon",
            null,
            "select count(*) from storage.objects where bucket_id='avatars'",
          ),
        ),
        0,
      );
      await as(
        "authenticated",
        buyer,
        "update public.profiles set avatar_path=$1 where id=$2",
        [path, buyer],
      );
      assert.equal(
        scalar(
          await as(
            "anon",
            null,
            "select count(*) from storage.objects where bucket_id='avatars'",
          ),
        ),
        1,
      );
      await denied(
        "authenticated",
        seller,
        "update public.profiles set avatar_path=$1 where id=$2",
        [path, seller],
        "23514",
      );
      assert.equal(
        (
          await as(
            "authenticated",
            stranger,
            "update public.profiles set display_name='Nombre ajeno' where id=$1 returning id",
            [buyer],
          )
        ).rows.length,
        0,
      );
    },
  );
  let atomicProduct;
  let atomicVersion;
  let atomicPaths;
  const atomicSql =
    "select * from public.save_product_details($1,$2,$3,$4,$5,$6,$7,$8::text[],$9,$10::timestamptz)";
  /** Construye los argumentos de la RPC de guardado para el caso SQL que se está comprobando. */
  const atomicArgs = (paths, status = "activa", version = atomicVersion) => [
    atomicProduct,
    "Cámara de prueba",
    "Una descripción para comprobar el guardado de fotografías.",
    "tecnologia",
    "la-paz",
    123.45,
    "Usado",
    paths,
    status,
    version,
  ];
  await pass(
    "guardado atómico requiere dueño confirmado y no permite ejecución anónima",
    async () => {
      const row = (await as("authenticated", seller, productSql)).rows[0];
      atomicProduct = row.id;
      atomicVersion = (
        await as(
          "authenticated",
          seller,
          "select updated_at from public.products where id=$1",
          [atomicProduct],
        )
      ).rows[0].updated_at;
      await denied(
        "anon",
        null,
        atomicSql,
        atomicArgs([], "borrador"),
        "42501",
      );
      await denied(
        "authenticated",
        buyer,
        atomicSql,
        atomicArgs([], "borrador"),
        "42501",
      );
      await denied(
        "authenticated",
        unconfirmed,
        atomicSql,
        atomicArgs([], "borrador"),
        "42501",
      );
      atomicPaths = Array.from(
        { length: 5 },
        (_, i) => `${seller}/${atomicProduct}/${uid(200 + i)}.png`,
      );
      for (const path of atomicPaths)
        await as(
          "authenticated",
          seller,
          "insert into storage.objects(bucket_id,name) values('product-images',$1)",
          [path],
        );
    },
  );
  await pass(
    "publicación con cinco fotos y búsqueda sin tildes bajo RLS",
    async () => {
      const saved = (
        await as("authenticated", seller, atomicSql, atomicArgs(atomicPaths))
      ).rows[0];
      atomicVersion = saved.updated_at;
      assert.equal(saved.status, "activa");
      assert.match(saved.search_text, /camara/);
      assert.equal(
        scalar(
          await as(
            "anon",
            null,
            "select count(*) from public.products where search_text ilike '%camara%' and status='activa' and hidden_at is null and deleted_at is null",
          ),
        ),
        1,
      );
      await denied(
        "authenticated",
        seller,
        "update public.products set search_text='texto falso' where id=$1",
        [atomicProduct],
        "428C9",
      );
    },
  );
  await pass(
    "reordenamiento y reemplazo completo de cinco fotos sin perder la imagen final",
    async () => {
      atomicPaths.reverse();
      atomicVersion = (
        await as("authenticated", seller, atomicSql, atomicArgs(atomicPaths))
      ).rows[0].updated_at;
      assert.deepEqual(
        (
          await as(
            "authenticated",
            seller,
            "select storage_path from public.product_images where product_id=$1 order by position",
            [atomicProduct],
          )
        ).rows.map((row) => row.storage_path),
        atomicPaths,
      );
      const replacement = Array.from(
        { length: 5 },
        (_, i) => `${seller}/${atomicProduct}/${uid(220 + i)}.webp`,
      );
      for (const path of replacement)
        await as(
          "authenticated",
          seller,
          "insert into storage.objects(bucket_id,name) values('product-images',$1)",
          [path],
        );
      atomicVersion = (
        await as("authenticated", seller, atomicSql, atomicArgs(replacement))
      ).rows[0].updated_at;
      atomicPaths = replacement;
      assert.deepEqual(
        (
          await as(
            "authenticated",
            seller,
            "select storage_path from public.product_images where product_id=$1 order by position",
            [atomicProduct],
          )
        ).rows.map((row) => row.storage_path),
        replacement,
      );
    },
  );
  await pass(
    "fallos, fotos inexistentes y versiones antiguas revierten toda la edición",
    async () => {
      const before = (
        await as(
          "authenticated",
          seller,
          "select title,updated_at from public.products where id=$1",
          [atomicProduct],
        )
      ).rows[0];
      const invalid = atomicArgs([
        atomicPaths[0],
        `${seller}/${atomicProduct}/${uid(999)}.png`,
      ]);
      invalid[1] = "Título que no debe guardarse";
      await denied("authenticated", seller, atomicSql, invalid, "23514");
      await denied(
        "authenticated",
        seller,
        atomicSql,
        atomicArgs([atomicPaths[0], atomicPaths[0]]),
        "23514",
      );
      await denied("authenticated", seller, atomicSql, atomicArgs([]), "23514");
      await denied(
        "authenticated",
        seller,
        atomicSql,
        atomicArgs(atomicPaths, "activa", new Date(0)),
        "40001",
      );
      assert.equal(
        (
          await as(
            "authenticated",
            seller,
            "select title from public.products where id=$1",
            [atomicProduct],
          )
        ).rows[0].title,
        before.title,
      );
      assert.deepEqual(
        (
          await as(
            "authenticated",
            seller,
            "select storage_path from public.product_images where product_id=$1 order by position",
            [atomicProduct],
          )
        ).rows.map((row) => row.storage_path),
        atomicPaths,
      );
      await denied(
        "authenticated",
        seller,
        "update public.product_images set storage_path=$1 where product_id=$2 and position=0",
        [`${buyer}/${atomicProduct}/${uid(888)}.png`, atomicProduct],
        "23514",
      );
    },
  );
  await pass(
    "edición conserva ocultamiento administrativo y venta no se reactiva",
    async () => {
      await db.query(
        "update public.products set hidden_at=now(),hidden_reason='Revisión de prueba' where id=$1",
        [atomicProduct],
      );
      atomicVersion = (
        await as(
          "authenticated",
          seller,
          "select updated_at from public.products where id=$1",
          [atomicProduct],
        )
      ).rows[0].updated_at;
      atomicVersion = (
        await as("authenticated", seller, atomicSql, atomicArgs(atomicPaths))
      ).rows[0].updated_at;
      assert.equal(
        scalar(
          await as(
            "anon",
            null,
            "select count(*) from public.products where id=$1",
            [atomicProduct],
          ),
        ),
        0,
      );
      await db.query(
        "update public.products set hidden_at=null,hidden_reason=null where id=$1",
        [atomicProduct],
      );
      await as(
        "authenticated",
        seller,
        "update public.products set status='vendida' where id=$1",
        [atomicProduct],
      );
      atomicVersion = (
        await as(
          "authenticated",
          seller,
          "select updated_at from public.products where id=$1",
          [atomicProduct],
        )
      ).rows[0].updated_at;
      await denied(
        "authenticated",
        seller,
        atomicSql,
        atomicArgs(atomicPaths),
        "23514",
      );
      atomicVersion = (
        await as(
          "authenticated",
          seller,
          atomicSql,
          atomicArgs([...atomicPaths].reverse(), "vendida"),
        )
      ).rows[0].updated_at;
      await as(
        "authenticated",
        seller,
        "update public.products set deleted_at=now() where id=$1",
        [atomicProduct],
      );
      await denied(
        "authenticated",
        seller,
        atomicSql,
        atomicArgs(atomicPaths, "vendida"),
        "42501",
      );
    },
  );
  await pass(
    "envíos con nonce único conservan remitente y fecha del servidor",
    async () => {
      const nonce = uid(9901);
      const sql =
        "insert into public.messages(conversation_id,body,client_nonce) values($1,$2,$3) returning *";
      const row = (
        await as("authenticated", buyer, sql, [
          conversation,
          "Reintento seguro",
          nonce,
        ])
      ).rows[0];
      assert.equal(row.sender_id, buyer);
      assert.equal(row.client_nonce, nonce);
      for (const body of ["\t\r\n", "x".repeat(2000) + " "])
        await denied(
          "authenticated",
          buyer,
          sql,
          [conversation, body, uid(9902)],
          "23514",
        );
      assert.equal(
        (
          await as("authenticated", buyer, sql, [
            conversation,
            "x".repeat(2000),
            uid(9903),
          ])
        ).rows[0].body.length,
        2000,
      );
      await denied(
        "authenticated",
        buyer,
        sql,
        [conversation, "Reintento seguro", nonce],
        "23505",
      );
      assert.equal(
        (
          await as("authenticated", seller, sql, [
            conversation,
            "Otro remitente",
            nonce,
          ])
        ).rows[0].sender_id,
        seller,
      );
      await denied(
        "authenticated",
        buyer,
        "insert into public.messages(conversation_id,body,client_nonce,created_at) values($1,'Fecha falsa',$2,now())",
        [conversation, uid(9902)],
        "42501",
      );
      await denied(
        "authenticated",
        buyer,
        "update public.messages set body='Editado' where id=$1",
        [row.id],
        "42501",
      );
    },
  );
  await pass(
    "historial privado pagina con empates sin omitir ni duplicar mensajes",
    async () => {
      for (let n = 0; n < 123; n++)
        await db.query(
          "insert into public.messages(conversation_id,sender_id,body,created_at) values($1,$2,$3,'2030-01-01T00:00:00Z')",
          [conversation, buyer, `Historial ${n}`],
        );
      const sql =
        "select * from public.list_conversation_messages($1,$2,$3,$4,$5)";
      const all = (
        await as(
          "authenticated",
          buyer,
          "select * from public.messages where conversation_id=$1 order by created_at desc,id desc",
          [conversation],
        )
      ).rows;
      let cursor = null;
      const seen = [];
      for (;;) {
        const page = (
          await as("authenticated", seller, sql, [
            conversation,
            cursor?.created_at ?? null,
            cursor?.id ?? null,
            "older",
            50,
          ])
        ).rows;
        seen.push(...page.map((row) => row.id));
        if (page.length < 50) break;
        cursor = page.at(-1);
      }
      assert.deepEqual(
        seen,
        all.map((row) => row.id),
      );
      const first = all.at(-1);
      const forward = (
        await as("authenticated", buyer, sql, [
          conversation,
          first.created_at,
          first.id,
          "newer",
          51,
        ])
      ).rows;
      assert.deepEqual(
        forward.map((row) => row.id),
        all
          .slice()
          .reverse()
          .slice(1, 52)
          .map((row) => row.id),
      );
      for (const outsider of [stranger, admin, unconfirmed])
        assert.equal(
          (
            await as("authenticated", outsider, sql, [
              conversation,
              null,
              null,
              "older",
              51,
            ])
          ).rows.length,
          0,
        );
      await denied(
        "anon",
        null,
        sql,
        [conversation, null, null, "older", 51],
        "42501",
      );
      for (const args of [
        [conversation, null, null, "older", 1000],
        [conversation, null, uid(8), "older", 51],
        [conversation, null, null, "invalid", 51],
      ])
        await denied("authenticated", buyer, sql, args, "22023");
    },
  );
  // Legacy upload contract above; apply the final upload gate before security tests.
  for (const file of (await readdir(dir)).filter((f) =>
    f.includes("processed_image_uploads"),
  ))
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  await runSecurityTests(db);
  for (const file of (await readdir(dir)).filter((f) =>
    f.includes("action_rate_limits"),
  ))
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  const rateChecks = await runRateLimitTests(db);
  console.log(
    `\n${checks + 5 + rateChecks} grupos de PostgreSQL correctos. Los contratos de Auth y Storage se simulan solo en esta base aislada.`,
  );
} finally {
  await db.close();
}
