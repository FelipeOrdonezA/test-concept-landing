# Landing: historia de Carlos

Página estática para GitHub Pages. Los votos, la encuesta y los contactos se guardan en PostHog.

| Archivo | Para qué sirve |
|---|---|
| `sitio/index.html` | La landing |
| `sitio/config.js` | Datos públicos de PostHog: token, número de proyecto e IDs de las encuestas |
| `scripts/resultados.mjs` | Consulta los votos y escribe `resultados.json`, solo con conteos |
| `.github/workflows/publicar.yml` | Publica la página y actualiza los resultados cada 15 minutos, aproximadamente |

Mientras `config.js` esté vacío, la página funciona en modo de prueba y no envía nada.

## Antes de publicar

- [x] Audio del video generado con el plan Starter de ElevenLabs, que incluye licencia comercial. Este repositorio es público y contiene el video.
- [ ] Política de datos de YADAS actualizada: medición de todas las visitas sin identificarlas, encuestas, contacto comercial y uso de PostHog como proveedor.
- [ ] Datos de la bujía del video confirmados con el catálogo.
- [ ] Autorización interna de Yadas para el estudio y el uso de la marca.

## 1. PostHog

Hecho el 2026-12-27: los cinco pasos (proyecto 849868, Estados Unidos), `sitio/config.js` y el secreto `POSTHOG_KEY` en GitHub.

1. Crea la cuenta y un proyecto. Anota la región (Estados Unidos o Europa), el **Project token** (`phc_...`) y el **Project ID**.
2. En la configuración del proyecto, activa la opción para descartar la dirección IP de los visitantes.
3. Crea tres encuestas con presentación **API**, cada una con una sola pregunta de texto abierto, y lánzalas:
   - Votos
   - Encuesta
   - Contacto
4. Copia el ID de cada una. Está en la dirección de la página de la encuesta.
5. Crea una **Personal API key** solo con el permiso **Query: Read** y limitada a este proyecto. Empieza por `phx_`.

La captura automática y la grabación no aplican: la página no carga la librería de PostHog.

## 2. GitHub

1. Crea un repositorio público y sube todo el contenido, incluida la carpeta `.github`.
2. Completa `sitio/config.js`. Esos datos pueden ser públicos.
3. En **Settings > Secrets and variables > Actions**, crea el secreto `POSTHOG_KEY` con la clave `phx_...`. **Nunca la escribas en un archivo.**
4. En **Settings > Pages**, elige **GitHub Actions** como origen.
5. En **Actions**, ejecuta "Publicar landing y resultados".

## 3. Prueba

Abre la página con `#prueba` al final de la dirección, vota, responde la encuesta y deja un contacto. En PostHog deben aparecer tres eventos `survey sent` con `entorno = prueba`. Las pruebas no cuentan en los resultados. Las pruebas automáticas deben cambiar `host` por un servidor local: los envíos al cerrar la página escapan a la simulación de Playwright y llegarían a PostHog como reales. Ese dispositivo queda marcado como prueba; para votar de verdad, usa otro o borra los datos del sitio.

## Qué se guarda

**Encuestas** (evento `survey sent`), siempre que la persona pulsa enviar o responde:

- Votos: `votos`, `orden`, `tipo`
- Encuesta: `enc_int`, `enc_why`, `enc_price`, `enc_sis`, `enc_sat`, `enc_mig`, `enc_nube`, `enc_conf`, `enc_tam`, `completa` (verdadero solo si respondió todas las preguntas que le corresponden)
- Contacto: `nombre`, `telefono`, `negocio`, `tipo`, `quiere_notificacion`, `quiere_piloto`, `quiere_contacto`, `autoriza` y el texto aceptado

**Recorrido**, en todas las visitas y sin identificar a la persona: `landing_viewed`, `section_viewed`, `video_played`, `video_progress`, `video_completed`, `video_skipped`, `features_voted`, `software_interest`, `software_rejected`, `survey_step`, `contact_left`, `visit_summary`.

El identificador de estos eventos (`visita`) es al azar, cambia cada vez que se abre la página y no se guarda en el dispositivo ni se envía con los votos, la encuesta o el contacto. Por eso no se sabe si una visita es de alguien que regresa. Límite: como `contact_left` y el contacto se envían casi al mismo tiempo, quien tenga acceso a PostHog podría relacionarlos por la hora. Quien respondió "No" al aviso anterior sigue sin medirse. Los bloqueadores de anuncios impiden parte de los envíos.

- Todos llevan `dispositivo` y `canal`.
- `video_played` se envía aunque el video arranque solo; para saber si lo vieron, usa `video_progress`.
- `video_progress`: `porcentaje` 25, 50, 75 o 90 del video realmente reproducido. Adelantar no suma.
- `section_viewed`: `seccion` a la que llegó por primera vez en la visita.
- `survey_step`: `paso` de la encuesta (la pregunta o el formulario de contacto) que vio por primera vez en la visita. No incluye la respuesta.
- `visit_summary`: `segundos_activos`, `video_segundos`, `video_segundos_con_sonido`, `video_porcentaje`, `seccion_maxima`, `salida` (el punto exacto donde estaba al salir) y `encuesta` (el paso en que quedó la encuesta). Se envía cada vez que la página se oculta, así que una visita puede tener varios: usa el último de cada `visita`.

`version` vale 2 desde que existen estos datos. El tablero de PostHog excluye la versión 1, que incluye las pruebas previas al lanzamiento.

Cuenta siempre el último envío de cada `distinct_id`. Una persona que edita su voto genera más de un evento, todos con el mismo `$survey_submission_id`, para que PostHog los cuente como una sola respuesta.

**Canales:** comparte un enlace distinto en cada lugar, con `?utm_source=whatsapp`, `?utm_source=facebook`, etc. WhatsApp y muchas aplicaciones no informan de dónde viene la persona, así que sin esa marca aparecen como "Directo o sin identificar". No pongas ahí datos de una persona o empresa.

**Invitaciones:** agrega `?e=CODIGO` al enlace para saber qué empresa votó, respondió o dejó sus datos. En el recorrido solo se registra que llegó por invitación, sin el código. Usa un código al azar, nunca el NIT, el nombre ni el teléfono.

## Límites que debes conocer

- Los resultados pueden tardar más de 15 minutos: GitHub no garantiza la hora de las tareas programadas.
- GitHub apaga las tareas programadas tras 60 días sin actividad en el repositorio.
- Cada tipo de negocio aparece en el filtro solo desde 5 personas, para no revelar respuestas individuales.
- El token es público, así que alguien podría enviar votos falsos. Revisa los datos antes de tomar decisiones.
- La clave `phx_` puede leer todo el proyecto, incluidos los contactos. Si se filtra, elimínala de inmediato en PostHog.
