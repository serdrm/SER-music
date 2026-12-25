# Forma parte de SOMOS

Página pública en `/somos` para que alguien deje su correo y, si quiere, su ciudad, y entre en SOMOS. SER le escribe directo cuando sale una canción o cuando toca por esa ciudad.

La lista vive en `public.suscriptores` del proyecto Supabase `ser-music`. RLS está activo y no hay políticas para `anon`: el navegador no puede leer ni escribir la tabla. Solo entra el servidor, con la clave de servicio.

## Ruta

- Página: `somos/index.html` → `https://www.ser-music.com/somos`
- `/avisame` redirige a `/somos` (la query se conserva)
- API: `POST /api/avisame` (`api/avisame.js`, runtime edge)
- Desde la portada, la llamada **Únete a SOMOS** bajo el menú, el pie y la sección `#somos` llevan a `/somos`
- El formulario de la portada usa el mismo `POST /api/avisame`
- Desde `/ciclos` hay un enlace a `/somos?origen=ciclos`
- En `/somos`, SER y «Volver a ser-music.com» regresan a `/`

El formulario pide el correo (obligatorio) y la ciudad (opcional). El servidor:

- recorta el correo y lo guarda en minúsculas
- recorta la ciudad y guarda `null` si viene vacía
- acepta `origen` `somos`, `avisame`, `ciclos` o `web`; cualquier otro valor se guarda como `somos`
- si el campo oculto `website` trae texto, responde como si hubiera entrado y no escribe nada
- si el correo ya está (`23505` o HTTP 409), responde 200 con un mensaje de que ya estaba en la lista, sin devolver el correo ni la ciudad guardados y sin cambiar la ciudad que ya tenía

## Variables de entorno

Ya están en Vercel, en production y preview, y las usa también `/api/subscribe`:

| Variable | Dónde |
| --- | --- |
| `SUPABASE_URL` | Servidor |
| `SUPABASE_SERVICE_KEY` | Servidor. Es la clave `service_role`. |

No hace falta crear variables nuevas para la página. No pongas esa clave en el HTML, en un `NEXT_PUBLIC_` ni en ningún bundle del cliente. El proyecto no expone la clave `anon` en esta página.

El script de CSV lee `SUPABASE_SERVICE_ROLE_KEY`. Si esa variable no existe, usa `SUPABASE_SERVICE_KEY`, que es el nombre que ya tiene el sitio.

La preview de Vercel apunta a la misma base que producción. Un alta de prueba en la preview entra en la lista real. Un correo repetido no duplica la fila.

## Exportar CSV

Desde la raíz del repo, con las variables en el entorno:

```bash
export SUPABASE_URL="https://<ref>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="..."   # o SUPABASE_SERVICE_KEY

node scripts/export-suscriptores-csv.mjs
node scripts/export-suscriptores-csv.mjs --ciudad="Barcelona"
node scripts/export-suscriptores-csv.mjs --ciudad="Caracas" --out=caracas.csv
node scripts/export-suscriptores-csv.mjs --out=-
```

Escribe `suscriptores.csv` (o la ruta de `--out`). `--out=-` lo manda a stdout. Columnas: `email,ciudad,origen,creado_en`, de la más reciente a la más antigua. El filtro de ciudad no distingue mayúsculas. El archivo lleva BOM para que Excel abra bien los acentos, y escapa comas, comillas y saltos de línea.

`/panel` también lista la ciudad y descarga un CSV, detrás de `PANEL_PASSWORD`. El script de arriba no pasa por el panel.

## Esquema

La columna `ciudad` ya está en la base en vivo. Este repo no guarda migraciones de Supabase (`supabase/migrations` no existe), así que no se añade un archivo de migración suelto. El SQL que corresponde a lo que ya está aplicado:

```sql
alter table public.suscriptores
  add column if not exists ciudad text;

create index if not exists suscriptores_ciudad_idx
  on public.suscriptores (lower(trim(ciudad)))
  where ciudad is not null and trim(ciudad) <> '';
```

El índice único del correo es `suscriptores_email_unico` sobre `lower(trim(email))`.

## Correos para mandar a mano

Dos borradores, en la voz de SER. Rellena los corchetes. No llevan cifras ni nombres de otros proyectos.

### Canción nueva

Asunto: Salió [nombre]

```
Ey,

Acabo de sacar [nombre]. Ya está para escuchar.

Si la pones, me cuentas qué tal.

— SER
```

### Concierto

Asunto: Toco en [ciudad]

```
Ey,

El [fecha] toco en [ciudad], en [sala].

Si andas por ahí, nos vemos. Avísame y te dejo el detalle.

— SER
```
