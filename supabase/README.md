# Base de datos de TradeNet

Seguridad del 20 de noviembre: `20261120204049_community_security.sql` añade bloqueos, reportes con evidencia, restricciones de cuenta y auditoría; `20261120204521_processed_image_uploads.sql` reserva cuota y cierra las cargas directas. Ambas están aplicadas al remoto. La función `functions/process-image` procesa fotos autenticadas con las dependencias WASM fijadas en `deno.json`. Sus claves de servicio permanecen únicamente en el entorno de Supabase.

Las migraciones de `migrations/` están aplicadas al proyecto existente **Tradeweb**, referencia `fhjgkfgucnqgtiswxzfo`. Los prefijos de archivo coinciden con las versiones registradas en Supabase; son marcas de tiempo UTC.

1. `20261031021038_marketplace.sql`: tablas, restricciones, índices, permisos, políticas RLS y datos de referencia.
2. `20261031021047_storage.sql`: contenedores privados y acceso a archivos.
3. `20261031021157_api_functions.sql`: implementaciones privilegiadas en el esquema privado y funciones públicas sin elevación de privilegios.
4. `20261110232046_product_catalog.sql`: columna e índice de búsqueda, reemplazo validado de fotos y guardado atómico con control de versión.
5. `20261111235959_social_features.sql`: identificador de reintento de mensajes, índices de favoritos y bandeja y función de paginación del historial con RLS.
6. `20261112001330_message_body_validation.sql`: rechaza mensajes de solo espacios, tabulaciones o saltos de línea y limita el texto almacenado a 2.000 caracteres también desde la API directa.
7. `20261120204049_community_security.sql`: reportes con evidencia, bloqueos, suspensión y moderación con auditoría.
8. `20261120204521_processed_image_uploads.sql`: cuota privada de imágenes y cargas exclusivamente a través de la Edge Function.
9. `20261127222845_action_rate_limits.sql`: ventanas móviles por usuario/acción, triggers contra abuso y admisión de procesamiento exclusiva del servicio.

Los archivos son el historial aplicado, no scripts para ejecutar repetidamente. Los próximos cambios deben añadirse en nuevas migraciones. No incluyen contraseñas, claves de administración ni cuentas o productos de demostración.

## Pruebas

```powershell
npm run test:db
npm run test:config
npm run test:auth
npm run test:products
npm run test:social
npm run test:rate-limits
npm run supabase:check
```

`test:db` aplica las migraciones a PostgreSQL en memoria con PGlite. El archivo `tests/bootstrap.sql` simula los contratos mínimos de `auth.users`, `auth.uid()` y las tablas de Storage; **no se aplica al proyecto remoto**. Los roles y datos de prueba viven únicamente en esa base local y se descartan al finalizar.

`supabase:check` consulta el proyecto con la clave publicable de `.env.local`, sin crear cuentas ni datos. Con `npm run supabase:check -- --report` actualiza el informe de conexión en `docs/fase-4-verificacion.json`, sin guardar claves.

## Uso en las siguientes fases

- El registro de Auth crea el perfil mediante un trigger; el único dato de metadatos que se copia es `display_name`. El correo permanece en Auth.
- Crear una publicación produce un **borrador**. Después de cargar y vincular al menos una foto, el propietario puede cambiar su estado a `activa`. Los borradores no aparecen en el catálogo público.
- Las imágenes usan rutas `usuario_uuid/producto_uuid/archivo_uuid.ext`; los avatares, `usuario_uuid/archivo_uuid.ext`. Los nombres de archivo no contienen datos personales.
- Las fotos se ordenan por `position`, de 0 a 4. `save_product_details` guarda texto, precio, ciudad, categoría, orden y pertenencia de fotos y estado en una transacción, con derechos del invocador y RLS. Recibe la versión `updated_at` leída por el editor y rechaza versiones antiguas. `reorder_product_images` sigue disponible para ordenar por IDs.
- Para retirar un producto se establece `deleted_at`; la cuenta cliente no tiene permiso de borrado físico. Las conversaciones conservan la referencia mínima al producto.
- Una conversación se crea enviando solo `product_id`. El servidor establece comprador, vendedor y título de referencia. Los mensajes aceptan únicamente `conversation_id`, `body` y `client_nonce`; el servidor establece remitente y fecha. La restricción única `(sender_id, client_nonce)` evita duplicados al reintentar. No se conceden permisos de edición ni eliminación de mensajes.
- `list_conversation_messages` devuelve como máximo 51 filas (50 mensajes más una fila para detectar otra página). Usa cursor `(created_at,id)`, derechos del invocador y RLS; visitantes no tienen permiso de ejecución y terceros no ven filas. La aplicación consulta periódicamente mientras la pestaña esté visible; no depende de publicaciones Realtime ni canales públicos.
- Una imagen se desvincula del registro antes de borrarla de Storage. No se puede borrar la última foto de una publicación activa o vendida, ni borrar de Storage un archivo que siga vinculado. Se puede limpiar después de pausar o eliminar lógicamente el artículo.
- Los archivos no se sobrescriben: cada nueva carga utiliza un UUID nuevo. La limpieza de cargas abandonadas se incorporará al ciclo completo de publicación y mantenimiento.
- Las migraciones no incluyen administradores iniciales. La cuenta confirmada indicada por el usuario fue asignada mediante una operación administrativa registrada sobre `tradenet_private.admins`. Los campos del perfil y los metadatos de registro nunca conceden ese permiso.

Las cuentas, perfiles, publicaciones, catálogo, fotos, favoritos y conversaciones ya están conectados. `npm.cmd run supabase:check -- --report-phase7` actualiza el informe de conexión y permisos de la fase 7 sin guardar claves ni escribir datos de usuarios.
