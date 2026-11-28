# Protección del navegador, enlaces y repositorio

Entrega del 27 de noviembre de 2026: puntos 3, 4 y 6 solicitados. Se conserva el backend y la configuración de CAPTCHA. No se publicaron cambios ni se modificaron datos remotos.

## Política del navegador

`config/browser-security.ts` define una sola política utilizada por Vite en desarrollo, por `vite preview` y por el archivo `dist/_headers` generado al compilar. Las respuestas incluyen:

- CSP con `default-src 'none'`, scripts del sitio y de Cloudflare Turnstile, conexiones al proyecto Supabase configurado, imágenes locales/temporales y de ese proyecto, y los orígenes de Google Fonts que ya usa el diseño.
- `frame-ancestors 'none'` y `X-Frame-Options: DENY`, para impedir que otra página incruste la aplicación en un marco.
- `object-src 'none'`, `base-uri 'none'` y `form-action 'self'`.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` y una Permissions Policy que deshabilita cámara, micrófono, ubicación, pagos y USB, funciones que esta versión no usa.

La política de producción no permite scripts inline ni `unsafe-eval`. Solo el desarrollo permite scripts inline y WebSocket de localhost para React Refresh y HMR. Los estilos inline se conservan porque los usa la aplicación; no se presenta esta política como una CSP estricta basada en nonces ni como sustituto del escape de texto. Turnstile sigue cargando con la política de producción.

La compilación también añade una meta CSP al HTML como respaldo para alojamientos estáticos. **`frame-ancestors`, X-Frame-Options y las demás cabeceras requieren soporte del servidor: no se aplican por una etiqueta meta.** `dist/_headers` sirve para alojamientos compatibles con ese formato, como Cloudflare Pages o Netlify. Al elegir otro alojamiento, se deben trasladar sus valores a la configuración HTTP del servidor y verificar una URL pública. Todavía no hay dominio/alojamiento definitivo configurado; no se afirma que estas cabeceras estén publicadas en Internet. Los deep links también necesitan la redirección SPA existente hacia `index.html`.

## Enlaces y prevención de phishing

`safe-links.ts` analiza URLs HTTP/HTTPS y `www.`, conserva puntuación y texto, y deja esquemas ejecutables, URLs inválidas o con credenciales como texto ordinario. Los dominios internacionales se muestran en su forma ASCII para facilitar la revisión. `SafeText.tsx` se usa en los mensajes y las descripciones de productos, mantiene el escape de React y no interpreta HTML.

Al pulsar un enlace externo, aparece un diálogo con el dominio canónico y la URL completa, la opción de quedarse y la opción de abrir una pestaña con `noopener noreferrer` y sin Referer. Los enlaces HTTP muestran una advertencia adicional. El chat recuerda que no deben compartirse contraseñas ni códigos y conserva los controles de reporte.

El diálogo se monta en `document.body` mediante un portal para no introducir un bloque dentro de un párrafo de mensaje. Se comprobaron apertura, cancelación, destino y atributos del enlace. Estos avisos ayudan a revisar destinos; no detectan automáticamente sitios fraudulentos ni impiden que alguien copie una dirección y la abra por su cuenta o use el menú contextual del navegador. No se consultan servicios externos con URLs privadas del chat.

## Dependencias y secretos

- `npm run security:dependencies` ejecuta `npm audit --audit-level=high`, incluye dependencias de desarrollo y falla ante vulnerabilidades altas o críticas conocidas. Las advertencias de menor severidad siguen apareciendo en el informe. La auditoría no detecta por sí sola todo paquete malicioso.
- `npm run security:secrets` descarga Gitleaks **8.30.1** del repositorio oficial, verifica un SHA256 fijado antes de extraer/ejecutar y analiza archivos actuales, incluidos `dist/` y cambios sin commit. El contenido se analiza localmente; no se sube a un servicio de escaneo. La primera ejecución necesita Internet; las siguientes usan el archivo verificado en `.npm-cache/`.
- `npm run security:secrets -- --history` analiza todo el historial Git. Deshabilita textconv y diff externos; un error de escaneo falla la comprobación aunque no aparezcan hallazgos.
- Las salidas e informes redactan los secretos al 100 %. Los informes temporales quedan en la caché excluida de Git. Se excluyen dependencias instaladas y cachés de herramientas, **no** el frontend compilado ni los archivos de configuración locales.
- `.gitleaks.toml` extiende las reglas estándar y añade claves secretas de Supabase. Las excepciones se limitan al prefijo público `sb_publishable_` y a la contraseña sintética exacta en el archivo de pruebas sociales. Las muestras de pruebas del detector se generan en memoria, sin guardar claves utilizables.
- Vite rechaza variables `VITE_` no autorizadas con valor. Solo se admiten URL y clave publicable de Supabase y la Site key de Turnstile. La clave del cliente debe comenzar por `sb_publishable_`; la compilación se detiene si se intenta usar otra clase de credencial. Al añadir una variable pública legítima hay que ampliar explícitamente la lista.

`.github/workflows/security.yml` prepara comprobaciones en push, pull request, ejecución manual y los lunes a las 12:23 UTC. Usa permisos de lectura, acciones fijadas a commits, sin persistir credenciales del checkout ni utilizar secretos de Supabase/Cloudflare. Revisa archivos e historial, prueba el detector con muestras sintéticas y comprueba dependencias, tipos, compilación y el frontend generado. No utiliza `pull_request_target`.

`.github/dependabot.yml` prepara revisiones semanales de npm y GitHub Actions y propuestas de actualización; no hay fusión automática. **Ambas configuraciones se activarán cuando estos archivos se suban al repositorio y GitHub Actions/Dependabot estén habilitados.** No se enviaron commits ni se cambiaron reglas de protección de ramas. Para impedir una fusión con errores, posteriormente habrá que exigir los checks mediante las reglas de la rama.

## Verificación realizada

- 5 pruebas de URLs, dominios engañosos, esquemas ejecutables, puntuación, CSP y variables públicas.
- 2 pruebas reales de Gitleaks: rechazo de secreto de servidor y JWT privilegiado sintéticos, aceptación de clave publicable sintética.
- 6 contratos existentes de favoritos y mensajería aprobados; tipos y compilación correctos.
- Auditoría npm: **0 vulnerabilidades notificadas** al comprobar esta entrega.
- Gitleaks: sin hallazgos en archivos actuales, frontend compilado y los 8 commits existentes. Esto no garantiza ausencia de cualquier secreto fuera de los patrones y archivos revisados.
- Cabeceras de producción comparadas por HTTP en `/ingresar` y `/explorar` con el archivo `_headers` generado.
- Navegador: avisos en chat y producto, cancelación, HTML de prueba como texto inerte, imágenes de fixture y carga del formulario/Turnstile en producción. Tras corregir el montaje del diálogo, no hubo errores de consola en el recorrido verificado. Se usaron cuentas y contenido sintéticos locales y no se resolvió CAPTCHA ni se inició sesión real durante estas pruebas.

Referencias: [CSP de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html), [CSP de Turnstile](https://developers.cloudflare.com/turnstile/reference/content-security-policy/), [Gitleaks](https://github.com/gitleaks/gitleaks/tree/v8.30.1), [Dependabot](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference).
