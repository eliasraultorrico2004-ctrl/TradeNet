# Mejora de UX/UI y documentación del código

Actualización del 13 de diciembre de 2026. Se mantiene React web, la identidad verde de TradeNet y el alcance de Bolivia/BOB.

## Referencias consultadas

- [Wallapop: recorrido del comprador](https://about.wallapop.com/es-buyers-landing-es/). Se tomó como referencia la prioridad de buscar, filtrar y guardar productos, y el acceso a información para comprar con cuidado.
- [Vinted: guardar artículos como favoritos](https://www.vinted.es/help/267?access_channel=hc_topics). Se tomó como referencia el corazón junto al producto y el acceso directo a favoritos cerca de la cuenta. La página también presenta búsqueda y venta en su navegación.
- [Mercado Libre Bolivia: categorías](https://www.mercadolibre.com.bo/categorias). El buscador permitió identificar el acceso por categorías; la apertura directa no estuvo disponible, por lo que no se atribuyen a esta referencia detalles visuales no comprobados.

Estas referencias orientan patrones de uso. No se copiaron sus marcas, diseños ni imágenes; tampoco se añadieron pagos, envíos, seguros o avisos de actividad que TradeNet no tenga implementados.

## Cambios implementados

| Antes                                                       | Ahora                                                                        | Propósito                                                        |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Búsqueda concentrada en inicio y catálogo                   | Campo global en la cabecera                                                  | Iniciar otra búsqueda desde una pantalla del marketplace.        |
| Favoritos y mensajes dentro del menú de cuenta              | Accesos directos en escritorio y barra inferior en celular                   | Reducir pasos para volver a productos y conversaciones.          |
| Filtros en un formulario ancho sobre los resultados         | Columna lateral en escritorio; desplegable en celular                        | Mantener resultados visibles y agrupar criterios.                |
| Limpieza de todos los filtros como salida principal         | Etiquetas para quitar un criterio, conservando los demás                     | Ajustar una búsqueda sin empezar de nuevo.                       |
| Textos secundarios y controles pequeños                     | Escala tipográfica más legible, campos de 16 px y controles táctiles amplios | Mejorar lectura y operación con teclado o pantalla táctil.       |
| Portada con cajas y órbitas decorativas                     | Composición SVG propia de objetos y acceso a categorías                      | Explicar el carácter del marketplace sin inventar publicaciones. |
| Vacío de búsqueda y vacío del catálogo con el mismo mensaje | Explicaciones y acciones diferentes                                          | Ayudar a recuperar una búsqueda o crear la primera publicación.  |
| Actualización de fotos como control permanente del catálogo | Reintento junto a la imagen cuando no está disponible                        | Mostrar la recuperación donde ocurre el problema.                |
| Menú de cuenta abierto hasta navegar o volver a pulsarlo    | Cierre por Escape o clic exterior                                            | Mejorar el manejo con teclado y puntero.                         |

La navegación conserva las rutas existentes y sus límites de acceso. Los filtros, orden y página siguen en la URL. El formulario de resultados conserva los criterios aplicados al buscar otro término; la búsqueda global inicia una búsqueda nueva.

## Archivos de la interfaz

- `src/components/Layout.tsx`: cabecera, búsqueda global, accesos privados, menú y barra móvil.
- `src/components/MarketplaceArtwork.tsx`: ilustración SVG decorativa propia.
- `src/pages/HomePage.tsx`: portada, categorías y productos recientes reales.
- `src/pages/ExplorePage.tsx`: filtros adaptables, etiquetas de criterios y resultados.
- `src/components/SearchForm.tsx`: validación compartida y aviso opcional tras una búsqueda válida.
- `src/components/Listing.tsx`: tarjetas, reintento de foto y estados vacíos contextualizados.
- `src/pages/ProductPage.tsx` y `src/components/Social.tsx`: contacto prioritario, bloqueo secundario y reintento cuando falla la comprobación de contacto.
- `src/styles/experience.css`: sistema visual y variantes de tamaño; se carga después de los estilos anteriores.

## Documentación para ingeniería

Se añadieron cabeceras de responsabilidad y comentarios en español a los 84 módulos TypeScript/JavaScript, más las funciones y métodos relevantes. Se explican también SQL, estilos, entrada HTML, favicon y automatizaciones del repositorio. Los JSON estrictos, dependencias y datos generados no se llenan de comentarios incompatibles con sus formatos.

La [guía del código](guia-codigo/README.md) incluye arquitectura, recorridos, estado y efectos, permisos, configuración, diferencias entre datos reales y demostraciones, pruebas y un inventario enlazado por archivo.

Las anotaciones se comprobaron contra el árbol sintáctico de los módulos para conservar su comportamiento. Los comentarios de las nueve migraciones preservan las sentencias SQL: no se aplicaron cambios a tablas, permisos o funciones del proyecto remoto por esta actualización.

## Verificación

La compilación de producción y la comprobación de tipos pasaron. También pasaron **41 grupos de PostgreSQL** y **41 pruebas de servicios, configuración y seguridad**. La auditoría de documentación detectó **388 comentarios JSDoc** en los 84 módulos TypeScript/JavaScript y verificó que los archivos ajenos a los cambios de interfaz conservaran su código ejecutable.

Los recorridos de interfaz se revisaron en el servidor local de seguridad con cuentas y productos sintéticos: búsqueda, filtros, eliminación de un criterio, búsqueda sin coincidencias, validación de precios, navegación móvil, favoritos, detalle, publicación y envío de mensajes. Se comprobó el diseño a 390 px sin desbordamiento horizontal. Los filtros se conservan al recargar y la lista vuelve a mostrar resultados al limpiarlos.

El resultado completo está en [ux-ui-verificacion.json](ux-ui-verificacion.json). El escaneo de secretos final no encontró filtraciones. Las ventanas y servidores de prueba se cerraron al terminar.

Para revisar la aplicación con la configuración real del equipo:

```powershell
npm.cmd run dev
```

Para probar con datos sintéticos y sin escribir en Supabase:

```powershell
npm.cmd run test:security:preview
```
