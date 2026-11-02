# TradeNet

Marketplace web en español, desarrollado en este repositorio desde VS Code con React y Supabase.

## Estado del proyecto

La **fase 5: cuentas y perfiles** ya está implementada: registro, confirmación de correo, ingreso, recuperación, cierre de sesión y edición persistente del nombre y avatar mediante Supabase. La infraestructura de la fase 4 permanece aplicada en el proyecto remoto.

El catálogo, las publicaciones, los favoritos, los mensajes y la moderación todavía usan datos ficticios y están identificados como demostración. La entrega de correos debe comprobarse con una dirección propia; las pruebas automatizadas de cuentas usan un servicio local aislado.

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
npm install
npm run dev
```

Abrir la dirección que muestra Vite: normalmente `http://127.0.0.1:5173`. Ese puerto se mantiene fijo; si está ocupado, se debe liberar antes de iniciar. Para detener el servidor, pulsa `Ctrl+C` en su terminal.

El catálogo de demostración funciona sin credenciales. Para las cuentas y perfiles reales, `.env.example` documenta `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`; los valores de este entorno están en `.env.local`, excluido de Git. Los archivos `.env` nunca deben contener claves secretas con prefijo `VITE_`, porque ese prefijo expone valores al navegador. No se usa `EXPO_PUBLIC_` en esta aplicación web.

Durante el desarrollo, Supabase Auth debe tener Site URL `http://127.0.0.1:5173` y Redirect URLs `http://127.0.0.1:5173/**` y `http://localhost:5173/**`. Su configuración fue confirmada por el usuario. Al publicar, se cambiarán por el dominio definitivo. Los enlaces de confirmación usan `/confirmar-correo` y los de recuperación `/actualizar-contrasena`.

## Comprobaciones

```powershell
npm run typecheck
npm run build
npm run preview
npm run test:db
npm run test:config
npm run test:auth
npm run supabase:check
```

`build` comprueba los tipos y genera `dist/`. `preview` permite revisar esa compilación localmente. Al alojar la aplicación, el servidor debe redirigir las rutas de la aplicación hacia `index.html`, para que funcionen al abrir enlaces directos o recargar.

`test:db` comprueba las migraciones y permisos en PostgreSQL en memoria, sin tocar el proyecto remoto. `test:config` valida la configuración pública. `test:auth` comprueba las cuentas y los perfiles usando el SDK real contra respuestas HTTP locales simuladas. `supabase:check` necesita acceso a Internet y comprueba la API real y la configuración pública de Auth sin escribir datos; no imprime claves.

Para repetir la revisión visual aislada: `node scripts/preview-auth.mjs`, con Node compatible. Abre `http://127.0.0.1:5174` y usa `ana@example.test` / `Prueba-12345`. Son datos sintéticos exclusivos de ese proceso: no se envían correos ni se accede al Supabase remoto. Detén el proceso con Ctrl+C. El comando normal `npm run dev` utiliza las credenciales reales de `.env.local`.

## Estructura

```text
src/
  app/          Rutas, sesiones reales, carga de perfiles y estado de demostración
  components/   Navegación, productos, formularios y estados compartidos
  config/       Mercado boliviano y categorías iniciales
  data/         Productos, perfiles y conversaciones ficticios
  lib/          Filtros, importes, imágenes y destinos internos
  pages/        Pantallas del marketplace y del espacio personal
  styles/       Estilos compartidos y adaptación a celular
public/         Recursos estáticos
supabase/       Migraciones aplicadas y contratos de pruebas SQL
scripts/        Comprobaciones de base de datos, configuración y conexión
docs/           Alcance y registro de las fases
```

## Qué funciona en esta fase

- Navegación por todas las rutas de la fase 1 y página para direcciones desconocidas.
- Inicio, catálogo, detalle y galería de productos adaptables a celular y computadora, con ilustraciones propias de ejemplo.
- Búsqueda sin distinguir tildes ni mayúsculas, filtros por categoría, ciudad, condición y precio, y ordenamiento. Los parámetros se conservan en la URL; se aplican a los datos ficticios.
- Registro por correo y contraseña, confirmación y reenvío del enlace.
- Ingreso real, restauración y renovación de sesión; cierre de sesión en el navegador y sus pestañas.
- Solicitud de recuperación y actualización de contraseña con sesión válida.
- Perfil público real sin correo ni privilegios, edición del nombre y carga, reemplazo y eliminación de avatar persistentes.
- Protección de `/mi-perfil`, con retorno al destino solicitado después de ingresar y sin permitir redirecciones externas.
- Creación y edición de publicaciones locales con fotos y vista previa, pausa, reactivación, venta y eliminación con confirmación.
- Favoritos, bandeja de conversaciones y envío de mensajes locales de ejemplo.
- Vista de moderación con reportes ficticios, ocultamiento y restauración de publicaciones.
- Selector de estados de carga, vacío y error en las pantallas con contenido, para revisar el diseño.
- Configuración centralizada para Bolivia, BOB y productos nuevos y usados.

**Las cuentas y los perfiles guardan datos reales.** Usa un correo que controles en `/registro`. Supabase conserva las credenciales y la aplicación almacena la sesión mediante su SDK; la contraseña no se guarda en el estado de la aplicación. Los perfiles se guardan en `profiles` y sus imágenes en el bucket privado `avatars`, con enlaces de lectura temporales.

**Las operaciones del catálogo y de las demás pantallas de ejemplo siguen siendo temporales.** Sus cambios, fotos elegidas, favoritos y mensajes se pierden al recargar. El menú distingue la cuenta real de la demostración. Ingresar no convierte los productos ficticios en publicaciones del usuario. La moderación de ejemplo es pública para revisar su diseño; el backend real conserva los permisos restrictivos de la fase 4.

Si el correo de confirmación no llega, revisa spam, los límites y la configuración de SMTP en Supabase. El servicio de correo predeterminado tiene restricciones; la aplicación muestra un aviso si una dirección no está autorizada. Consulta [la guía oficial de SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

Los detalles de las entregas están en [fase 2](docs/fase-2-base.md), [fase 3](docs/fase-3-interfaz.md), [fase 4](docs/fase-4-supabase.md) y [fase 5](docs/fase-5-cuentas.md). La siguiente fase es conectar las publicaciones, el catálogo y la búsqueda a Supabase.
