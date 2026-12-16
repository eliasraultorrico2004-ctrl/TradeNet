# Guía del código de TradeNet

Esta guía acompaña los comentarios en español de los archivos fuente. Está dirigida a quienes necesitan mantener el proyecto, revisar sus permisos o añadir un recorrido sin romper los existentes. La aplicación usa **React web, TypeScript, Vite y Supabase**, para productos nuevos/usados en Bolivia y precios BOB.

## Por dónde empezar

1. `index.html` define el nodo `root` y carga `src/main.tsx`.
2. `main.tsx` monta React, StrictMode y BrowserRouter. Carga `global.css`, `marketplace.css` y, al final, `experience.css`.
3. `src/app/App.tsx` define rutas, título de página y barreras de acceso. Cada pantalla está en `src/pages`.
4. Las pantallas usan hooks de `src/app` para cargar datos y presentar espera, vacío, error o resultado.
5. Los hooks llaman a servicios de `src/lib/supabase`, que concentran peticiones y validación. El navegador solo usa una clave **publicable** y la sesión del SDK.
6. Las reglas efectivas de acceso están en PostgreSQL: permisos por columna, RLS, restricciones, triggers y funciones. Ocultar un botón en React no concede ni revoca permisos.

```mermaid
flowchart TD
  Entrada["index.html → main.tsx"] --> App["App: rutas y AuthProvider"]
  App --> UI["Layout, páginas y componentes"]
  UI --> Hooks["Hooks: estado, consultas y limpieza"]
  Hooks --> Servicios["Servicios: SDK Supabase"]
  Servicios --> Auth["Auth: identidad y sesión"]
  Servicios --> DB["PostgreSQL: RPC, RLS y triggers"]
  Servicios --> Imagen["Edge Function: process-image"]
  Imagen --> Storage["Storage privado"]
  Servicios --> Storage
```

## Cómo leer los comentarios

- La cabecera de cada archivo explica **su responsabilidad y sus límites**.
- Los comentarios JSDoc antes de funciones y métodos describen el trabajo que realizan, su relación con otras capas y sus decisiones importantes.
- Los comentarios dentro de bloques explican motivos menos evidentes: evitar respuestas antiguas, conservar un intento de envío, controlar versiones o limpiar recursos.
- SQL incluye explicaciones de tablas, funciones, políticas, índices y triggers. El SQL ejecutable de las migraciones se conserva: una modificación de comportamiento requiere una migración nueva.
- Los estilos agrupan decisiones de composición, tipografía, interacción y adaptación a pantallas pequeñas. Se evita comentar cada asignación evidente para que las explicaciones importantes puedan encontrarse.
- JSON y archivos generados conservan su formato válido. Sus responsabilidades se explican aquí; no se insertan comentarios en `package.json`, `package-lock.json` ni otros JSON estrictos.

## Estado, datos y efectos

`useState` contiene datos que modifican la interfaz: formularios, errores, resultados y estados de carga. `useRef` conserva valores entre renders sin dibujar de nuevo: versión del producto, intento pendiente, bloqueo de clic, controlador activo o posición del historial.

Los efectos `useEffect` se usan para suscribirse a Auth, cargar recursos, renovar fotos y registrar eventos. Siempre se revisa su limpieza: quitar listeners, cancelar intervalos, retirar widgets y descartar respuestas tardías. La petición puede terminar después de cambiar de pantalla; el indicador `active` evita que ese resultado actualice una vista que ya no le corresponde.

Las claves de recursos incluyen la consulta y la identidad actual. Así, un cambio de cuenta retira inmediatamente resultados privados antiguos. No se debe eliminar esa identidad de las claves para «reutilizar caché». StrictMode repite algunos ciclos en desarrollo para detectar efectos que no se limpian bien.

## Recorridos principales

### Buscar y explorar

`HomePage` y la cabecera envían búsquedas mediante `SearchForm`. `ExplorePage` lee `q`, `categoria`, `ciudad`, `condicion`, `min`, `max`, `orden` y `pagina` de la URL. Los formularios y las etiquetas de filtros modifican esos parámetros; no mantienen otra copia independiente de los criterios aplicados.

`catalogFilters` valida y normaliza los parámetros. `createProductService().catalog` construye la consulta de PostgREST y pagina en el servidor, de 20 en 20. No se descarga todo el catálogo para filtrarlo en React. `ListingGrid` muestra los resultados, consulta favoritos por lote y obtiene enlaces de sus fotos.

Los filtros aparecen en una columna a partir de 901 px y se despliegan con un botón por debajo de ese ancho. El punto de quiebre de `matchMedia` en `ExplorePage` debe coincidir con `experience.css`. Los filtros cerrados usan `hidden` para que sus controles tampoco reciban foco de teclado.

### Crear y editar una publicación

`PublishPage` comprueba propiedad antes de montar `ListingEditor`. El formulario mantiene datos y fotos en memoria hasta guardar. `PhotoDraft` distingue una imagen ya almacenada (`storagePath`) de un archivo nuevo (`file` y previsualización).

El servicio valida los campos, crea un borrador cuando corresponde y sube imágenes nuevas mediante `process-image`. Después llama a `save_product_details`, que guarda datos, orden/pertenencia de fotos y estado en una transacción. Recibe `updated_at` para rechazar una edición basada en una versión antigua.

Una foto anterior se limpia después de dejar de estar vinculada. Un fallo no debe borrar una imagen que siga en uso. Los buckets y políticas protegen también esa situación. Marcar `deleted_at` retira la publicación sin destruir el historial de conversación.

### Ingresar y editar el perfil

`AuthProvider` utiliza `observeSession` para restaurar la sesión y escuchar eventos del SDK. Una resolución inicial tardía no debe sobrescribir un cierre posterior. `RequireAuth` distingue espera, error, visitante, correo sin confirmar y cuenta suspendida.

`auth-helpers.ts` limita los retornos a rutas internas. Los errores del correo se retiran de la URL sin mostrar tokens. El servicio de perfiles solicita solo columnas públicas; el correo de Auth se presenta únicamente en la cuenta privada.

Al guardar un avatar, **`undefined` conserva la imagen, `null` la quita y un `File` la reemplaza**. Los enlaces de lectura duran 60 segundos y los hooks los renuevan antes de expirar. No conviertas el bucket en público para corregir un enlace vencido.

### Guardar favoritos y conversar

Un favorito es una relación única entre usuario y producto. La lista conserva una entrada genérica cuando el artículo deja de estar disponible, sin mostrar información retirada. Los eventos de invalidación solo avisan que hay que consultar otra vez; no distribuyen datos privados.

Una conversación nueva envía únicamente el producto. El servidor asigna comprador, vendedor y título de referencia. `startConversation` recupera el hilo existente y resuelve una carrera entre dos ventanas mediante la restricción de unicidad.

Cada mensaje incluye un `client_nonce` estable durante su intento. Si la escritura se confirmó pero se perdió su respuesta HTTP, `send` recupera el mensaje y comprueba que coincide con hilo, autor y texto. Generar otro nonce en cada reintento podría duplicarlo.

`useMessages` usa un cursor `(created_at, id)` para páginas de 50 y consulta hacia adelante para recibir nuevos mensajes. Su cursor de sincronización es independiente de los mensajes propios recién confirmados, para evitar omitir una respuesta intermedia. El chat se actualiza periódicamente cuando la pestaña está visible y preserva la posición al cargar mensajes anteriores.

### Reportes, bloqueos e imágenes

Los controles de seguridad llaman a `createSafetyService`. PostgreSQL valida permisos y registra motivos/evidencia. Un bloqueo impide nuevo contacto en ambos sentidos sin destruir el historial; la suspensión se consulta en base de datos y no depende únicamente de un JWT antiguo.

La Edge Function `process-image` comprueba origen y JWT, confirma la cuenta y reserva frecuencia antes de leer/decodificar bytes. El procesador verifica firma y dimensiones, limita recursos y devuelve WebP sin metadatos. La cuota se reserva bajo bloqueo transaccional. La clave administrativa existe exclusivamente en el entorno de esa función.

`SafeText` conserva el contenido del usuario como texto. `safeLinkParts` solo reconoce protocolos permitidos. Los enlaces externos muestran un diálogo con su destino; no se interpreta HTML recibido en publicaciones o mensajes.

## Componentes y convenciones visuales

`Layout` ofrece búsqueda global, accesos privados, menú de cuenta y navegación inferior en celular. `PageHeading`, `Notice`, `EmptyState` y `Dialog` unifican títulos y estados. Los diálogos usan `<dialog>` nativo para mantener el foco modal. Los iconos decorativos usan `aria-hidden`; el botón o enlace padre aporta su nombre accesible.

`experience.css` define la experiencia vigente y se carga al final para conservar la compatibilidad con las pantallas existentes. Al añadir un estilo, revisa la cascada y sus variantes móviles. Usa etiquetas visibles, controles táctiles amplios, estados de foco, contraste y la preferencia de movimiento reducido. No introduzcas estadísticas, productos o promesas de protección que el sistema no pueda respaldar.

## Configuración y archivos especiales

| Archivo                                      | Responsabilidad                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `package.json`                               | Dependencias y comandos del proyecto; JSON estricto.                                        |
| `package-lock.json`                          | Resolución generada de dependencias; actualizar con npm, no comentar ni editar manualmente. |
| `tsconfig.json`                              | Tipado estricto, resolución de módulos y soporte TSX.                                       |
| `vite.config.ts`                             | React, puerto de desarrollo, compilación y emisión de CSP/cabeceras.                        |
| `config/browser-security.ts`                 | Lista de variables públicas y orígenes admitidos por el navegador.                          |
| `.env.example`                               | Nombres públicos necesarios; sirve de plantilla para `.env.local`.                          |
| `.env.local`                                 | Configuración local excluida de Git; no copiar a documentación ni capturas.                 |
| `.gitignore`                                 | Excluye dependencias, compilación, cachés y secretos locales.                               |
| `.gitleaks.toml`                             | Detección de secretos y exclusiones específicas revisadas.                                  |
| `.nvmrc`                                     | Versión de Node recomendada; el formato no admite explicaciones en línea.                   |
| `.github/workflows/security.yml`             | Revisiones automatizadas de secretos, dependencias, navegador, permisos y compilación.      |
| `.github/dependabot.yml`                     | Propuestas de actualización de dependencias.                                                |
| `src/lib/supabase/database.types.ts`         | Contratos generados de tablas y RPC; no es una lista de permisos autorizados.               |
| `supabase/functions/process-image/deno.json` | Dependencias y configuración de la Edge Function Deno.                                      |
| `supabase/tests/bootstrap.sql`               | Contratos mínimos de Auth/Storage para pruebas locales; nunca aplicar al proyecto remoto.   |
| `public/favicon.svg`                         | Isotipo vectorial estático de la pestaña.                                                   |

## Demostraciones y pruebas

`src/data/demo.ts`, `PreviewContext`, `usePreviewState`, `ProductCard`, `ProductVisual` y `ModerationPage` pertenecen a la demostración histórica. No sustituyen los servicios reales ni deben usarse para rellenar catálogos vacíos. La moderación real se implementa en `SafetyPages`.

Los fixtures de `scripts/helpers` simulan respuestas HTTP para comprobar el SDK. Las reglas de acceso se prueban además con PostgreSQL PGlite. Una simulación HTTP que devuelve un 403 no demuestra por sí sola que RLS esté bien configurado.

Para probar sin tocar usuarios ni mensajes reales:

```powershell
npm.cmd run test:security:preview
```

La API sintética sirve a Ana en `http://127.0.0.1:5174` y Beto en `http://127.0.0.1:5175`. Los correos son `ana@example.test` y `beto@example.test`, con contraseña de prueba `Prueba-12345`. Ambos puertos comparten datos locales y separan sus sesiones. Ctrl+C descarta el proceso. `npm.cmd run dev` utiliza la configuración real de `.env.local`.

Comprobaciones de mantenimiento:

```powershell
npm.cmd run build
npm.cmd run test:db
npm.cmd run test:config
npm.cmd run test:auth
npm.cmd run test:products
npm.cmd run test:social
npm.cmd run test:security
npm.cmd run test:browser-security
npm.cmd run test:rate-limits
npm.cmd run test:secret-scanner
```

Los scripts `supabase:check` y `security:check` consultan el proyecto real y generan informes según sus opciones. Revisa su alcance antes de ejecutarlos. Los comandos de prueba locales no requieren cambiar las credenciales del usuario.

## Lista para quien modifica el proyecto

- Añadir una pantalla: crear la página, registrarla en `App`, elegir su límite de acceso y revisar navegación, título y retorno de ingreso.
- Añadir un dato: definir su contrato/validación en el servicio, crear una migración nueva si cambia el esquema y regenerar tipos. No resolver un error de permisos elevando el cliente a `service_role`.
- Cambiar una consulta: conservar filtros, cuenta en la clave, orden estable, paginación y estados de error/vacío.
- Añadir un efecto: describir cuándo se activa, qué respuesta puede quedar obsoleta y cómo se limpian sus recursos.
- Cambiar estilos: comprobar escritorio y celular, texto largo, foco por teclado, formularios y estados sin datos.
- Añadir una protección: comprobar tanto API/SQL como interfaz, incluyendo acceso directo que evita los botones.

## Inventario de archivos comentados

Las siguientes tablas indican dónde está implementada cada responsabilidad. Los enlaces apuntan al código, donde se explican sus funciones y bloques relevantes.

### Entrada y navegación

| Archivo                                                          | Responsabilidad                                                                                                                                             |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [src/main.tsx](../../src/main.tsx)                               | Punto de entrada del navegador. Busca #root, monta React en StrictMode y BrowserRouter y carga las hojas de estilo en orden de precedencia.                 |
| [src/app/App.tsx](../../src/app/App.tsx)                         | Mapa de rutas y títulos del documento. AuthProvider envuelve toda la aplicación; RequireAuth y AccountLayout delimitan las pantallas privadas.              |
| [src/app/AuthProvider.tsx](../../src/app/AuthProvider.tsx)       | Estado compartido de autenticación. observeSession restaura y escucha la sesión del SDK; los efectos resuelven recuperación y errores de enlaces de correo. |
| [src/app/PreviewContext.tsx](../../src/app/PreviewContext.tsx)   | Proveedor de la demostración histórica en memoria. No se monta desde App ni representa persistencia o permisos reales de Supabase.                          |
| [src/app/useAuth.ts](../../src/app/useAuth.ts)                   | Contrato del contexto de autenticación y acceso desde hooks. Mantiene la definición del contexto separada del proveedor para Fast Refresh.                  |
| [src/app/useMessages.ts](../../src/app/useMessages.ts)           | Sincronización del historial privado. Combina páginas por ID, usa cursores de fecha/UUID y descarta respuestas después de desmontar el chat.                |
| [src/app/usePreview.ts](../../src/app/usePreview.ts)             | Acceso al contexto de demostración histórica. Las rutas reales utilizan los servicios de Supabase, no este estado temporal.                                 |
| [src/app/usePreviewState.ts](../../src/app/usePreviewState.ts)   | Modelo histórico de demostración con productos y mensajes locales. Sus operaciones simulan los recorridos, no aplican seguridad ni escriben en Supabase.    |
| [src/app/useProducts.ts](../../src/app/useProducts.ts)           | Consultas de productos y URLs firmadas de imágenes. Cada recurso se identifica por consulta y cuenta para evitar reutilizar datos de otra sesión.           |
| [src/app/useRemoteProfile.ts](../../src/app/useRemoteProfile.ts) | Carga del perfil remoto y renovación de su avatar. Reacciona a cambios de cuenta/perfil y limpia temporizadores y listeners al desmontarse.                 |
| [src/app/useSafety.ts](../../src/app/useSafety.ts)               | Factoría del servicio de seguridad usando el cliente compartido. Las reglas de acceso y las decisiones administrativas se verifican en PostgreSQL.          |
| [src/app/useSocial.ts](../../src/app/useSocial.ts)               | Consultas privadas reutilizables. Coordina refrescos por tiempo, foco y cambios de favoritos, conserva datos ante fallos y separa resultados por cuenta.    |
| [src/vite-env.d.ts](../../src/vite-env.d.ts)                     | Declaraciones de TypeScript para Vite e import.meta.env. Describe valores disponibles durante la compilación; no almacena su contenido.                     |

### Componentes

| Archivo                                                                              | Responsabilidad                                                                                                                                                   |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [src/components/AccountLayout.tsx](../../src/components/AccountLayout.tsx)           | Contenedor del espacio personal. Presenta identidad, navegación y acceso a moderación cuando el estado autorizado del servidor lo permite.                        |
| [src/components/Captcha.tsx](../../src/components/Captcha.tsx)                       | Integración del widget Turnstile. Carga su script una sola vez y entrega o invalida el token que Auth comprueba en el servidor.                                   |
| [src/components/Icon.tsx](../../src/components/Icon.tsx)                             | Sistema de iconos SVG propios. Los trazos se seleccionan por nombre; aria-hidden delega el nombre accesible al control que contiene el icono.                     |
| [src/components/Layout.tsx](../../src/components/Layout.tsx)                         | Estructura compartida: cabecera, búsqueda global, contenido, navegación móvil y pie. Gestiona foco por navegación y salida de la cuenta.                          |
| [src/components/Listing.tsx](../../src/components/Listing.tsx)                       | Presentación del catálogo real: foto con recuperación, tarjetas, carga/error/vacío y paginación. Recibe datos; no inventa productos ni aplica autorización.       |
| [src/components/MarketplaceArtwork.tsx](../../src/components/MarketplaceArtwork.tsx) | Ilustración editorial del inicio hecha con SVG y CSS. Es decorativa y está fuera del árbol accesible; no representa publicaciones disponibles.                    |
| [src/components/ProductCard.tsx](../../src/components/ProductCard.tsx)               | Tarjeta de la demostración histórica, vinculada al contexto Preview. ListingGrid es la alternativa que usan las rutas con datos reales.                           |
| [src/components/ProductVisual.tsx](../../src/components/ProductVisual.tsx)           | Ilustraciones SVG de productos de la demostración histórica. Sustituye la ilustración por una foto cuando esta se proporciona.                                    |
| [src/components/RequireAuth.tsx](../../src/components/RequireAuth.tsx)               | Barrera de navegación privada. Espera sesión, correo confirmado y estado de suspensión; los permisos efectivos siguen siendo RLS y las funciones del servidor.    |
| [src/components/SafeText.tsx](../../src/components/SafeText.tsx)                     | Renderizado de contenido aportado por usuarios sin interpretar HTML. Los enlaces internos usan Router y los externos requieren revisar un diálogo con su destino. |
| [src/components/Safety.tsx](../../src/components/Safety.tsx)                         | Controles de reporte y bloqueo. Presentan formularios y errores; las funciones SQL validan identidad, objetivo, frecuencia y permisos.                            |
| [src/components/SearchForm.tsx](../../src/components/SearchForm.tsx)                 | Formulario de búsqueda compartido. Valida el rango de precios, conserva solo parámetros admitidos y navega a una URL de catálogo compartible.                     |
| [src/components/Social.tsx](../../src/components/Social.tsx)                         | Acciones de favoritos y contacto. Bloquea clics concurrentes, recupera errores y deriva la identidad y participantes del servidor.                                |
| [src/components/Ui.tsx](../../src/components/Ui.tsx)                                 | Componentes de presentación compartidos: encabezados, avisos, estados vacíos, avatar y diálogo nativo. DataState pertenece a la antigua demostración.             |

### Páginas

| Archivo                                                            | Responsabilidad                                                                                                                                            |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [src/pages/AccountPages.tsx](../../src/pages/AccountPages.tsx)     | Administración de publicaciones propias. Filtra por estado, confirma venta/retiro y usa updated_at para rechazar modificaciones de una versión antigua.    |
| [src/pages/AuthPage.tsx](../../src/pages/AuthPage.tsx)             | Pantallas de ingreso, registro, recuperación y confirmación. Conservan el destino interno y coordinan validaciones, CAPTCHA y respuestas de Auth.          |
| [src/pages/ExplorePage.tsx](../../src/pages/ExplorePage.tsx)       | Catálogo público con URL como fuente de verdad. Separa filtros y resultados; el mismo formulario es lateral en escritorio y desplegable en celular.        |
| [src/pages/FavoritesPage.tsx](../../src/pages/FavoritesPage.tsx)   | Favoritos privados con páginas de 20. Conserva registros de productos retirados como entradas genéricas que se pueden quitar sin revelar su contenido.     |
| [src/pages/HomePage.tsx](../../src/pages/HomePage.tsx)             | Inicio del marketplace. Presenta búsqueda, acceso por categorías, publicaciones recientes reales y el recorrido para vender un producto.                   |
| [src/pages/MessagesPage.tsx](../../src/pages/MessagesPage.tsx)     | Bandeja y conversación privada. Separa la selección del hilo, historial y formulario; conserva el texto al fallar y evita duplicar un reintento.           |
| [src/pages/ModerationPage.tsx](../../src/pages/ModerationPage.tsx) | Pantalla histórica de moderación con datos Preview. La ruta administrativa real está implementada en SafetyPages.tsx y protegida por funciones SQL.        |
| [src/pages/NotFoundPage.tsx](../../src/pages/NotFoundPage.tsx)     | Ruta de recuperación para direcciones desconocidas. Permite volver al inicio o al catálogo sin dejar al usuario en una pantalla vacía.                     |
| [src/pages/ProductPage.tsx](../../src/pages/ProductPage.tsx)       | Detalle de publicación real: galería, precio, ubicación, vendedor, contacto, reporte y relacionados. Distingue productos propios y estados no disponibles. |
| [src/pages/ProfilePage.tsx](../../src/pages/ProfilePage.tsx)       | Perfil público del vendedor y editor de la cuenta actual. El correo solo aparece en la sección privada; las fotos usan URLs temporales.                    |
| [src/pages/PublishPage.tsx](../../src/pages/PublishPage.tsx)       | Editor de publicación con previsualización. Gestiona borrador, datos, orden de hasta cinco fotos, guardado atómico y limpieza de recursos locales.         |
| [src/pages/SafetyPages.tsx](../../src/pages/SafetyPages.tsx)       | Pantallas reales de bloqueos y moderación. Cargan reportes paginados, muestran evidencia y coordinan decisiones administrativas con motivo y auditoría.    |

### Configuración y servicios

| Archivo                                                                        | Responsabilidad                                                                                                                                                |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [src/config/market.ts](../../src/config/market.ts)                             | Configuración del mercado: Bolivia, bolivianos, formato regional y categorías. Los IDs coinciden con los datos de referencia en PostgreSQL.                    |
| [src/data/demo.ts](../../src/data/demo.ts)                                     | Tipos y datos de la demostración histórica. No contiene cuentas reales ni se utiliza para rellenar el catálogo conectado a Supabase.                           |
| [src/lib/catalog.ts](../../src/lib/catalog.ts)                                 | Utilidades puras de formato y filtrado de la demostración. money también formatea los precios BOB de las pantallas reales.                                     |
| [src/lib/images.ts](../../src/lib/images.ts)                                   | Lectura local de una imagen para previsualización. La validación definitiva y el reprocesamiento se realizan en process-image, no en FileReader.               |
| [src/lib/rate-limit.ts](../../src/lib/rate-limit.ts)                           | Traducción de respuestas de límite de frecuencia a mensajes para la interfaz. No decide ni consume los límites; esa parte pertenece al servidor.               |
| [src/lib/safe-links.ts](../../src/lib/safe-links.ts)                           | Análisis de texto y clasificación de enlaces. Solo reconoce protocolos admitidos, separa destinos externos y conserva contenido no seguro como texto.          |
| [src/lib/supabase/accounts.ts](../../src/lib/supabase/accounts.ts)             | Operaciones de Supabase Auth: registro, ingreso, confirmación, recuperación y salida. Se inyecta el cliente para probar el contrato HTTP sin usuarios reales.  |
| [src/lib/supabase/auth-helpers.ts](../../src/lib/supabase/auth-helpers.ts)     | Validación de nombres y destinos internos, construcción de retornos de correo y traducción de errores de Auth sin exponer tokens o detalles sensibles.         |
| [src/lib/supabase/catalog.ts](../../src/lib/supabase/catalog.ts)               | Consultas públicas auxiliares de categorías, ciudades y productos. El servicio completo de catálogo, edición y búsqueda está en products.ts.                   |
| [src/lib/supabase/client.ts](../../src/lib/supabase/client.ts)                 | Configuración y cliente único del navegador. Solo admite URL y clave publicable; la sesión del SDK determina el usuario de cada petición.                      |
| [src/lib/supabase/configuration.ts](../../src/lib/supabase/configuration.ts)   | Validación pura de variables públicas. Rechaza URLs con credenciales y claves privadas antes de crear el cliente o incluir valores en el frontend.             |
| [src/lib/supabase/database.types.ts](../../src/lib/supabase/database.types.ts) | Tipos generados del esquema desplegado. Describen tablas, relaciones y RPC; no sustituyen RLS ni los permisos por columna. Regenerarlos al cambiar el esquema. |
| [src/lib/supabase/image-upload.ts](../../src/lib/supabase/image-upload.ts)     | Cliente de la Edge Function process-image. Envía FormData con la sesión vigente y traduce errores de formato, cuota y frecuencia a la interfaz.                |
| [src/lib/supabase/products.ts](../../src/lib/supabase/products.ts)             | Servicio de publicaciones. Aplica filtros en PostgREST, valida borradores, procesa fotos y guarda cambios con una RPC atómica y control de versión.            |
| [src/lib/supabase/profiles.ts](../../src/lib/supabase/profiles.ts)             | Lectura y edición del perfil público. Valida identidad confirmada, carga avatares procesados y elimina archivos anteriores después de vincular el nuevo.       |
| [src/lib/supabase/safety.ts](../../src/lib/supabase/safety.ts)                 | Cliente de seguridad comunitaria: bloqueos, reportes, suspensión, restauración y cuotas. Las comprobaciones de privilegios se ejecutan en funciones SQL.       |
| [src/lib/supabase/session.ts](../../src/lib/supabase/session.ts)               | Observador de eventos de Auth con protección contra carreras. Una restauración tardía no debe sobrescribir un cierre o cambio de sesión posterior.             |
| [src/lib/supabase/social.ts](../../src/lib/supabase/social.ts)                 | Persistencia de favoritos, conversaciones y mensajes. Usa RLS, paginación por cursor y client_nonce para reconciliar un envío cuya respuesta se perdió.        |
| [src/lib/supabase/storage.ts](../../src/lib/supabase/storage.ts)               | Funciones auxiliares de Storage para cargas procesadas y enlaces temporales. Los buckets privados y sus políticas determinan qué archivo puede leerse.         |
| [config/browser-security.ts](../../config/browser-security.ts)                 | Política de seguridad del navegador. Valida variables públicas y construye CSP y cabeceras para Vite y el artefacto estático de producción.                    |
| [vite.config.ts](../../vite.config.ts)                                         | Configuración de desarrollo y compilación. Integra React, valida variables públicas e incluye CSP y cabeceras tanto en Vite como en dist/_headers.             |

### Pruebas y comprobaciones

| Archivo                                                                                  | Responsabilidad                                                                                                                                        |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [scripts/check-secrets.mjs](../../scripts/check-secrets.mjs)                             | Escaneo local con Gitleaks de versión y SHA256 fijados. Redacta hallazgos y falla si el escaneo es incompleto; puede revisar archivos o historial Git. |
| [scripts/check-security.mjs](../../scripts/check-security.mjs)                           | Comprobación remota de seguridad mediante lectura de configuración y API. El informe omite claves y no crea usuarios o publicaciones de prueba.        |
| [scripts/check-supabase.mjs](../../scripts/check-supabase.mjs)                           | Comprobación de conexión, catálogo y permisos anónimos del proyecto real. Los intentos de operaciones privadas deben rechazarse antes de escribir.     |
| [scripts/preview-auth.mjs](../../scripts/preview-auth.mjs)                               | Servidor exclusivo de QA local con API simulada y Vite. Dos puertos separan las sesiones de cuentas sintéticas; no conecta con el Supabase remoto.     |
| [scripts/helpers/auth-fixture.mjs](../../scripts/helpers/auth-fixture.mjs)               | Contrato HTTP simulado de Auth, perfiles y avatares. Usa identidades sintéticas y tokens locales que no tienen validez en Supabase.                    |
| [scripts/helpers/product-fixture.mjs](../../scripts/helpers/product-fixture.mjs)         | Contrato HTTP de catálogo y publicación para el SDK real. La semántica de RLS se prueba aparte con PostgreSQL, no se deduce de este simulador.         |
| [scripts/helpers/social-fixture.mjs](../../scripts/helpers/social-fixture.mjs)           | Contrato HTTP de favoritos y chat con mapas en memoria. Permite simular carreras, errores y respuestas perdidas sin enviar mensajes reales.            |
| [scripts/helpers/safety-fixture.mjs](../../scripts/helpers/safety-fixture.mjs)           | Extensión del entorno local con reportes, bloqueos y administración sintética. Solo sirve para QA; no otorga privilegios en producción.                |
| [scripts/helpers/security-database.mjs](../../scripts/helpers/security-database.mjs)     | Escenarios de seguridad comunitaria sobre PostgreSQL aislado. Cambia roles y JWT simulados para comprobar permisos efectivos y evidencia de reportes.  |
| [scripts/helpers/rate-limit-database.mjs](../../scripts/helpers/rate-limit-database.mjs) | Escenarios de límites de frecuencia sobre PostgreSQL aislado. Verifica ventanas, identidad, intentos rechazados y reservas de carga.                   |
| [scripts/helpers/test-image.mjs](../../scripts/helpers/test-image.mjs)                   | Generación de una imagen PNG sintética con compresión y CRC. Evita usar fotografías personales o descargar recursos para las pruebas de carga.         |
| [scripts/test-auth.mjs](../../scripts/test-auth.mjs)                                     | Pruebas de Auth y perfiles con el SDK real y transporte HTTP simulado. Incluye carreras de sesión, recuperación y limpieza de avatares.                |
| [scripts/test-browser-security.mjs](../../scripts/test-browser-security.mjs)             | Pruebas de CSP, cabeceras, variables públicas y análisis de enlaces. Comprueban que las protecciones no dependan solo de controles visibles.           |
| [scripts/test-database.mjs](../../scripts/test-database.mjs)                             | Pruebas de migraciones completas en PostgreSQL PGlite. Los roles y usuarios son locales y se destruyen al finalizar; no toca la base remota.           |
| [scripts/test-image-security.mjs](../../scripts/test-image-security.mjs)                 | Pruebas del decodificador real de imágenes y del handler inyectable. Verifica bytes, dimensiones, cuotas, identidad y limpieza frente a fallos.        |
| [scripts/test-products.mjs](../../scripts/test-products.mjs)                             | Pruebas del servicio de publicaciones con el SDK real. Comprueba filtros, publicación atómica, fotos y recuperación frente a errores.                  |
| [scripts/test-rate-limits.mjs](../../scripts/test-rate-limits.mjs)                       | Pruebas del manejo de rate limits en el cliente y en el handler de imágenes. El control autoritativo se verifica por separado en PostgreSQL.           |
| [scripts/test-secret-scanner.mjs](../../scripts/test-secret-scanner.mjs)                 | Pruebas de las reglas de detección de secretos con ejemplos sintéticos. Nunca utiliza credenciales reales y elimina el entorno temporal al terminar.   |
| [scripts/test-security.mjs](../../scripts/test-security.mjs)                             | Pruebas del contrato de bloqueos, reportes y moderación con transporte local. Complementa las comprobaciones de permisos SQL.                          |
| [scripts/test-social.mjs](../../scripts/test-social.mjs)                                 | Pruebas de favoritos y mensajería con el SDK real. Incluye paginación, concurrencia, aislamiento y reintentos de una respuesta perdida.                |
| [scripts/test-supabase-config.mjs](../../scripts/test-supabase-config.mjs)               | Pruebas de validación de URL y clave publicable. Rechaza configuraciones incompletas o que expondrían credenciales privadas.                           |

### Función de imágenes

| Archivo                                                                                              | Responsabilidad                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [supabase/functions/process-image/handler.ts](../../supabase/functions/process-image/handler.ts)     | Handler HTTP inyectable de la Edge Function. Valida origen, JWT confirmado, frecuencia y tamaño antes de procesar y almacenar el archivo.                  |
| [supabase/functions/process-image/index.ts](../../supabase/functions/process-image/index.ts)         | Entrada Deno de process-image. Inicializa WASM y dependencias del servidor y entrega peticiones al handler; la clave administrativa no llega al navegador. |
| [supabase/functions/process-image/processor.ts](../../supabase/functions/process-image/processor.ts) | Reprocesamiento de imágenes con ImageMagick WASM. Verifica firma y dimensiones, limita recursos, orienta, redimensiona y elimina metadatos antes de WebP.  |

### Migraciones SQL y estilos

| Archivo                                                                                                            | Responsabilidad                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [20261031021038_marketplace.sql](../../supabase/migrations/20261031021038_marketplace.sql)                         | Modelo inicial del marketplace: perfiles, referencias, publicaciones, fotos, favoritos, conversaciones, reportes y autorización por filas.                         |
| [20261031021047_storage.sql](../../supabase/migrations/20261031021047_storage.sql)                                 | Buckets privados y políticas de archivos. La lectura de fotos respeta la visibilidad del producto; las cargas posteriores se endurecen en processed_image_uploads. |
| [20261031021157_api_functions.sql](../../supabase/migrations/20261031021157_api_functions.sql)                     | Separa implementaciones privilegiadas en tradenet_private y envoltorios de API con derechos del invocador.                                                         |
| [20261110232046_product_catalog.sql](../../supabase/migrations/20261110232046_product_catalog.sql)                 | Búsqueda indexada y guardado transaccional de datos y fotos con control de concurrencia por updated_at.                                                            |
| [20261111235959_social_features.sql](../../supabase/migrations/20261111235959_social_features.sql)                 | Unicidad de reintentos de envío, índices de bandeja/favoritos e historial paginado por fecha e ID con RLS.                                                         |
| [20261112001330_message_body_validation.sql](../../supabase/migrations/20261112001330_message_body_validation.sql) | Valida también peticiones directas a la API: máximo almacenado de 2.000 caracteres y al menos un carácter no blanco.                                               |
| [20261120204049_community_security.sql](../../supabase/migrations/20261120204049_community_security.sql)           | Bloqueos bidireccionales, suspensión consultada en base de datos, reportes con evidencia y acciones administrativas auditadas.                                     |
| [20261120204521_processed_image_uploads.sql](../../supabase/migrations/20261120204521_processed_image_uploads.sql) | Cuotas y reservas de imágenes procesadas. La Edge Function es la entrada autorizada de bytes nuevos; no se reescriben archivos existentes.                         |
| [20261127222845_action_rate_limits.sql](../../supabase/migrations/20261127222845_action_rate_limits.sql)           | Ventanas móviles de frecuencia por cuenta y acción. Los triggers y la RPC de imágenes impiden eludir el límite usando REST directamente.                           |
| [global.css](../../src/styles/global.css)                                                                          | Variables iniciales, normalización y estructura compartida.                                                                                                        |
| [marketplace.css](../../src/styles/marketplace.css)                                                                | Componentes y pantallas funcionales: cuenta, publicación, seguridad y chat.                                                                                        |
| [experience.css](../../src/styles/experience.css)                                                                  | Jerarquía, navegación, filtros, controles y ajustes actuales de UX/UI para escritorio y celular.                                                                   |
