# Límites de frecuencia por cuenta

Entrega del 27 de noviembre de 2026. La migración `20261127222845_action_rate_limits.sql` está aplicada en Tradeweb y la Edge Function `process-image` versión 2 está activa, con verificación JWT obligatoria. No se requiere un proveedor Redis ni se cambió el plan del proyecto.

## Límites aplicados

Cada acción debe cumplir ambas ventanas móviles, compartidas entre pestañas, sesiones y clientes de una misma cuenta:

| Acción | Últimos 60 segundos | Últimos 3.600 segundos |
| --- | ---: | ---: |
| Mensajes nuevos | 30 | 300 |
| Conversaciones nuevas | 5 | 30 |
| Publicaciones nuevas, incluidos borradores | 3 | 20 |
| Ediciones de publicaciones o cambios de fotos vinculadas | 30 | 200 |
| Reportes nuevos, actuales y heredados combinados | 3 | 20 |
| Intentos autenticados de procesar imágenes | 10 | 60 |

Las ventanas son móviles, no se reinician al cambiar de minuto del reloj. Un cambio de fila de foto cuenta como una edición; publicar o reordenar varias imágenes puede consumir varias unidades. Se eligieron márgenes que permiten el flujo normal de cinco fotos. Modificaciones que no cambian campos del producto/posición de la imagen no consumen cupo.

## Aplicación en PostgreSQL

Los eventos se guardan en `tradenet_private.action_rate_events`, con RLS, sin permisos directos para visitantes, cuentas normales ni `service_role`, e índice por usuario, acción y fecha. El helper privilegiado tiene `search_path` vacío y no es ejecutable por clientes. No se guarda el contenido del mensaje/reporte ni la IP.

Antes de contar e insertar, se toma un bloqueo transaccional por usuario y acción. La hora se consulta después del bloqueo; otra instancia o pestaña no usa un contador independiente. Cada acceso limpia los eventos de esa misma cuenta y acción que ya superaron una hora. Si una cuenta queda inactiva, puede conservar los eventos de su última ventana hasta el próximo uso o eliminación de la cuenta; no hay tarea programada de limpieza global.

Seis triggers AFTER cubren mensajes, conversaciones, publicaciones, fotos vinculadas, reportes actuales y reportes heredados. Las reglas de identidad, propiedad y suspensión existentes siguen vigentes. Los reintentos que chocan con un nonce existente o con un reporte pendiente no cobran otra unidad: solo las filas insertadas disparan el consumo. La lectura de una conversación existente sigue disponible al alcanzar el límite de nuevas conversaciones.

Si la escritura excede un límite, el trigger devuelve SQLSTATE `PT429`, que PostgREST traduce a HTTP 429, con `retryAfter` en los detalles. Se revierte la operación completa, incluidos sus eventos de cuota: un lote de 31 mensajes no inserta una parte antes de fallar. **Las transacciones SQL fallidas no conservan un contador de intentos**; esto limita las escrituras realizadas y no todos los paquetes o consultas entrantes. El tiempo de espera es una estimación calculada al rechazar y puede cambiar si otra pestaña realiza nuevas acciones.

Las operaciones administrativas sobre otro propietario y el mantenimiento del servidor no consumen el cupo del vendedor. Un cliente no puede hacerse pasar por ese contexto: las políticas RLS, los permisos de columnas y las comprobaciones de las funciones siguen decidiendo su identidad y autorización.

## Imágenes antes del trabajo costoso

`consume_image_rate_limit(uuid)` es un wrapper público sin privilegios elevados, ejecutable únicamente por `service_role`; su implementación privilegiada permanece en el esquema privado. Verifica que la cuenta esté confirmada y activa. Solo `process-image` lo invoca después de verificar el JWT con Auth, usando el UUID obtenido del servidor, nunca un usuario enviado en el formulario.

La admisión se confirma en una petición separada antes de leer el multipart y de inicializar/ejecutar WASM. Por eso un intento admitido consume cupo aunque luego el archivo sea inválido, falle la reserva de almacenamiento o se interrumpa la subida. Una denegación responde HTTP 429 con `Retry-After`, visible mediante CORS. Un fallo del control responde 503 y no deja seguir procesando; una cuenta restringida recibe 403.

La cuota de almacenamiento de 100 archivos o 100 MiB continúa aplicándose de forma independiente. No se libera un intento de frecuencia al eliminar una imagen, cerrar sesión o restaurar una cuenta. El procesador conserva sus comprobaciones de bytes, dimensiones, metadatos y recursos.

## Interfaz y pruebas

Mensajes, reportes, publicaciones y avatares muestran un aviso de espera comprensible. No hay reenvíos automáticos al vencer el plazo y se conservan el borrador del chat y los detalles del reporte tras un rechazo. No se suspende una cuenta solo por alcanzar el límite.

```powershell
npm.cmd run test:db
npm.cmd run test:rate-limits
npm.cmd run test:security
npm.cmd run typecheck
npm.cmd run build
npm.cmd run security:check -- --report
```

Verificación realizada:

- 41 grupos de contratos PostgreSQL, incluidos 8 nuevos grupos de límites: ventanas de minuto/hora, caducidad, aislamiento, permisos, reintentos, lotes, reportes heredados, fotos, suspensión y restauración.
- 32 pruebas únicas de SDK, errores, handler HTTP y procesador WASM aprobadas durante esta entrega; las 6 nuevas verifican también que un rechazo no lee el cuerpo ni llama al procesador/Storage.
- Tipos de frontend y Deno correctos, compilación aprobada y escaneo de secretos sin hallazgos.
- Prueba remota de diez admisiones y una denegación, dentro de una subtransacción revertida que preservó los eventos de cuota previos. No se crearon cuentas, publicaciones, reportes ni mensajes remotos de prueba.
- Permisos remotos: visitantes y cuentas normales no ejecutan la admisión de imágenes ni acceden a eventos/helpers privados; el servicio sí ejecuta el wrapper. Los seis triggers están instalados. OPTIONS de la función responde 204 y POST sin autenticar responde 401.
- Interfaz probada con cuentas sintéticas: aviso de un minuto y conservación de texto en chat y reporte. `npm.cmd run test:rate-limits:preview` inicia ese fixture en 5174/5175; fuerza rechazos 429 en las escrituras indicadas y no representa una medición de capacidad del servicio remoto.

Las pruebas no son una prueba de carga distribuida ni protección de red contra DDoS. Los límites son por cuenta, no por IP, y no cubren lecturas del catálogo ni todos los endpoints de Auth; estos últimos mantienen CAPTCHA y los límites propios de Supabase. Bloqueos y desbloqueos siguen disponibles. El asesor de seguridad no añadió advertencias nuevas: conserva la advertencia previa de [contraseñas filtradas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) y la [nota informativa esperada](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) para tablas privadas con RLS y sin políticas de acceso de clientes.

El workflow de seguridad añade `test:rate-limits` y `test:db`; como los demás controles de GitHub, quedará operativo al subir los archivos al repositorio. El backend remoto ya aplica los límites independientemente de ese paso.

Referencia: [errores personalizados de PostgREST](https://docs.postgrest.org/en/stable/references/errors.html#raise-errors-with-http-status-codes).
