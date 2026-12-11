# ATLAS / 0.3.7 — Underground Archive

Complete static web app, no build step or external JS libraries. Upload all files inside this directory to the root of your GitHub Pages repository (including tracklists.js, core.js, and evolution.js). Keep the same origin and path to retain the local IndexedDB library. The application stores history locally; it does not upload history to GitHub. Export a backup from Settings before replacing files if you have personal data.

Run `python -m http.server 8000` and open `http://localhost:8000`. Load the synthetic demo from Settings; it contains 35,684 fictitious events. All visualizations are computed from the current dataset and filters.

This release replaces the pixel UI with an editorial concrete-grey, charcoal and red-orange design. The atlas is a temporary static, data-driven radial diagram with tooltips; animated navigation is deliberately paused. Album tracklists and images are optional external lookups and may fail, differ by edition, or be unavailable. The image toggle is off by default; only the names used for lookups are sent externally. The language switch and profile remain local placeholders. No scrobbling or social backend is implemented.

All application modules use the 0.3.7 version key. The service worker prefers the network for navigation and has an offline fallback. If an old worker still serves previous content, use the update button or perform a hard refresh after deployment. Do not clear site data unless you have a backup.

`node test.mjs` runs dataset and analytics checks (Node 22 or newer).

## 0.3.7
Monthly labels use EFMAMJJASOND. January displays the two-digit year inside the bar at or above 15% of the chart maximum, otherwise above it. A trackless proportional scrollbar sits above overflowing histograms. External images are opt-in, requested near the visible viewport; artist lookup is no longer restricted to the original demo. Song images use album artwork. Live external results and full browser interaction have not been verified in this environment.

## Spotify experimental (0.3.7)
PKCE sin scopes de usuario, tokens en sessionStorage, renovación durante la sesión. Solo demo sintética; no analiza datos de la API. Ajustes > Conectar Spotify. Redirect URI exacta https://mariohsanz.github.io/atlas/. No incluir Client Secret. Desconectar elimina tokens locales; revocar en Spotify si se desea. La compatibilidad normativa para historiales reales sigue pendiente. La atribución utiliza un recurso alojado en la documentación de Spotify, cuya carga real queda pendiente de prueba.
