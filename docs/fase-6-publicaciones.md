# Fase 6 · Publicaciones, catálogo y fotos

Implementada el 10 de noviembre de 2026. Las rutas principales consultan y guardan productos reales mediante Supabase. Se conserva la identidad visual existente y el mercado de Bolivia en BOB.

## Funciones implementadas

| Pantalla                | Comportamiento                                                                                                                                                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inicio                  | Muestra las publicaciones activas recientes de la comunidad, con fotos reales y estado vacío cuando no hay artículos.                                                                                                                                                |
| `/explorar`             | Busca palabras en título y descripción, sin distinguir mayúsculas ni las tildes comunes del español. Filtra por categoría, ciudad, condición y rango de precio; ordena por fecha o precio y pagina de 20 en 20. Las consultas y el conteo se realizan en PostgreSQL. |
| `/productos/:id`        | Muestra datos, fotos ordenadas y perfil del vendedor. Los visitantes pueden ver artículos activos y vendidos; los propietarios también pueden consultar sus borradores, pausados y ocultos con avisos de estado. Los eliminados no se muestran.                      |
| `/publicar`             | Exige sesión y correo confirmado. Valida los campos, prepara fotos y permite guardar un borrador o publicar con entre 1 y 5 fotos.                                                                                                                                   |
| `/productos/:id/editar` | Solo admite al dueño. Permite cambiar texto, precio, ciudad, categoría, condición, fotos y portada. Conserva el ocultamiento de moderación y el estado vendido.                                                                                                      |
| `/mis-publicaciones`    | Lista únicamente artículos propios, con filtros de borrador, activa, pausada o vendida y paginación. Permite completar borradores, publicar los que ya tienen fotos, pausar, reactivar, confirmar la venta y eliminar lógicamente.                                   |
| `/usuarios/:id`         | Perfil público con artículos activos del vendedor y paginación, sin correo ni conversaciones privadas.                                                                                                                                                               |

Los favoritos y mensajes muestran su próxima disponibilidad. La antigua moderación de ejemplo se retiró de las rutas públicas. Los archivos de demostración previos se conservan como referencia en el código, pero su proveedor y sus pantallas ya no se montan en la aplicación principal.

## Guardado de datos y fotos

1. Se validan título, descripción, precio positivo en BOB, categoría y ciudad. Las fotos aceptan JPEG, PNG o WebP, hasta 5 MB cada una, y deben abrirse como imagen en el navegador.
2. Una publicación nueva crea un borrador privado. Su ID se conserva durante el intento para reutilizarlo si falla una subida posterior.
3. Se suben los archivos nuevos a rutas `usuarioUUID/productoUUID/archivoUUID.ext`, sin sobrescribir archivos existentes.
4. `save_product_details` bloquea el registro del producto, comprueba la cuenta confirmada y el propietario y compara `updated_at` con la versión del editor. Una versión antigua se rechaza con `40001` para evitar sobrescribir cambios de otra ventana.
5. La misma transacción actualiza los detalles, el orden y la pertenencia de las fotos y el estado final. Reutiliza las filas de las imágenes existentes cuando corresponde: permite reemplazar las cinco fotos sin superar el límite ni retirar primero la última imagen de un artículo activo o vendido.
6. Si falla la transacción, se revierten sus cambios. El cliente intenta retirar los archivos nuevos aún no vinculados; RLS protege los que quedaron vinculados si el servidor guardó pero se perdió la respuesta.
7. Tras un guardado correcto se intenta limpiar las imágenes desvinculadas. Si falla esa limpieza, se informa que la publicación se guardó y quedaron archivos pendientes.

Las fotos seleccionadas se mantienen en el formulario ante un error recuperable. Una recarga completa pierde esa selección local; el borrador ya creado puede retomarse desde Mis publicaciones. Si una respuesta de creación se pierde antes de recibir el ID, conviene revisar esa lista antes de repetir una publicación nueva.

La venta no puede reactivarse. El borrado es lógico mediante `deleted_at`: retira el artículo y conserva sus referencias para el historial futuro de conversaciones. Las fotos vinculadas a artículos eliminados no se purgan físicamente en esta fase.

## Base de datos y permisos

Nueva migración aplicada: `supabase/migrations/20261110232046_product_catalog.sql`. El nombre inicial se creó con Supabase CLI y su versión final coincide con el registro remoto.

- `search_text` se genera a partir del título y la descripción. El cliente no puede modificarlo directamente.
- Índice GIN con `pg_trgm` para la búsqueda, limitado a artículos activos, visibles y no eliminados.
- Las palabras se envían mediante filtros parametrizados del SDK, con `%`, `_` y `\` escapados. No se construye SQL ni un filtro `or` con texto del usuario.
- Orden estable con fecha e ID; el precio se añade como primer criterio cuando se solicita.
- `save_product_details` usa **SECURITY INVOKER**, `search_path` vacío, RLS y comprobación explícita de propiedad. Su ejecución está denegada a visitantes y concedida a usuarios autenticados.
- Se permite actualizar `storage_path` de imágenes propias, con un trigger que exige que el archivo exista en el bucket y pertenezca al vendedor y a ese producto. Se conservan las restricciones de máximo cinco posiciones y última imagen.
- No se conceden permisos de administración a partir de perfiles o metadatos editables.

Supabase estaba pausado por inactividad y se reactivó durante esta fase. Antes de la actualización se verificaron las tres migraciones anteriores, un perfil y ningún producto ni imagen de producto. No se modificó el perfil existente ni se crearon cuentas o productos de prueba remotos.

## Archivos principales

| Archivo                                                                           | Responsabilidad                                                                                                                                                                          |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/supabase/products.ts`                                                    | Servicio tipado, validaciones, filtros, consultas, borradores, subidas, guardado y cambios de estado.                                                                                    |
| `src/lib/supabase/catalog.ts`                                                     | Entradas compatibles que delegan al servicio único de productos.                                                                                                                         |
| `src/app/useProducts.ts`                                                          | Carga con estados y reintento; descarta respuestas antiguas al cambiar de ruta o cuenta. Firma fotos por lotes y renueva enlaces de 60 segundos cada 45 segundos o al recuperar el foco. |
| `src/components/Listing.tsx`                                                      | Tarjetas, imágenes, estados vacíos y de error y paginación compartida.                                                                                                                   |
| `src/pages/PublishPage.tsx`                                                       | Formulario persistente, fotos, portada, vista previa y control de guardado.                                                                                                              |
| `src/pages/AccountPages.tsx`                                                      | Gestión de artículos propios y avisos de las funciones próximas.                                                                                                                         |
| `src/pages/HomePage.tsx`, `ExplorePage.tsx`, `ProductPage.tsx`, `ProfilePage.tsx` | Presentación de datos reales.                                                                                                                                                            |
| `src/app/App.tsx`, `components/AccountLayout.tsx`, `components/Layout.tsx`        | Rutas protegidas y navegación sin el estado de demostración.                                                                                                                             |

Un enlace firmado puede seguir funcionando hasta su vencimiento aunque cambie la visibilidad de un artículo. Los enlaces ya entregados y las imágenes descargadas no se pueden revocar retroactivamente desde la interfaz. Se conservan las políticas de lectura del bucket privado.

## Pruebas

| Comprobación                                | Resultado                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`                             | TypeScript y compilación de producción correctos, con el SDK de Supabase en un fragmento separado.                                                                                                                                                                                                                                                                                                                                    |
| `npm run test:db`                           | 26 grupos de comprobaciones en PostgreSQL aislado, incluidas propiedad, RLS, cinco fotos, portada, reemplazo completo, rechazo de archivos inexistentes o ajenos, reversión de cambios, versión antigua, moderación, venta y eliminación.                                                                                                                                                                                             |
| `npm run test:products`                     | 7 pruebas con el SDK real y HTTP simulado: filtros y paginación, borradores, publicación y persistencia, limpieza ante fallos, reemplazo y orden, propiedad, estados, errores y referencias.                                                                                                                                                                                                                                          |
| `npm run test:auth`                         | Las 8 pruebas de cuentas y perfiles siguen pasando.                                                                                                                                                                                                                                                                                                                                                                                   |
| `npm run test:config`                       | Las 2 pruebas de configuración pública siguen pasando.                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run supabase:check -- --report-phase6` | API remota: Auth accesible, correo y registro habilitados, confirmación requerida, 6 categorías y 10 ciudades, búsqueda correcta, mensajes anónimos denegados, esquema privado no expuesto y guardado anónimo rechazado. Informe en `fase-6-verificacion.json`.                                                                                                                                                                       |
| Navegador con servicio aislado              | Búsqueda sin tilde y ciudad, borrador sin fotos, rechazo de más de cinco fotos y archivo de texto, selección de portada, publicación, persistencia tras recargar, edición y eliminación de una foto, pausa, retiro del detalle para visitantes, retorno al destino después de ingresar, reactivación, perfil del vendedor, venta y eliminación con confirmación. También se revisaron editor ajeno, búsqueda vacía y filtro inválido. |
| Vista adaptable                             | Editor y catálogo revisados en un marco de 390 px sin desbordamiento horizontal, además de escritorio.                                                                                                                                                                                                                                                                                                                                |

El servicio visual de pruebas se inicia con `npm.cmd run test:products:preview` en el puerto 5174. Sus identidades, productos e imágenes son sintéticos y viven solo en ese proceso. El comando normal `npm.cmd run dev` en el puerto 5173 utiliza Supabase real. La prueba autenticada de crear y editar un producto en el proyecto remoto debe completarse con la cuenta del usuario; no se utilizaron sus credenciales ni se subieron publicaciones ficticias al proyecto.

La compilación final también se abrió en el navegador contra Supabase real: cargó las categorías y ciudades, mostró correctamente el catálogo vacío y redirigió al ingreso al intentar publicar sin sesión, conservando `/publicar` como destino. No se observaron errores ni advertencias de consola en esa revisión.

## Avisos y trabajo pendiente

El asesor remoto conserva dos notas informativas para las tablas administrativas privadas con RLS y sin políticas de acceso directo, como se diseñó en la fase 4. También notificó **protección contra contraseñas filtradas desactivada** en Auth; corresponde revisar ese ajuste antes de abrir el registro al público. [Configuración oficial de seguridad de contraseñas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

La limpieza automática de archivos huérfanos, cuotas de almacenamiento, procesamiento de imágenes y revisión final del despliegue quedan para el mantenimiento previo al lanzamiento. La fase 7 conectará favoritos y mensajería; la moderación de la interfaz corresponde a la fase 8.

## Prueba con tu cuenta

1. En VS Code, ejecutar `npm.cmd run dev` y mantener abierta la terminal.
2. Ingresar con la cuenta ya confirmada y abrir `/publicar`.
3. Guardar un borrador, retomarlo desde Mis publicaciones, añadir fotos y publicarlo.
4. Abrir `/explorar`, buscar el título, probar los filtros y abrir la galería y el perfil del vendedor.
5. Recargar y comprobar que se conserva. Editar precio, texto y portada, y probar pausa y reactivación.
6. Marcar vendido o eliminar únicamente si se desea finalizar esa publicación: una venta no se reactiva y la interfaz no ofrece restauración de eliminados.
