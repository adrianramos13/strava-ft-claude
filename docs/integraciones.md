# Integraciones

```
Reloj Suunto → app de Suunto → intervals.icu → Entreno
Export de Strava (zip) ───────────────────────→ Entreno → mapas y municipio: OpenStreetMap
```

## Conectar el reloj
1. En [intervals.icu](https://intervals.icu) → *Settings*, conecta Suunto, activa los datos de *wellness* y pulsa *Download Old Data*.
2. En *Settings → Developer Settings*, crea una **API key**.
3. En Entreno, *Perfil → Reloj Suunto*, pega la clave y pulsa *Conectar*.

La clave se guarda solo en el navegador de ese dispositivo y no va en la copia de seguridad. No la publiques: da acceso a tu cuenta de intervals.icu.

## Quién manda en cada dato
| Dato | Fuente |
|---|---|
| Entrenos presentes en varias fuentes | 1.º export de Strava, 2.º Suunto (intervals.icu), 3.º los que añadiste a mano o por archivo en versiones anteriores. Las demás solo rellenan huecos |
| Sueño, HRV, pulso en reposo y dormido, pasos, VO₂ máx., respiración, oxígeno, peso | Lo que reciba intervals.icu (Suunto) |

**Duplicados** ([`site/js/fuentes.js`](../site/js/fuentes.js)): dos registros son el mismo entreno si empiezan casi a la vez (menos de 10 min y de
media sesión) con duración (±35 %) y distancia (±15 %) parecidas. Los registros a mano se comparan por día y deporte. Se guardan todas las
versiones y se unifican al calcular: nada se suma dos veces ni se pierde.

## Cómo se actualiza
Al abrir la app, al volver a ella y cada 15 minutos mientras está abierta. No hay webhooks ni datos en directo, y con la app cerrada no se descarga nada.
Antes, el reloj tiene que sincronizar con la app de Suunto. Los recorridos GPS llegan de 20 en 20.

Las pulsaciones, el ritmo segundo a segundo y el mapa completo se descargan la primera vez que abres una actividad y quedan guardados en el dispositivo.

## Varios dispositivos
Un repositorio privado de GitHub hace de almacén común; no hay base de datos ni servidor.

1. Crea un repositorio **privado**, por ejemplo `entreno-datos`. No uses el del código, que es público: la app rechaza los repositorios públicos.
2. Crea un [token *fine-grained*](https://github.com/settings/personal-access-tokens/new) con *Only select repositories* → ese repositorio y *Contents: Read and write*.
3. En cada dispositivo, *Perfil → Mis dispositivos*: pega el token y pulsa *Conectar*.

**Qué se comparte:** todo lo que se guarda en la app (perfil, retos, comidas, agua, objetivos, fotos, historial de Strava).
**Qué no:** el token, la clave de intervals.icu y lo que llega del reloj, que cada dispositivo descarga por su cuenta.

**Cuándo:** al abrir la app, al volver a ella, 3 segundos después de cada cambio y cada 5 minutos. Sin conexión se guarda en el dispositivo y se sube después.

**Si dos dispositivos cambian cosas a la vez**, se suman. Si cambian el mismo campo del mismo registro, gana el último que sincroniza. Si uno borra
un registro y el otro lo edita, se conserva. La fusión está en [`site/js/fusion.js`](../site/js/fusion.js) y el envío en [`site/js/nube.js`](../site/js/nube.js).

**Datos nuevos:** basta con añadirlos a `inicial()` en [`site/js/app.js`](../site/js/app.js) y guardarlos con `guardar()`. Se sincronizan solos.

**Ten en cuenta:** GitHub conserva el historial, así que lo borrado sigue en versiones antiguas del repositorio privado. Si pierdes un dispositivo,
borra el token en GitHub.

## Mapas
Las calles son de [OpenStreetMap](https://www.openstreetmap.org/copyright), que recibe la zona que ves en pantalla (no el recorrido).
Para el municipio se le envía el punto de salida redondeado a 1 km, una vez por zona. Sin conexión se ve solo la forma del recorrido.

## Límites
- **Entrenos que solo están en Strava:** intervals.icu no los entrega por su API. Hay que subir el export.
- **Recuperación y estrés de Suunto:** intervals.icu no los entrega. Los que ves en *Cuerpo* los calcula la app ([`site/js/kpi.js`](../site/js/kpi.js)) y no coincidirán con los del reloj.
- **Récords personales:** la app calcula tus mejores ritmos con el entreno completo, no con tramos.
- Si el sueño deja de llegar, prueba *Download Old Data* en intervals.icu o reconecta Suunto: ha habido
  [incidencias](https://forum.intervals.icu/t/suunto-wellness-no-longer-syncs-automatically-manual-download-old-data-works/130829).
- La API es gratuita hoy; sus [condiciones](https://www.intervals.icu/api-terms/) permiten que cobren en el futuro.

## Vías descartadas (29-12-2026)
- **API de Strava:** exige suscripción de pago y prohíbe usar los datos con IA.
- **API de Suunto:** no se concede a particulares, según su [FAQ](https://apizone.suunto.com/faq).
- **Apple Salud:** no recibía el sueño de Suunto.
