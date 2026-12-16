# Investigación de Security checks

Revisión del 16 de diciembre de 2026.

## Causa comprobada

En la ejecución [49515308150](https://github.com/eliasraultorrico2004-ctrl/TradeNet/actions/runs/49515308150), del 15 de diciembre, `secrets` terminó correctamente: archivos, historial Git y pruebas del detector no presentaron errores. `dependencies-and-browser` instaló las dependencias y falló en `npm run security:dependencies`, que ejecuta `npm audit --audit-level=high`. Las pruebas posteriores y la compilación quedaron omitidas por ese fallo previo; no eran fallos demostrados de esas pruebas.

Se comprobó el mismo paso fallido y el éxito de `secrets` en las ejecuciones [47969391951](https://github.com/eliasraultorrico2004-ctrl/TradeNet/actions/runs/47969391951) y [47539671847](https://github.com/eliasraultorrico2004-ctrl/TradeNet/actions/runs/47539671847). Se consultaron estados de trabajos, pasos y anotaciones mediante la API pública; no se descargó el archivo de logs autenticado. El error de la auditoría se reprodujo localmente con el lockfile del proyecto.

La auditoría identificó una dependencia de severidad alta, `react-router` 8.5.0, con dos avisos:

- [GHSA-2rq8-3rm6-2w8f](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f): consumo excesivo de recursos al expandir rutas durante procesamiento del servidor.
- [GHSA-qhgm-jj2j-75wj](https://github.com/advisories/GHSA-qhgm-jj2j-75wj): contaminación de prototipos en el deserializador de datos.

Ambos avisos se incorporaron a GitHub Advisory Database el 1 de diciembre y señalan 8.5.1 como versión corregida de la rama 8. Esto explica que una auditoría anterior sin hallazgos pueda fallar después sin cambios en el código. npm comprueba la versión del paquete, aunque la posibilidad de explotación dependa del modo de uso: los avisos describen modos Framework/SSR, mientras que TradeNet se monta con `createRoot` y `BrowserRouter` en el navegador. No se hizo una demostración de explotación contra la aplicación.

## Corrección y validación

Se actualizó únicamente React Router a 8.5.1, cambiando el mínimo permitido a `^8.5.1` en `package.json` y el paquete resuelto y su integridad en `package-lock.json`. No se redujo la severidad del control ni se desactivó la auditoría. Se conservaron los cambios locales previos del usuario.

Con Node.js 24 y npm 11 se verificaron localmente:

- `security:dependencies`: 0 vulnerabilidades notificadas.
- `test:browser-security`: 5 pruebas aprobadas.
- `test:rate-limits`: 6 pruebas aprobadas.
- `test:db`: 41 grupos aprobados.
- `build`: tipos y compilación aprobados.
- `security:secrets`: sin hallazgos en fuentes y frontend compilado.
- Escaneo completo del historial: 9 commits, sin hallazgos.
- `test:secret-scanner`: 2 pruebas aprobadas.

No se realizó una instalación limpia en Linux ni una nueva ejecución remota de GitHub Actions. Los resultados anteriores son locales; GitHub seguirá mostrando el fallo del commit antiguo hasta que se suba la corrección y se ejecute el workflow sobre ese nuevo commit. Reejecutar únicamente el commit antiguo vuelve a instalar 8.5.0 desde su lockfile.

Archivos de la corrección: `package.json`, `package-lock.json` y este registro. Mensaje sugerido: `fix(deps): actualiza React Router para resolver la auditoría de CI`.
