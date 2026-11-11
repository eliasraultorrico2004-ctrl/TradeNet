# Fase 5 · Cuentas y perfiles

Implementada el 1 de noviembre de 2026. React web con Supabase Auth, `profiles` y el bucket privado `avatars`. No se modificaron las tablas ni las migraciones ya aplicadas.

## Funciones conectadas

| Recorrido                | Comportamiento                                                                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/registro`              | Valida nombre y contraseñas; registra mediante `signUp`, con `display_name` como único metadato del perfil. Solicita confirmar el correo sin revelar si la cuenta ya existe. |
| `/confirmar-correo`      | Espera la sesión del enlace y regresa al destino interno solicitado. Muestra una alternativa de ingreso o reenvío si el enlace es inválido o venció.                         |
| `/ingresar`              | Comprueba correo y contraseña con Supabase. Conserva un destino interno permitido y traduce los errores a español.                                                           |
| Reenviar confirmación    | Usa `resend` con el correo ingresado, sin exigir completar el resto del formulario.                                                                                          |
| `/recuperar-acceso`      | Solicita un enlace de recuperación; el aviso no revela si el correo pertenece a una cuenta.                                                                                  |
| `/actualizar-contrasena` | Requiere una sesión válida; permite actualizar la contraseña con `updateUser`. Atiende también `PASSWORD_RECOVERY` cuando un enlace regresa al inicio.                       |
| Cerrar sesión            | Usa `signOut` con alcance local: este navegador y sus pestañas. Las pantallas protegidas vuelven al ingreso.                                                                 |
| `/mi-perfil`             | Requiere sesión y correo confirmado. Edita nombre y avatar persistentes y muestra el correo únicamente al propio usuario.                                                    |
| `/usuarios/:id`          | Para UUID reales, consulta el perfil público sin correo ni privilegios. Los identificadores de los vendedores ficticios siguen mostrando perfiles de demostración.           |

Las sesiones se restauran y renuevan mediante el SDK. El observador de Auth es síncrono; las consultas de perfiles se realizan fuera de ese callback. Una respuesta inicial tardía no puede sobrescribir un cierre de sesión posterior. Los componentes descartan respuestas de perfiles que dejaron de estar activos al cambiar de cuenta o desmontarse.

## Avatares

- JPEG, PNG y WebP de hasta 5 MB, con vista previa y comprobación de que el archivo se abre como imagen.
- Se verifica la identidad mediante `getUser` antes de guardar; el cliente no recibe un ID de propietario editable.
- Cada subida usa una ruta nueva `usuarioUUID/archivoUUID.ext`, sin sobrescrituras.
- Primero se sube el archivo y después se vincula al perfil. Si falla el guardado, se intenta retirar la subida incompleta; las políticas impiden borrar una imagen que quedó vinculada.
- Al reemplazar o quitar una imagen, se guarda el perfil antes de retirar el archivo anterior. Si falla esa limpieza, el perfil queda guardado y se informa la tarea pendiente. No hay aún un proceso automático para recoger archivos huérfanos.
- Las URLs de lectura duran 60 segundos; se renuevan cada 45 segundos y al recuperar el foco. Un enlace emitido puede seguir funcionando hasta vencer aunque se retire la referencia al avatar.

Los límites y la propiedad se verifican también en las políticas y restricciones de Supabase, independientemente de la interfaz. Los metadatos editables del usuario no conceden permisos administrativos.

## Configuración de correo

El usuario confirmó estas URLs en el panel de Supabase del proyecto **Tradeweb**:

```text
Site URL: http://127.0.0.1:5173
Redirect URLs:
http://127.0.0.1:5173/**
http://localhost:5173/**
```

Los destinos de los correos se construyen con el origen actual de la aplicación. Los enlaces de confirmación incluyen solamente un destino interno admitido. No se reenvían URLs externas, parámetros arbitrarios ni tokens de la URL de entrada. El SDK consume el fragmento de sesión; los errores de enlaces se sustituyen por mensajes propios y se retiran de la dirección del navegador.

En esta aplicación exclusivamente de cliente se utiliza el flujo implícito de Supabase JS, con detección automática de sesión en la URL. Si posteriormente se incorpora renderizado de servidor, deberá revisarse el flujo y el almacenamiento de sesiones. Véanse las guías oficiales de [contraseñas](https://supabase.com/docs/guides/auth/passwords), [redirecciones](https://supabase.com/docs/guides/auth/redirect-urls) y [eventos de Auth](https://supabase.com/docs/reference/javascript/auth-onauthstatechange).

La API real confirmó que el registro y el proveedor de correo están habilitados y que se exige confirmación. Esto no verifica la entrega de un correo: SMTP y recepción en la bandeja se comprueban por separado. El servicio predeterminado restringe los destinatarios a miembros del equipo del proyecto; para otros destinatarios y para el lanzamiento se necesita un proveedor SMTP propio. [Documentación oficial de SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

No se deshabilitó la confirmación ni se crearon cuentas remotas de prueba. Tampoco se enviaron correos durante estas comprobaciones.

## Verificación realizada

| Comprobación                         | Resultado                                                                                                                                                                                                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`                      | TypeScript y compilación correctos, sin aviso de tamaño de fragmentos. SDK de Supabase separado del código principal.                                                                                                                                                         |
| `npm run test:auth`                  | 8 grupos correctos: SDK real con HTTP simulado, registro y destinos, ingreso, sesión persistida y renovada, cambio de contraseña, cierre, errores, carreras de sesión y operaciones de perfil y avatar.                                                                       |
| `npm run test:db`                    | 21 grupos correctos en PostgreSQL aislado, incluidos perfiles propios y ajenos, cuentas sin confirmar, columnas protegidas, archivos y privacidad.                                                                                                                            |
| `npm run test:config`                | 2 pruebas correctas de configuración pública y rechazo de claves secretas.                                                                                                                                                                                                    |
| `npm run supabase:check`             | API real accesible, correo/registro habilitados, confirmación requerida, 6 categorías, 10 ciudades, mensajes anónimos denegados y esquema privado no expuesto.                                                                                                                |
| Ingreso contra Supabase real         | Credenciales ficticias inexistentes rechazadas; se mostró el error comprensible y se conservaron los campos para corregirlos.                                                                                                                                                 |
| Navegador con servicio local aislado | Ingreso, guardado y persistencia de nombre y avatar tras recargar, perfil público sin correo, eliminación de avatar, validación de registro, solicitudes simuladas de correo, enlace de recuperación válido, enlace vencido y cierre sincronizado entre dos pestañas.         |
| Diseño adaptable                     | Registro y perfil revisados a 390 px mediante un iframe de prueba; sin desbordamiento horizontal. La API de cambio de tamaño del navegador no se aplicó en este entorno, por lo que se usó ese marco para verificar las reglas CSS. También se revisó la vista de escritorio. |
| Asesor de seguridad remoto           | Sin advertencias. Permanecen las dos notas informativas previstas para las tablas privadas que deniegan acceso directo.                                                                                                                                                       |

`scripts/preview-auth.mjs` ejecuta el servicio sintético y Vite en `http://127.0.0.1:5174`. No carga las credenciales reales en ese proceso ni se importa desde `src/`. Permite repetir las pruebas visuales sin enviar correos y sin crear usuarios en el proyecto remoto. Los datos se reinician al detenerlo. La aplicación normal se inicia con `npm run dev` en el puerto 5173.

## Comprobación pendiente con un correo propio

1. Iniciar la aplicación normal y abrir `/registro`.
2. Crear una cuenta con una dirección que controles, abrir el correo de confirmación y verificar el regreso a TradeNet.
3. Guardar nombre y avatar, recargar y abrir el perfil público en otra sesión: el correo no debe aparecer.
4. Cerrar sesión, ingresar de nuevo y solicitar recuperación; abrir el enlace recibido y elegir una contraseña nueva.
5. Si el proveedor rechaza el destinatario o no entrega el correo, revisar SMTP, spam y límites en el panel de Supabase. Las credenciales SMTP deben configurarse allí, nunca en variables `VITE_`.

En la entrega inicial las operaciones autenticadas se comprobaron con el SDK, servicios aislados y los permisos SQL de la fase 4. Posteriormente, el usuario confirmó que recibió el correo, pudo ingresar y que el nombre y avatar se conservaron después de recargar con su cuenta real. El enlace se abrió inicialmente desde un celular; durante el desarrollo `127.0.0.1` debe abrirse en la computadora que ejecuta Vite. La recuperación real de contraseña sigue pendiente de una prueba con el correo propio.

## Límite de esta entrega y siguiente fase

La cuenta y el perfil operan sobre datos reales. Las publicaciones, favoritos, conversaciones y reportes de la interfaz continúan en memoria, con avisos explícitos. Las pantallas de demostración no representan datos de la persona autenticada; su moderación sigue siendo una vista pública de diseño. Las publicaciones reales de un perfil se conectarán en la fase 6, junto con el catálogo, los filtros, las fotos y la gestión de artículos por su propietario.
