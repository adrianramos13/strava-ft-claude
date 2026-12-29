# Integraciones

```
Reloj Suunto → app de Suunto → intervals.icu → Entreno
Export de Strava (zip) ───────────────────────→ Entreno
```

## Conectar el reloj
1. En [intervals.icu](https://intervals.icu) → *Settings*, conecta Suunto, activa los datos de *wellness* y pulsa *Download Old Data*.
2. En *Settings → Developer Settings*, crea una **API key**.
3. En Entreno, *Perfil → Reloj Suunto*, pega la clave y pulsa *Conectar*.

La clave se guarda solo en el navegador de ese dispositivo y no va en la copia de seguridad. No la publiques: da acceso a tu cuenta de intervals.icu.

## Quién manda en cada dato
| Dato | Fuente |
|---|---|
| Entrenos presentes en varias fuentes | 1.º export de Strava, 2.º Suunto (intervals.icu), 3.º archivo, 4.º a mano. Las demás solo rellenan huecos |
| Sueño, calidad del sueño, HRV, pulso en reposo, pasos | Lo que reciba intervals.icu (Suunto) |

**Duplicados** ([`site/js/fuentes.js`](../site/js/fuentes.js)): dos registros son el mismo entreno si empiezan casi a la vez (menos de 10 min y de
media sesión) con duración (±35 %) y distancia (±15 %) parecidas. Los registros a mano se comparan por día y deporte. Se guardan todas las
versiones y se unifican al calcular: nada se suma dos veces ni se pierde.

## Cómo se actualiza
Al abrir la app, al volver a ella y cada 15 minutos mientras está abierta. No hay webhooks ni datos en directo, y con la app cerrada no se descarga nada.
Antes, el reloj tiene que sincronizar con la app de Suunto. Los recorridos GPS llegan de 20 en 20.

## Límites
- **Entrenos que solo están en Strava:** intervals.icu no los entrega por su API. Hay que subir el export.
- **Recuperación y estrés de Suunto:** no los he encontrado entre los datos que intervals.icu importa. «Body Battery» es de Garmin.
- **Récords personales:** la app calcula tus mejores ritmos con el entreno completo, no con tramos.
- Si el sueño deja de llegar, prueba *Download Old Data* en intervals.icu o reconecta Suunto: ha habido
  [incidencias](https://forum.intervals.icu/t/suunto-wellness-no-longer-syncs-automatically-manual-download-old-data-works/130829).
- La API es gratuita hoy; sus [condiciones](https://www.intervals.icu/api-terms/) permiten que cobren en el futuro.

## Vías descartadas (29-12-2026)
- **API de Strava:** exige suscripción de pago y prohíbe usar los datos con IA.
- **API de Suunto:** no se concede a particulares, según su [FAQ](https://apizone.suunto.com/faq).
- **Apple Salud:** no recibía el sueño de Suunto.
