# Seguridad de cuentas imágenes y comunidad

Entrega del 20 de noviembre de 2026. Comprende los puntos 1, 6 y 7 solicitados. No declara terminada toda la fase 8 ni cambia los pendientes de publicación del sitio.

## Estado

- **Imágenes y comunidad:** código conectado, migraciones aplicadas y `process-image` desplegada. El correo que indicó el usuario quedó asignado a moderación mediante una operación administrativa registrada, sin incluir su identidad en las migraciones.
- **CAPTCHA, actualización del 25 de noviembre:** widget Turnstile creado por el usuario y site key pública configurada en `.env.local`. El usuario guardó la secret key directamente en Supabase. Se comprobó que registro, ingreso, recuperación y reenvío sin token reciben `captcha_failed`, y que el ingreso con un token inventado también se rechaza. El widget carga en el formulario local. Queda pendiente que el usuario pruebe un ingreso con una verificación válida para confirmar la coincidencia de ambas claves; las pruebas de rechazo no demuestran por sí solas esa coincidencia. Evidencia específica en `captcha-verificacion.json`; el informe general de permisos se regenera con `security:check`.
- Se reactivó el proyecto existente Tradeweb, que estaba pausado. No se crearon proyectos, cuentas ni publicaciones remotas de prueba. No se cambió el plan.

## Activar CAPTCHA real

1. Crear un widget en [Cloudflare Turnstile](https://dash.cloudflare.com/). Autorizar los hostnames de desarrollo y, al publicar, el dominio definitivo. Usar una clave real para producción.
2. Configurar **solo la site key pública** como `VITE_TURNSTILE_SITE_KEY` en `.env.local`. La nueva variable está documentada en `.env.example`.
3. En Supabase Auth, abrir **Bot and Abuse Protection**, activar CAPTCHA, elegir **Turnstile** y guardar la **secret key** directamente allí. Nunca poner esa clave en una variable `VITE_`, en el repositorio ni en el chat.
4. Reiniciar Vite o recompilar la aplicación después de cambiar la variable. Probar registro, ingreso, recuperación y reenvío; verificar también que una llamada directa sin token sea rechazada por Auth cuando corresponda.
5. Conservar la confirmación de correo y las redirecciones autorizadas. El formulario de contraseña de una sesión de recuperación válida no incorpora un CAPTCHA adicional.

`Captcha.tsx` carga el script oficial de Turnstile, retira el widget al desmontarse y descarta tokens vencidos. Cada solicitud consume el token y reinicia la verificación. `accounts.ts` entrega `captchaToken` al SDK en registro, ingreso, recuperación y reenvío. Los formularios impiden enviar mientras hay una site key configurada y falta un token. La protección efectiva frente a llamadas directas requiere el paso 3; el widget por sí solo no la concede.

Referencia: [CAPTCHA en Supabase](https://supabase.com/docs/guides/auth/auth-captcha).

## Procesamiento y cuotas de imágenes

`supabase/functions/process-image` exige JWT y verifica la cuenta con Auth. Solo acepta POST y un multipart acotado por lectura de flujo, incluso sin Content-Length. El MIME declarado se comprueba, pero no se considera prueba suficiente del contenido.

El procesador acepta firmas JPEG, PNG y WebP; limita el original a 5 MiB, 8.000 px por lado y 20 megapíxeles. ImageMagick WASM fija límites de memoria, tiempo, disco y cantidad de imágenes. Lee un solo fotograma, ajusta la orientación, reduce el lado mayor a 1.600 px o 512 px para avatares, retira perfiles y metadatos y escribe un WebP nuevo. Imágenes que excedan los recursos disponibles se rechazan. La dependencia está fijada en `0.0.46` y se comprueba con el procesador real en pruebas.

Una reserva privada por usuario incluye el tamaño procesado y el número de archivos, bajo bloqueo transaccional. La cuota combinada es **100 archivos o 100 MiB**, incluidos archivos aún no vinculados. Las reservas abandonadas sin objeto se recogen al reservar otra carga después de 15 minutos. Eliminar un objeto libera su reserva. Si se pierde una respuesta, la cancelación no retira una reserva cuyo objeto ya existe.

Las políticas de INSERT del cliente en ambos buckets fueron retiradas. El cliente solo carga mediante la función autenticada. Esta verifica propiedad y cuenta activa antes de reservar con la clave de servicio. Únicamente el servidor puede ejecutar la reserva. Las reglas de lectura y de eliminación de archivos vinculados se conservan.

Los archivos anteriores se contabilizaron en la cuota usando su tamaño registrado, con una estimación conservadora de 5 MiB si falta el dato. No se reescribieron sus bytes: la eliminación de metadatos se aplica a **cargas nuevas**. La limpieza general de objetos huérfanos preexistentes sigue siendo mantenimiento pendiente.

`IMAGE_ALLOWED_ORIGINS` de la función admite por defecto `http://127.0.0.1:5173` y `http://localhost:5173`. Al publicar debe contener los orígenes autorizados, separados por comas. La clave de servicio nunca sale del entorno de Supabase. Los enlaces de lectura siguen durando 60 segundos.

Referencia: [procesamiento WASM en Edge Functions](https://supabase.com/docs/guides/functions/examples/image-manipulation).

## Reportes bloqueo y moderación

- Se pueden reportar publicaciones ajenas y mensajes recibidos, con motivo y detalles. El servidor valida el acceso y copia evidencia del contenido; no acepta una evidencia arbitraria del cliente. Hay un solo reporte pendiente por usuario y contenido.
- Un reporte no suspende automáticamente a nadie. El panel `/admin/reportes` permite descartar, ocultar publicaciones o suspender cuentas, siempre con motivo. También permite restaurar cuentas y publicaciones. Los reportes tienen paginación de 20; el resumen muestra las últimas 50 restricciones, publicaciones ocultas y acciones.
- El moderador puede ver la copia del **mensaje denunciado**. No obtiene acceso general al resto de la conversación. El denunciante solo puede consultar sus propios reportes; las tablas de auditoría y restricciones no son de acceso directo para clientes.
- El bloqueo es privado y detiene nuevas conversaciones y mensajes entre ambas personas. No borra el historial ni impide denunciarlo. Se puede desbloquear desde el producto, perfil, chat o `/seguridad`.
- Una suspensión bloquea escrituras y lectura de conversaciones incluso con tokens emitidos antes. Sus productos dejan de ser públicos mientras esté suspendida. La persona todavía puede iniciar una sesión de Auth y ver el aviso de suspensión; **no se elimina su cuenta ni se usa un ban de Auth**. La autorización del servidor aplica la restricción sin esperar a que venza un token.
- No se permite suspenderse a sí mismo ni suspender a otro administrador mediante este flujo. El permiso administrativo no procede de metadatos editables ni del perfil.
- El estado local de reportes y bloqueos se reinicia al cambiar de cuenta. Las consultas de seguridad descartan respuestas de identidades anteriores. La interfaz comprueba periódicamente la disponibilidad, pero el servidor decide cada escritura inmediatamente.

## Comprobaciones

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test:db
npm.cmd run test:auth
npm.cmd run test:products
npm.cmd run test:social
npm.cmd run test:security
npm.cmd run security:check -- --report
```

Las pruebas SQL cubren aislamiento, evidencia, duplicados, bloqueo bidireccional, suspensión con sesión existente, ocultamiento, restauración, cuotas y cierre de cargas directas. Primero se ejecutan los contratos históricos de subida y después se aplica la migración final que los reemplaza y se prueba que las cargas directas queden denegadas.

Las pruebas del SDK verifican tokens CAPTCHA, servicios de comunidad, perfiles, fotos, favoritos y chat. Las pruebas WASM convierten una imagen real, verifican dimensiones y ausencia de perfiles, y rechazan contenido falso o truncado. El chequeo remoto confirma que visitantes no pueden consultar bloqueos/reportes, moderar ni reservar subidas; también verifica el inicio de la función y su rechazo a cargas sin autenticar. El informe está en `fase-8-seguridad-verificacion.json`.

Para repetir los recorridos visuales sin datos remotos: `npm.cmd run test:security:preview`. Ana, en el puerto 5174, tiene permisos de moderación solo en el fixture; Beto está disponible en 5175. Se usan los correos sintéticos y la contraseña documentados para la fase 7. El registro de permisos real no se deduce de estos fixtures.

El despliegue remoto de imágenes inició correctamente y exige autenticación. No se utilizaron credenciales privadas del usuario para crear datos de prueba. Una carga autenticada real debe comprobarse con su sesión y una imagen que desee guardar. El asesor remoto mantiene la advertencia previa de contraseñas filtradas y las notas informativas esperadas sobre tablas privadas con acceso denegado por defecto; no se habilitó la protección de contraseñas filtradas porque no forma parte de los puntos solicitados.
