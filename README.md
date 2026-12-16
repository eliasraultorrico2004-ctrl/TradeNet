# TradeNet

Marketplace web en español, desarrollado en este repositorio desde VS Code con React y Supabase.

La actualización del **13 de diciembre** mejora la navegación, búsqueda, filtros, tarjetas y lectura en celular. Consulta las [referencias y decisiones de UX/UI](docs/mejoras-ux-ui.md). Para mantenimiento, la [guía del código](docs/guia-codigo/README.md) explica arquitectura, recorridos e inventario de archivos, y acompaña los comentarios en español del código fuente.

## Estado del proyecto

La **fase 7: favoritos y mensajería** ya está implementada. Las cuentas, perfiles, publicaciones, fotos, favoritos y conversaciones usan Supabase. Se pueden guardar productos y conversar con su vendedor, con historial privado y actualización automática cada cinco segundos mientras la pestaña esté visible.

La entrega de seguridad del 20 de noviembre añade reportes reales de publicaciones y mensajes, bloqueo de contactos, suspensión y restauración administrativa con auditoría, y procesamiento de imágenes en una Edge Function. Las fotos nuevas se convierten a WebP sin metadatos, con cuota de 100 archivos o 100 MiB por cuenta; las cargas directas quedan denegadas. CAPTCHA quedó configurado el 25 de noviembre: el widget carga y Supabase rechaza solicitudes sin token o con token inválido. La prueba de ingreso con una verificación válida queda pendiente del usuario. Consulta [la configuración y las pruebas de seguridad](docs/fase-8-seguridad.md).

El usuario ya verificó el registro por correo, la confirmación, el ingreso y la persistencia del nombre y avatar con su cuenta real. Los recorridos de favoritos y chat se comprobaron con dos cuentas sintéticas locales; los permisos y la migración también se verificaron en el proyecto remoto. No se crearon cuentas, productos ni mensajes de prueba en Supabase. La revisión integral y la publicación con dominio definitivo siguen pendientes de la fase 8.

La ampliación del 27 de noviembre incorpora CSP y cabeceras contra incrustación en otras webs, confirmación de enlaces externos en mensajes y descripciones, controles contra secretos públicos y revisión de dependencias. Incluye Gitleaks, un workflow de GitHub Actions y Dependabot preparados en el repositorio; su ejecución remota comienza al subir estos archivos a GitHub. Consulta [protección del navegador, enlaces y código](docs/seguridad-navegador-enlaces-repositorio.md).

También están activos en Supabase los límites por cuenta para mensajes, nuevas conversaciones, reportes, creación y edición de publicaciones y procesamiento de imágenes. Usan ventanas móviles de minuto y hora y devuelven un aviso de espera sin borrar borradores. Consulta [los límites y su verificación](docs/limites-de-frecuencia.md).

La primera versión permitirá explorar productos físicos nuevos y usados, crear una cuenta, publicar artículos y conversar con vendedores para acordar una compra. El lanzamiento será en **Bolivia**, con precios en **bolivianos (BOB)**.

El alcance, las pantallas, los datos y los criterios de aceptación están en [docs/fase-1-alcance.md](docs/fase-1-alcance.md).

## Fases de desarrollo

1. Definir la primera versión y sus recorridos.
2. Preparar React, TypeScript, Vite y la navegación.
3. Construir la interfaz adaptable a computadora y celular.
4. Configurar datos, imágenes y permisos en Supabase.
5. Implementar cuentas y perfiles.
6. Conectar publicaciones, catálogo y búsqueda.
7. Añadir favoritos y mensajería.
8. Verificar los recorridos, incorporar moderación básica y publicar.

El documento de alcance registra las decisiones confirmadas y las propuestas pendientes para las siguientes fases.

## Desarrollo local

Requisitos: **Node.js 24 LTS recomendado y npm 11 o superior**, o Node.js 22.22 o superior compatible con las dependencias. La versión 22.9 no alcanza el mínimo. Si usas nvm, `.nvmrc` indica la versión recomendada.

Desde la carpeta del proyecto:

```powershell
npm.cmd install
npm.cmd run dev
```

Abrir la dirección que muestra Vite: normalmente `http://127.0.0.1:5173`. Ese puerto se mantiene fijo; si está ocupado, se debe liberar antes de iniciar. Para detener el servidor, pulsa `Ctrl+C` en su terminal.

En PowerShell, `npm.cmd` evita el bloqueo de `npm.ps1` sin cambiar la política de ejecución. En otras terminales se puede usar `npm`.

`.env.example` documenta `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`; los valores de este entorno están en `.env.local`, excluido de Git. El catálogo necesita esta conexión y muestra un aviso si falta. Los archivos `.env` nunca deben contener claves secretas con prefijo `VITE_`, porque ese prefijo expone valores al navegador. No se usa `EXPO_PUBLIC_` en esta aplicación web.

Durante el desarrollo, Supabase Auth debe tener Site URL `http://127.0.0.1:5173` y Redirect URLs `http://127.0.0.1:5173/**` y `http://localhost:5173/**`. Su configuración fue confirmada por el usuario. Al publicar, se cambiarán por el dominio definitivo. Los enlaces de confirmación usan `/confirmar-correo` y los de recuperación `/actualizar-contrasena`.

## Comprobaciones

```powershell
npm run typecheck
npm run build
npm run preview
npm run test:db
npm run test:config
npm run test:auth
npm run test:products
npm run test:social
npm run test:security
npm run security:check
npm run test:browser-security
npm run security:dependencies
npm run security:secrets
npm run security:secrets -- --history
npm run test:secret-scanner
npm run test:rate-limits
npm run supabase:check
```

`build` comprueba los tipos y genera `dist/`. `preview` permite revisar esa compilación localmente. Al alojar la aplicación, el servidor debe redirigir las rutas de la aplicación hacia `index.html`, para que funcionen al abrir enlaces directos o recargar.

`test:db` comprueba las migraciones y permisos en PostgreSQL en memoria, sin tocar el proyecto remoto. `test:config` valida la configuración pública. `test:auth`, `test:products` y `test:social` usan el SDK real contra respuestas HTTP locales simuladas. `supabase:check` consulta la API real, la configuración pública de Auth, la búsqueda y el rechazo de acceso anónimo a favoritos e historial; no crea productos ni envía mensajes o imprime claves.

Para repetir la revisión visual aislada: `npm.cmd run test:products:preview`. Abre `http://127.0.0.1:5174` y usa `ana@example.test` o `beto@example.test`, con contraseña `Prueba-12345`. Son identidades y productos sintéticos exclusivos de ese proceso; se reinician al detenerlo con Ctrl+C. No se envían correos ni se accede al Supabase remoto. El comando normal `npm.cmd run dev` utiliza las credenciales reales de `.env.local`.

Para probar favoritos y chat sin datos reales: `npm.cmd run test:social:preview`. Usa Ana en `http://127.0.0.1:5174` y Beto en `http://127.0.0.1:5175`, con los correos y contraseña anteriores. Los puertos separan sus sesiones y comparten únicamente la base sintética del proceso. Incluye una conversación con 65 mensajes y un favorito retirado. Los mensajes se descartan al detenerlo.

## Estructura

```text
src/
  app/          Rutas, sesiones, perfiles, favoritos e historial de mensajes
  components/   Navegación, productos, formularios y estados compartidos
  config/       Mercado boliviano y categorías iniciales
  data/         Referencias antiguas de la demostración, fuera de las rutas actuales
  lib/          Filtros, importes, imágenes y destinos internos
  pages/        Pantallas del marketplace y del espacio personal
  styles/       Estilos compartidos y adaptación a celular
public/         Recursos estáticos
supabase/       Migraciones aplicadas y contratos de pruebas SQL
scripts/        Comprobaciones de base de datos, configuración y conexión
docs/           Alcance y registro de las fases
```

## Qué funciona en esta fase

- Inicio, catálogo, detalle y galería con publicaciones y fotos reales, adaptables a computadora y celular.
- Búsqueda de palabras sin distinguir mayúsculas ni tildes comunes del español, filtros por categoría, ciudad, condición y precio, ordenamiento y paginación de 20 productos, aplicados en PostgreSQL. Los filtros se conservan en la URL.
- Registro por correo y contraseña, confirmación y reenvío del enlace.
- Ingreso real, restauración y renovación de sesión; cierre de sesión en el navegador y sus pestañas.
- Solicitud de recuperación y actualización de contraseña con sesión válida.
- Perfil público real sin correo ni privilegios, edición del nombre y carga, reemplazo y eliminación de avatar persistentes.
- Protección del perfil, mis publicaciones, publicación y edición, con retorno después de ingresar y sin redirecciones externas.
- Borradores persistentes, publicación con 1 a 5 fotos, elección de portada y edición atómica de datos y fotos. Una edición antigua se rechaza si la publicación cambió en otra ventana.
- Pausa, reactivación, venta definitiva y eliminación lógica con confirmación; los cambios se conservan al recargar.
- Perfil público del vendedor con sus artículos activos, sin correo ni conversaciones privadas.
- Favoritos privados desde las tarjetas y el detalle, sin duplicados y con páginas de 20 artículos. Los productos retirados muestran un aviso genérico y se pueden quitar.
- Una conversación por comprador y producto, acceso limitado a los dos participantes, mensajes de hasta 2.000 caracteres, fechas e historial en páginas de 50. Se conserva la conversación después de pausar, vender o retirar el producto.
- Reintentos de envío con identificador único para evitar duplicados, texto conservado ante errores y refresco automático cada cinco segundos. No hay adjuntos, indicadores de escritura ni notificaciones fuera del chat en esta versión.
- Estados reales de carga, vacío, error y reintento. Al cerrar sesión se retiran las vistas privadas y sus consultas.
- Configuración centralizada para Bolivia, BOB y productos nuevos y usados.

**Las cuentas y los perfiles guardan datos reales.** Usa un correo que controles en `/registro`. Supabase conserva las credenciales y la aplicación almacena la sesión mediante su SDK; la contraseña no se guarda en el estado de la aplicación. Los perfiles se guardan en `profiles` y sus imágenes en el bucket privado `avatars`, con enlaces de lectura temporales.

**Las publicaciones también guardan datos reales.** Ingresa, abre `/publicar`, completa los datos, añade al menos una foto y pulsa «Publicar producto». Después podrás encontrarlo en `/explorar` y administrarlo desde `/mis-publicaciones`. Los borradores, los artículos pausados, ocultos o eliminados y los vendidos no aparecen entre los productos disponibles. El detalle de un artículo vendido conserva su estado para referencia.

Los archivos usan un bucket privado y enlaces temporales renovables. La eliminación es lógica para conservar las referencias del historial; no borra físicamente las fotos vinculadas. La limpieza automática de archivos abandonados queda pendiente del mantenimiento previo al lanzamiento.

Las imágenes nuevas pasan por `process-image`, desplegada con autenticación obligatoria. La función valida los bytes y dimensiones, ajusta la orientación, limita el lado mayor a 1.600 px (512 px para avatar), retira metadatos y convierte a WebP. Los archivos anteriores conservan sus referencias y su contenido original. `/seguridad` muestra la cuota y permite administrar bloqueos. `/admin/reportes` requiere un permiso de administración comprobado también en PostgreSQL.

Si el correo de confirmación no llega, revisa spam, los límites y la configuración de SMTP en Supabase. El servicio de correo predeterminado tiene restricciones; la aplicación muestra un aviso si una dirección no está autorizada. Consulta [la guía oficial de SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

Los detalles de las entregas están en [fase 2](docs/fase-2-base.md), [fase 3](docs/fase-3-interfaz.md), [fase 4](docs/fase-4-supabase.md), [fase 5](docs/fase-5-cuentas.md), [fase 6](docs/fase-6-publicaciones.md) y [fase 7](docs/fase-7-favoritos-mensajes.md). La siguiente fase abordará la moderación, la revisión final y la publicación.
