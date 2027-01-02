# Entreno

App web gratuita para entender tus entrenos y tu cuerpo: fatiga, recuperación, estrés, zonas del cuerpo cargadas,
pulsaciones, mapas de cada salida y calendario con tus próximos retos.

- **Privada.** Funciona en el navegador y tus entrenos se guardan **en tu dispositivo** (IndexedDB).
  Los mapas son de OpenStreetMap, que recibe la zona que miras: [detalle](docs/integraciones.md#mapas).
- **Sincronización automática y gratuita** de entrenos, sueño y recuperación del reloj Suunto a través de intervals.icu.
  Instalación y límites: [docs/integraciones.md](docs/integraciones.md).
- **En todos tus dispositivos, sin base de datos.** Si quieres, lo que apuntas en el móvil aparece en el iPad y al revés, a través de un
  repositorio **privado** de GitHub tuyo: [cómo conectarlo](docs/integraciones.md#varios-dispositivos).
- **Cada persona con lo suyo.** Todos usáis el mismo enlace y cada uno tiene su perfil, sus retos y sus entrenos.
- **Se instala como una app** con "Añadir a pantalla de inicio" y funciona sin conexión.

## Qué hay en cada pantalla
El menú flotante tiene un icono por pantalla; el cuadrado con tu inicial abre tu perfil.
- **Inicio:** preparación de hoy, último entreno, próximo reto, estado del cuerpo y semana.
- **Cuerpo:** recuperación, estrés, fatiga, zonas más cargadas y pulsaciones del último entreno.
- **Salud:** 30 días de sueño, HRV, pulso en reposo y demás medidas del reloj.
- **Carga:** forma, fatiga, horas por semana y zonas de pulso.
- **Rendimiento:** ritmos, tiempos estimados y fuerza.
- **Actividades:** todas tus sesiones. Toca una para ver mapa con calles, municipio, pulso, ritmo, altitud, zonas, parciales,
  músculos y comparación con tus salidas parecidas.
- **Retos:** calendario y cuenta atrás de tus próximas pruebas.
- **Perfil:** tu ficha, el año, récords, zonas de pulso y ajustes.

Recuperación, estrés, fatiga y zonas cargadas son **estimaciones de la app** (cada tarjeta explica su cálculo), no datos de Suunto ni consejo médico.

## Cómo se usa
1. **Perfil → Reloj Suunto** para la sincronización automática.
2. **Perfil → Historial de Strava**, solo si te faltan entrenos antiguos. En strava.com: *Ajustes → Mi cuenta → Descargar o eliminar tu
   cuenta → Solicitar tu archivo*. Te llega un email con el zip; súbelo tal cual. Los repetidos cuentan una sola vez.
3. **Retos → Añadir reto** para apuntar tus pruebas.

## Publicación
Cada `git push` a `main` publica la carpeta [`site/`](site) en GitHub Pages
(*Settings → Pages → Source: GitHub Actions*).

## Probar en local
```
python -m http.server 8765 --directory site
```
y abre <http://localhost:8765>.

Pruebas: `node --test tests/` (Node 24 o posterior).
