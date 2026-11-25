# Fase 7: favoritos y mensajería

Implementada el 11 de noviembre de 2026 (Bolivia). Las dos migraciones y el informe de conexión usan marcas de tiempo UTC; la validación final se aplicó después de medianoche UTC.

## Funcionalidad

- Corazón en catálogo, inicio, perfil del vendedor y detalle del producto; guardar y quitar favoritos persistentes. Los visitantes ingresan antes de guardar.
- `/favoritos` muestra páginas de 20 registros de la cuenta. Si un artículo está vendido, pausado, oculto o eliminado, conserva una entrada «Publicación no disponible» que se puede quitar, sin mostrar título ni fotos retiradas.
- «Contactar al vendedor» crea o recupera una conversación por comprador y publicación. El propio vendedor no puede iniciar una conversación consigo mismo y solo se crean conversaciones sobre artículos activos y visibles.
- `/mensajes` ofrece una bandeja de 20 conversaciones por página y enlaces directos a cada hilo. Cada conversación muestra al otro participante, una referencia al artículo, el historial y el formulario de envío.
- Mensajes de texto, remitente, fecha y hora. Se cargan primero los últimos 50 mensajes y se pueden consultar los anteriores sin duplicados, incluso cuando varias filas comparten la misma fecha.
- La bandeja y el chat consultan cambios cada cinco segundos mientras la pestaña está visible; también al recuperar foco. El detalle de disponibilidad de la publicación se renueva cada 15 segundos. No se implementaron indicadores de escritura, adjuntos ni notificaciones fuera de la pantalla.
- Reintentos del mismo envío usan el mismo `client_nonce`. Si se perdió la respuesta después de guardar, se recupera el mensaje ya existente. Ante un error el formulario conserva el texto para volver a enviar. No se guardan borradores de mensajes entre recargas.
- Las conversaciones anteriores permiten seguir respondiendo aunque el producto se pause, venda o retire. La referencia mínima del título queda accesible únicamente a los participantes.

## Archivos principales

| Archivo                                                  | Responsabilidad                                                                                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/supabase/social.ts`                             | Consultas y operaciones del SDK: favoritos, bandeja, creación de conversación, historial y envío con reconciliación de reintentos. |
| `src/app/useSocial.ts`                                   | Consultas identificadas por cuenta, descarte de respuestas antiguas, actualización periódica y aviso de cambios de favoritos.      |
| `src/app/useMessages.ts`                                 | Historial por cursor, combinación por ID y consulta de mensajes nuevos en páginas consecutivas.                                    |
| `src/components/Social.tsx`                              | Corazones y contacto con el vendedor; evita acciones simultáneas desde el mismo control.                                           |
| `src/pages/FavoritesPage.tsx`                            | Favoritos reales y estado genérico para publicaciones retiradas.                                                                   |
| `src/pages/MessagesPage.tsx`                             | Bandeja, chat, formulario, fechas y carga de mensajes anteriores.                                                                  |
| `src/app/App.tsx`                                        | Rutas privadas de favoritos y mensajes, protegidas por `RequireAuth`.                                                              |
| `supabase/migrations/20261111235959_social_features.sql` | Identificador único de reintento, índices y función de historial.                                                                  |

## Seguridad y datos

La migración adicional `supabase/migrations/20261112001330_message_body_validation.sql` limita el texto almacenado a 2.000 caracteres y rechaza mensajes compuestos solo por espacios, tabulaciones o saltos de línea, también al llamar directamente a la API.

Se mantienen las políticas RLS y los triggers de la primera migración: favoritos solo para su dueño confirmado; conversaciones y mensajes solo para comprador y vendedor confirmados. Un administrador no obtiene acceso a chats ajenos. El cliente no puede establecer participantes, remitente ni fecha; tampoco editar ni borrar mensajes.

La nueva función pública de historial es `SECURITY INVOKER`, usa `search_path` vacío y conserva RLS. Solo `authenticated` puede ejecutarla. Valida el límite y el par de campos del cursor. La restricción única `(sender_id, client_nonce)` impide duplicar un envío. Los índices cubren favoritos recientes y las bandejas de comprador/vendedor; el historial conserva su índice por conversación, fecha e ID.

Las respuestas privadas se descartan al cambiar de cuenta o ruta. Al cerrar sesión desaparecen el historial y el formulario de las pestañas abiertas; no se conserva una caché global de mensajes o favoritos. El contenido del mensaje se representa como texto de React, sin interpretar HTML. Se siguen usando únicamente la clave publicable y la sesión del SDK; `.env.local` permanece fuera de Git.

El asesor de Supabase no detectó problemas de seguridad nuevos. Permanece la advertencia existente sobre protección de contraseñas filtradas desactivada, por resolver antes del lanzamiento: [documentación de Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Las dos observaciones informativas sobre tablas privadas sin políticas corresponden a la denegación por defecto ya documentada.

## Verificación realizada

- **28 grupos de pruebas PostgreSQL:** migraciones completas, permisos por columna, RLS, unicidad, remitente/fecha protegidos, historial con 123 mensajes de la misma fecha, cursores hacia ambos sentidos y rechazo de acceso para terceros, administradores ajenos, cuentas sin confirmar y visitantes.
- **23 pruebas del SDK/configuración:** incluye seis de favoritos y mensajes, con páginas completas, conversación duplicada por carrera, producto retirado, fallos de red y pérdida de respuesta de un envío.
- `typecheck` y compilación de producción correctos.
- Navegador: dos cuentas sintéticas en puertos distintos; guardar y quitar favoritos, persistencia al recargar, aislamiento por cuenta, contacto sin duplicar hilo, envío y respuesta con actualización automática, carga de 65 mensajes y continuidad del chat después de pausar el producto.
- Vista de 390 px: bandeja y chat, envío, saltos de línea y ausencia de desbordamiento horizontal (ancho útil y desplazamiento horizontal: 375 px).
- Cierre de sesión: redirección al ingreso y retiro del historial y formulario en la pestaña y en la vista móvil abierta.
- Compilación de producción con configuración real: catálogo público y redirección al ingreso al abrir un enlace privado. Comprobador remoto: favoritos e historial rechazan a visitantes; esquema privado fuera de la API. Resultado en `fase-7-verificacion.json`.

No se crearon usuarios, productos, favoritos, conversaciones ni mensajes ficticios en el proyecto remoto. Los datos del recorrido visual viven solo en el proceso local de prueba. La migración remota y sus permisos sí quedaron aplicados.

## Cómo probar

Para utilizar Supabase real, abre una terminal en la carpeta TradeNet y ejecuta:

```powershell
npm.cmd run dev
```

Abre `http://127.0.0.1:5173`. Publica un artículo con una cuenta; en otra ventana de navegador con sesión independiente, ingresa con una segunda cuenta confirmada. Guarda el artículo, revisa Favoritos y pulsa «Contactar al vendedor». En la primera cuenta, abre Mensajes y responde. Recarga y comprueba que se conserve el historial. Pausa la publicación y comprueba que se pueda continuar la conversación existente.

Para repetir el recorrido con identidades sintéticas y sin acceder a Supabase:

```powershell
npm.cmd run test:social:preview
```

Usa `ana@example.test` en `http://127.0.0.1:5174` y `beto@example.test` en `http://127.0.0.1:5175`, ambos con contraseña `Prueba-12345`. Hay una bicicleta del vendedor Beto, una cámara de Ana, un hilo con 65 mensajes y un favorito retirado. Estos datos se reinician al detener el proceso con Ctrl+C. El comando de desarrollo normal no carga estos fixtures.

La fase 8 queda pendiente: reportes y moderación de la interfaz, revisión integral, ajustes de lanzamiento y publicación con dominio definitivo.
