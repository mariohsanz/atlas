# Music Atlas v0.3 — prototipo personal

PWA estática sin dependencias externas, sin servidor ni envío de datos. JavaScript modular nativo, IndexedDB y CSS. No necesita npm.

## Probar en Windows
Desde esta carpeta: `python -m http.server 8000`. Abre http://localhost:8000 y pulsa «Cargar demostración». No abras index.html mediante doble clic (los módulos y service workers necesitan un servidor).

## Publicar en GitHub Pages
Crea un repositorio music-atlas, sube el contenido de esta carpeta a la raíz de main (solo código, nunca historial personal). Settings → Pages → Deploy from a branch → main / (root). Abre la URL que GitHub muestre. Para instalar, utiliza la opción de instalación del navegador si está disponible.

## Datos
Importa uno o varios JSON del historial ampliado o básico. Se excluyen eventos sin artista/canción (incluidos podcasts), se descartan campos privados como IP, y se deduplican por fecha, identificador o metadatos, tiempo y plataforma. La deduplicación es heurística, no un ID oficial de evento. Importar historial real reemplaza la demostración. Una escucha se define provisionalmente como un evento de ≥30 segundos; el tiempo incluye todos los eventos musicales. Fechas agrupadas en Europe/Madrid según hora de finalización. Canciones agrupadas por artista y nombre, álbumes por artista y título; pueden fusionarse versiones homónimas. Exporta una copia antes de borrar datos o cambiar de dominio. El almacenamiento local puede eliminarse por ajustes del navegador. La copia contiene datos normalizados, no todos los campos originales.

## Estado
General, rankings, evolución anual/mensual, hábitos, descubrimientos e historial; fichas sencillas. Atlas de géneros, red radial, rankings animados y enriquecimiento externo pendientes. Sin validación con exportación real todavía. No subir datos personales a GitHub.

## v0.3
Demostración reproducible: `python generate-demo.py` genera `demo-history.json` (19.335 eventos ficticios, 2021–2026). Los géneros son etiquetas simuladas añadidas al esquema Spotify, no campos de la exportación oficial. El modo demo permanece separado del historial personal. Evolución: top 8 global del periodo filtrado, líneas por mes/año, acumulado, posición relativa y cuota dentro del top 8; selector de periodo para ranking de artistas. Meses sin eventos se dibujan como cero observado, no como cobertura garantizada. Integridad: recuento por procedencia y fecha sugerida de revisión, sin notificaciones ni sincronización automática. El modelo admite etiqueta de procedencia, pero no importación nativa de scrobbles sin duración ni reconciliación entre fuentes. Pruebas de sintaxis y motor con el JSON sintético realizadas; navegador de prueba bloqueó acceso local, interfaz no validada de extremo a extremo.
