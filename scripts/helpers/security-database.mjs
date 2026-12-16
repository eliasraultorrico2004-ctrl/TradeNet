/**
 * scripts/helpers/security-database.mjs
 * Escenarios de seguridad comunitaria sobre PostgreSQL aislado. Cambia roles y JWT simulados para comprobar permisos efectivos y evidencia de reportes.
 * Lectura del proyecto y recorridos: docs/guia-codigo/README.md.
 */
import assert from "node:assert/strict";

/** Ejecuta escenarios de bloqueos, suspensión y reportes sobre la base local y devuelve su resultado. */
export async function runSecurityTests(db) {
  /** Genera un UUID determinista de prueba para distinguir propietarios, participantes e intrusos. */
  const uid = (n) => `90000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [seller, buyer, outsider, admin] = [1, 2, 3, 4].map(uid);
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
  /** Comprueba que la operación se rechace con el error esperado; aceptar una escritura no autorizada hace fallar la prueba. */
  const denied = async (role, user, sql, args = []) =>
    assert.rejects(as(role, user, sql, args));
  /** Ejecuta una consulta parametrizada en la base de PostgreSQL aislada de la prueba. */
  const query = async (user, sql, args = []) =>
    as("authenticated", user, sql, args);
  for (const id of [seller, buyer, outsider, admin]) {
    await db.query(
      "insert into auth.users(id,email_confirmed_at,raw_user_meta_data) values($1,now(),$2)",
      [id, { display_name: "Seguridad local" }],
    );
  }
  await db.query("insert into tradenet_private.admins(user_id) values($1)", [
    admin,
  ]);
  const product = (
    await query(
      seller,
      "insert into public.products(title,description,price,category_id,city_id,condition) values('Producto seguro','Descripción suficiente para la prueba',10,'hogar','la-paz','Usado') returning id",
    )
  ).rows[0].id;
  const photo = `${seller}/${product}/${uid(20)}.webp`;
  await db.query(
    "insert into storage.objects(bucket_id,name) values('product-images',$1)",
    [photo],
  );
  await query(
    seller,
    "insert into public.product_images(product_id,storage_path,position) values($1,$2,0)",
    [product, photo],
  );
  await query(
    seller,
    "update public.products set status='activa' where id=$1",
    [product],
  );
  const thread = (
    await query(
      buyer,
      "insert into public.conversations(product_id) values($1) returning id",
      [product],
    )
  ).rows[0].id;
  const message = (
    await query(
      seller,
      "insert into public.messages(conversation_id,body) values($1,'Mensaje denunciado') returning id",
      [thread],
    )
  ).rows[0].id;
  const report = (
    await query(
      buyer,
      "select public.submit_safety_report('message',$1,'harassment','Evidencia') as id",
      [message],
    )
  ).rows[0].id;
  assert.equal(
    (
      await query(
        buyer,
        "select public.submit_safety_report('message',$1,'harassment','Duplicado') as id",
        [message],
      )
    ).rows[0].id,
    report,
  );
  await denied(
    "authenticated",
    outsider,
    "select public.submit_safety_report('message',$1,'harassment','')",
    [message],
  );
  await denied(
    "authenticated",
    seller,
    "select public.submit_safety_report('message',$1,'harassment','')",
    [message],
  );
  assert.equal(
    (await query(outsider, "select * from public.safety_reports")).rows.length,
    0,
  );
  assert.equal(
    (
      await query(
        admin,
        "select * from public.messages where conversation_id=$1",
        [thread],
      )
    ).rows.length,
    0,
  );
  const evidence = (
    await query(
      admin,
      "select evidence from public.safety_reports where id=$1",
      [report],
    )
  ).rows[0].evidence;
  assert.equal(evidence.body, "Mensaje denunciado");
  await denied(
    "authenticated",
    buyer,
    "insert into public.safety_reports(reporter_id,target_type,target_id,subject_id,reason,detail,evidence) values($1,'message',$2,$3,'other','','{}')",
    [buyer, message, seller],
  );
  console.log(
    "OK reportes con evidencia del servidor, sin acceso a chats ajenos ni duplicados pendientes",
  );

  await query(buyer, "insert into public.user_blocks(blocked_id) values($1)", [
    seller,
  ]);
  assert.equal(
    (await query(outsider, "select * from public.user_blocks")).rows.length,
    0,
  );
  for (const person of [buyer, seller]) {
    await denied(
      "authenticated",
      person,
      "insert into public.messages(conversation_id,body) values($1,'No debe enviarse')",
      [thread],
    );
  }
  assert.equal(
    (
      await query(
        buyer,
        "select * from public.messages where conversation_id=$1",
        [thread],
      )
    ).rows.length,
    1,
  );
  assert.equal(
    (
      await query(seller, "select public.contact_status($1) as allowed", [
        buyer,
      ])
    ).rows[0].allowed,
    false,
  );
  await query(buyer, "delete from public.user_blocks where blocked_id=$1", [
    seller,
  ]);
  await query(
    buyer,
    "insert into public.messages(conversation_id,body) values($1,'Contacto restaurado')",
    [thread],
  );
  console.log(
    "OK bloqueo privado impide mensajes en ambas direcciones y conserva historial",
  );

  await denied(
    "authenticated",
    outsider,
    "select public.resolve_safety_report($1,'suspended','Intrusión')",
    [report],
  );
  await denied(
    "authenticated",
    admin,
    "select public.restrict_account($1,true,'Autobloqueo')",
    [admin],
  );
  await query(
    admin,
    "select public.resolve_safety_report($1,'suspended','Acoso comprobado')",
    [report],
  );
  assert.equal(
    (await query(seller, "select public.account_safety_status() as status"))
      .rows[0].status.suspended,
    true,
  );
  assert.equal(
    (
      await as("anon", null, "select * from public.products where id=$1", [
        product,
      ])
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await query(
        seller,
        "select * from public.messages where conversation_id=$1",
        [thread],
      )
    ).rows.length,
    0,
  );
  await denied(
    "authenticated",
    seller,
    "insert into public.messages(conversation_id,body) values($1,'Suspendido')",
    [thread],
  );
  assert.equal(
    (
      await query(
        seller,
        "update public.profiles set display_name='No permitido' where id=$1 returning id",
        [seller],
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (await db.query("select count(*) from tradenet_private.safety_events"))
      .rows[0].count,
    2,
  );
  await query(
    admin,
    "select public.restrict_account($1,false,'Revisión completada')",
    [seller],
  );
  assert.equal(
    (
      await as("anon", null, "select * from public.products where id=$1", [
        product,
      ])
    ).rows.length,
    1,
  );
  console.log(
    "OK suspensión inmediata con JWT existente, restauración y auditoría administrativa",
  );

  const productReport = (
    await query(
      buyer,
      "select public.submit_safety_report('product',$1,'fraud','Revisar publicación') as id",
      [product],
    )
  ).rows[0].id;
  await query(
    admin,
    "select public.resolve_safety_report($1,'hidden','Publicación engañosa')",
    [productReport],
  );
  assert.equal(
    (
      await as("anon", null, "select * from public.products where id=$1", [
        product,
      ])
    ).rows.length,
    0,
  );
  await query(admin, "select public.restore_product($1,'Revisión favorable')", [
    product,
  ]);
  await denied("anon", null, "select public.safety_admin_overview()");
  await denied(
    "authenticated",
    outsider,
    "select public.safety_admin_overview()",
  );
  console.log(
    "OK ocultamiento y restauración reales, panel administrativo inaccesible a terceros",
  );

  await denied(
    "authenticated",
    seller,
    "insert into storage.objects(bucket_id,name) values('avatars',$1)",
    [`${seller}/${uid(40)}.webp`],
  );
  await denied(
    "authenticated",
    seller,
    "select public.reserve_image_upload($1,'avatars',null,100)",
    [seller],
  );
  await denied(
    "service_role",
    null,
    "select public.reserve_image_upload($1,'product-images',$2,100)",
    [buyer, product],
  );
  /** Reserva una carga en el entorno SQL de prueba para verificar su cuota y permisos. */
  const reserve = async (bytes) =>
    (
      await as(
        "service_role",
        null,
        "select public.reserve_image_upload($1,'avatars',null,$2) as path",
        [buyer, bytes],
      )
    ).rows[0].path;
  for (let i = 0; i < 20; i++) await reserve(5242880);
  await assert.rejects(reserve(1), (e) => e.code === "54000");
  const usage = (await query(buyer, "select public.image_usage() as usage"))
    .rows[0].usage;
  assert.equal(usage.bytes, 104857600);
  assert.equal(usage.files, 20);
  await db.query("delete from tradenet_private.image_assets where user_id=$1", [
    buyer,
  ]);
  for (let i = 0; i < 100; i++) await reserve(1);
  await assert.rejects(reserve(1), (e) => e.code === "54000");
  const path = (
    await db.query(
      "select path from tradenet_private.image_assets where user_id=$1 limit 1",
      [buyer],
    )
  ).rows[0].path;
  await db.query(
    "insert into storage.objects(bucket_id,name) values('avatars',$1)",
    [path],
  );
  await as(
    "service_role",
    null,
    "select public.cancel_image_upload('avatars',$1)",
    [path],
  );
  assert.equal(
    (await query(buyer, "select public.image_usage() as usage")).rows[0].usage
      .files,
    100,
  );
  await query(
    buyer,
    "delete from storage.objects where bucket_id='avatars' and name=$1",
    [path],
  );
  assert.equal(
    (await query(buyer, "select public.image_usage() as usage")).rows[0].usage
      .files,
    99,
  );
  console.log(
    "OK cargas directas denegadas, reserva solo de servidor, cuota por bytes y archivos, limpieza sin borrar reservas guardadas",
  );
}
