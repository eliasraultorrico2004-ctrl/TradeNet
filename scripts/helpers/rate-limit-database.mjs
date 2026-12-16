/**
 * scripts/helpers/rate-limit-database.mjs
 * Escenarios de límites de frecuencia sobre PostgreSQL aislado. Verifica ventanas, identidad, intentos rechazados y reservas de carga.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import assert from "node:assert/strict";

/** Ejecuta los escenarios de ventanas y límites sobre una instancia PGlite proporcionada por el llamador. */
export async function runRateLimitTests(db) {
  /** Genera un UUID determinista de prueba para distinguir propietarios, participantes e intrusos. */
  const uid = (n) => `71000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [seller, buyer, unconfirmed] = [1, 2, 3].map(uid);
  let checks = 0;
  /** Ejecuta la consulta con el rol y UID simulados y restablece el rol al terminar, también si se rechaza el acceso. */
  async function as(role, user, sql, args = []) {
    await db.exec(`set role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    try {
      return await db.query(sql, args);
    } finally {
      await db.exec("reset role");
    }
  }
  /** Ejecuta una consulta parametrizada en la base de PostgreSQL aislada de la prueba. */
  const query = (user, sql, args = []) => as("authenticated", user, sql, args);
  /** Extrae el valor escalar de una consulta para compararlo con el resultado esperado. */
  const scalar = (result) => Object.values(result.rows[0])[0];
  /** Comprueba que la operación se rechace con el error esperado; aceptar una escritura no autorizada hace fallar la prueba. */
  const denied = (work, code = "PT429") =>
    assert.rejects(work, (error) => error.code === code);
  /** Restablece los contadores del escenario en la base aislada para que las ventanas temporales no mezclen pruebas. */
  const clear = () =>
    db.exec("delete from tradenet_private.action_rate_events");
  /** Ejecuta un escenario, comprueba sus aserciones e incrementa el contador solo si se completa sin fallos. */
  async function pass(label, work) {
    await clear();
    await work();
    checks++;
    console.log(`OK ${label}`);
  }
  for (const id of [seller, buyer, unconfirmed]) {
    await db.query(
      "insert into auth.users(id,email_confirmed_at) values($1,$2)",
      [id, id === unconfirmed ? null : new Date().toISOString()],
    );
  }
  const createSql =
    "insert into public.products(title,description,price,category_id,city_id,condition) values('Artículo de prueba','Descripción suficientemente larga de prueba',10,'hogar','la-paz','Usado') returning id";
  // Trusted fixture setup, no budgets charged. All behavioral checks use client roles.
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  const products = [];
  for (let i = 0; i < 7; i++) {
    const product = scalar(
      await db.query(
        "insert into public.products(seller_id,title,description,price,category_id,city_id,condition) values($1,'Artículo preparado','Descripción suficientemente larga para prueba',10,'hogar','la-paz','Usado') returning id",
        [seller],
      ),
    );
    const path = `${seller}/${product}/${uid(30 + i)}.webp`;
    await db.query(
      "insert into storage.objects(bucket_id,name) values('product-images',$1)",
      [path],
    );
    await db.query(
      "insert into public.product_images(product_id,storage_path,position) values($1,$2,0)",
      [product, path],
    );
    await db.query("update public.products set status='activa' where id=$1", [
      product,
    ]);
    products.push(product);
  }
  const conversation = scalar(
    await query(
      buyer,
      "insert into public.conversations(product_id) values($1) returning id",
      [products[0]],
    ),
  );
  /** Inserta un mensaje en la base de prueba para comprobar la ventana de frecuencia y sus efectos. */
  const send = (user, body = "Mensaje legítimo", nonce = crypto.randomUUID()) =>
    query(
      user,
      "insert into public.messages(conversation_id,body,client_nonce) values($1,$2,$3) returning id",
      [conversation, body, nonce],
    );
  /** Lee los eventos registrados del escenario para comprobar conteos y auditoría. */
  const events = (user, action) =>
    db
      .query(
        "select count(*)::integer from tradenet_private.action_rate_events where user_id=$1 and action=$2",
        [user, action],
      )
      .then(scalar);

  await pass(
    "rate limits privados y RPC de imágenes exclusiva del servicio",
    async () => {
      for (const role of ["anon", "authenticated"]) {
        for (const sql of [
          "select * from tradenet_private.action_rate_events",
          "delete from tradenet_private.action_rate_events",
          "select tradenet_private.consume_action_rate($1,'message')",
          "select public.consume_image_rate_limit($1)",
        ]) {
          await denied(
            as(role, buyer, sql, sql.includes("$1") ? [buyer] : []),
            "42501",
          );
        }
      }
      assert.equal(
        scalar(
          await as(
            "service_role",
            null,
            "select public.consume_image_rate_limit($1)",
            [buyer],
          ),
        ),
        0,
      );
      await denied(
        as(
          "service_role",
          null,
          "select tradenet_private.consume_action_rate($1,'image')",
          [buyer],
        ),
        "42501",
      );
      await denied(
        as("service_role", null, "select public.consume_image_rate_limit($1)", [
          unconfirmed,
        ]),
        "42501",
      );
    },
  );
  await pass(
    "30 mensajes por minuto, identidad aislada y reintentos sin doble consumo",
    async () => {
      const nonce = crypto.randomUUID();
      await send(buyer, "Mensaje recuperable", nonce);
      for (let i = 1; i < 30; i++) await send(buyer);
      await denied(send(buyer));
      assert.equal(await events(buyer, "message"), 30);
      await denied(send(buyer, "Mensaje recuperable", nonce), "23505");
      await query(
        buyer,
        "insert into public.messages(conversation_id,body,client_nonce) values($1,'Mensaje recuperable',$2) on conflict(sender_id,client_nonce) do nothing",
        [conversation, nonce],
      );
      assert.equal(await events(buyer, "message"), 30);
      await send(seller);
      assert.equal(await events(seller, "message"), 1);
    },
  );
  await pass(
    "ventanas móviles de minuto y hora, caducidad y limpieza sin esperar",
    async () => {
      await db.query(
        "insert into tradenet_private.action_rate_events(user_id,action,occurred_at) select $1,'message',clock_timestamp()-interval '2 minutes' from generate_series(1,300)",
        [buyer],
      );
      await assert.rejects(
        send(buyer),
        (error) =>
          error.code === "PT429" && JSON.parse(error.detail).retryAfter > 3400,
      );
      await db.query(
        "update tradenet_private.action_rate_events set occurred_at=clock_timestamp()-interval '61 minutes' where user_id=$1",
        [buyer],
      );
      await send(buyer);
      assert.equal(await events(buyer, "message"), 1);
      await db.query(
        "insert into tradenet_private.action_rate_events(user_id,action,occurred_at) select $1,'message',clock_timestamp()-interval '61 seconds' from generate_series(1,29)",
        [buyer],
      );
      await send(buyer); // Older than a minute must not block a new message.
      assert.equal(await events(buyer, "message"), 31);
    },
  );
  await pass(
    "inserciones en lote no saltan el límite ni dejan escrituras parciales",
    async () => {
      const before = scalar(
        await db.query(
          "select count(*)::integer from public.messages where sender_id=$1",
          [buyer],
        ),
      );
      await denied(
        query(
          buyer,
          "insert into public.messages(conversation_id,body) select $1,'Mensaje de lote' from generate_series(1,31)",
          [conversation],
        ),
      );
      assert.equal(await events(buyer, "message"), 0);
      assert.equal(
        scalar(
          await db.query(
            "select count(*)::integer from public.messages where sender_id=$1",
            [buyer],
          ),
        ),
        before,
      );
    },
  );
  await pass(
    "conversaciones nuevas limitadas y existentes recuperables",
    async () => {
      for (const product of products.slice(1, 6))
        await query(
          buyer,
          "insert into public.conversations(product_id) values($1)",
          [product],
        );
      await denied(
        query(
          buyer,
          "insert into public.conversations(product_id) values($1)",
          [products[6]],
        ),
      );
      assert.equal(
        scalar(
          await query(
            buyer,
            "select count(*)::integer from public.conversations where id=$1",
            [conversation],
          ),
        ),
        1,
      );
      assert.equal(await events(buyer, "conversation"), 5);
    },
  );
  await pass(
    "reportes nuevos y heredados comparten cuota; duplicados no la consumen",
    async () => {
      const messages = [];
      for (let i = 0; i < 3; i++) messages.push(scalar(await send(seller)));
      await query(
        buyer,
        "insert into public.reports(product_id,reason,detail) values($1,'other','Prueba heredada')",
        [products[0]],
      );
      const reportSql =
        "select public.submit_safety_report('message',$1,'other','Contenido de prueba')";
      const first = scalar(await query(buyer, reportSql, [messages[0]]));
      await query(buyer, reportSql, [messages[1]]);
      assert.equal(scalar(await query(buyer, reportSql, [messages[0]])), first);
      assert.equal(await events(buyer, "report"), 3);
      await denied(query(buyer, reportSql, [messages[2]]));
    },
  );
  await pass(
    "creación y edición directa de publicaciones/fotos protegidas",
    async () => {
      for (let i = 0; i < 3; i++) await query(buyer, createSql);
      await denied(query(buyer, createSql));
      // Photo position changes and product content share the same edit budget.
      for (let i = 0; i < 30; i++)
        await query(
          seller,
          "update public.product_images set position=$1 where product_id=$2",
          [i % 2 ? 0 : 1, products[0]],
        );
      await denied(
        query(
          seller,
          "update public.products set title='Cambio limitado' where id=$1",
          [products[0]],
        ),
      );
      assert.equal(await events(seller, "product_edit"), 30);
      await query(
        seller,
        "update public.products set title=title where id=$1",
        [products[0]],
      );
      assert.equal(await events(seller, "product_edit"), 30);
    },
  );
  await pass(
    "imágenes: intentos confirmados limitados antes de procesar y sin reinicio por suspensión",
    async () => {
      for (let i = 0; i < 10; i++)
        assert.equal(
          scalar(
            await as(
              "service_role",
              null,
              "select public.consume_image_rate_limit($1)",
              [buyer],
            ),
          ),
          0,
        );
      const retry = scalar(
        await as(
          "service_role",
          null,
          "select public.consume_image_rate_limit($1)",
          [buyer],
        ),
      );
      assert.ok(retry >= 1 && retry <= 60);
      assert.equal(await events(buyer, "image"), 10);
      await db.query(
        "insert into tradenet_private.account_restrictions(user_id,reason) values($1,'Suspensión de prueba')",
        [buyer],
      );
      await denied(
        as("service_role", null, "select public.consume_image_rate_limit($1)", [
          buyer,
        ]),
        "42501",
      );
      await db.query(
        "delete from tradenet_private.account_restrictions where user_id=$1",
        [buyer],
      );
      assert.ok(
        scalar(
          await as(
            "service_role",
            null,
            "select public.consume_image_rate_limit($1)",
            [buyer],
          ),
        ) > 0,
      );
    },
  );
  return checks;
}
