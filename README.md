# TradeNet

Marketplace web en español, desarrollado en este repositorio desde VS Code con React y Supabase.

## Estado del proyecto

La **fase 6: publicaciones y catálogo reales** ya está implementada. Las cuentas, perfiles, publicaciones y fotos usan Supabase. Se pueden guardar borradores, publicar, editar, pausar, reactivar, marcar vendidos y eliminar artículos, además de buscar y filtrar el catálogo público.

El usuario ya verificó el registro por correo, la confirmación, el ingreso y la persistencia del nombre y avatar con su cuenta real. Las operaciones de publicaciones se comprobaron con PostgreSQL y el SDK en un entorno aislado; la búsqueda y los permisos de la API también se verificaron en el proyecto remoto. No se cargaron productos ficticios en Supabase. Favoritos, chat y moderación de la interfaz corresponden a las fases siguientes.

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
npm run supabase:check
```

`build` comprueba los tipos y genera `dist/`. `preview` permite revisar esa compilación localmente. Al alojar la aplicación, el servidor debe redirigir las rutas de la aplicación hacia `index.html`, para que funcionen al abrir enlaces directos o recargar.

`test:db` comprueba las migraciones y permisos en PostgreSQL en memoria, sin tocar el proyecto remoto. `test:config` valida la configuración pública. `test:auth` y `test:products` usan el SDK real contra respuestas HTTP locales simuladas. `supabase:check` consulta la API real, la configuración pública de Auth, la búsqueda y el rechazo de guardado anónimo; no crea productos ni imprime claves.

Para repetir la revisión visual aislada: `npm.cmd run test:products:preview`. Abre `http://127.0.0.1:5174` y usa `ana@example.test` o `beto@example.test`, con contraseña `Prueba-12345`. Son identidades y productos sintéticos exclusivos de ese proceso; se reinician al detenerlo con Ctrl+C. No se envían correos ni se accede al Supabase remoto. El comando normal `npm.cmd run dev` utiliza las credenciales reales de `.env.local`.

## Estructura

```text
src/
  app/          Rutas, sesiones, perfiles y consultas de publicaciones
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
- Estados reales de carga, vacío, error y reintento. Las rutas de favoritos y mensajes anuncian su próxima disponibilidad; la moderación ficticia se retiró de las rutas públicas.
- Configuración centralizada para Bolivia, BOB y productos nuevos y usados.

**Las cuentas y los perfiles guardan datos reales.** Usa un correo que controles en `/registro`. Supabase conserva las credenciales y la aplicación almacena la sesión mediante su SDK; la contraseña no se guarda en el estado de la aplicación. Los perfiles se guardan en `profiles` y sus imágenes en el bucket privado `avatars`, con enlaces de lectura temporales.

**Las publicaciones también guardan datos reales.** Ingresa, abre `/publicar`, completa los datos, añade al menos una foto y pulsa «Publicar producto». Después podrás encontrarlo en `/explorar` y administrarlo desde `/mis-publicaciones`. Los borradores, los artículos pausados, ocultos o eliminados y los vendidos no aparecen entre los productos disponibles. El detalle de un artículo vendido conserva su estado para referencia.

Los archivos usan un bucket privado y enlaces temporales renovables. La eliminación es lógica para conservar las referencias del historial; no borra físicamente las fotos vinculadas. La limpieza automática de archivos abandonados queda pendiente del mantenimiento previo al lanzamiento.

Si el correo de confirmación no llega, revisa spam, los límites y la configuración de SMTP en Supabase. El servicio de correo predeterminado tiene restricciones; la aplicación muestra un aviso si una dirección no está autorizada. Consulta [la guía oficial de SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

Los detalles de las entregas están en [fase 2](docs/fase-2-base.md), [fase 3](docs/fase-3-interfaz.md), [fase 4](docs/fase-4-supabase.md), [fase 5](docs/fase-5-cuentas.md) y [fase 6](docs/fase-6-publicaciones.md). La siguiente fase conectará los favoritos y la mensajería.
