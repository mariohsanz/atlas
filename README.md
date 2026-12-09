# ATLAS / 0.3.5 — Underground Archive

Complete static web app, no build step or external JS libraries. Upload all files inside this directory to the root of your GitHub Pages repository (including tracklists.js, core.js, and evolution.js). Keep the same origin and path to retain the local IndexedDB library. The application stores history locally; it does not upload history to GitHub. Export a backup from Settings before replacing files if you have personal data.

Run `python -m http.server 8000` and open `http://localhost:8000`. Load the synthetic demo from Settings; it contains 19,335 fictitious events. All visualizations are computed from the current dataset and filters.

This release replaces the pixel UI with an editorial concrete-grey, charcoal and red-orange design. The atlas is a temporary static, data-driven radial diagram with tooltips; animated navigation is deliberately paused. Album tracklists and images are optional external lookups and may fail, differ by edition, or be unavailable. The image toggle is off by default; only the names used for lookups are sent externally. The language switch and profile remain local placeholders. No scrobbling or social backend is implemented.

All application modules use the 0.3.5 version key. The service worker prefers the network for navigation and has an offline fallback. If an old worker still serves previous content, use the update button or perform a hard refresh after deployment. Do not clear site data unless you have a backup.

`node test.mjs` runs dataset and analytics checks (Node 22 or newer).
