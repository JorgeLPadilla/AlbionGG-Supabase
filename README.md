# AlbionGG Builds (Supabase)

Creador de builds de Albion Online. No necesita backend propio:

- **Catálogo** (ítems, hechizos y qué hechizos lleva cada ítem): datos oficiales del juego de
  [ao-data/ao-bin-dumps](https://github.com/ao-data/ao-bin-dumps), importados a Supabase con un script.
- **Imágenes**: servicio oficial `render.albiononline.com` (no se guarda ninguna imagen).
- **Usuarios y builds**: Supabase (Auth + Postgres con Row Level Security).
- **Frontend**: React + Vite.

## Puesta en marcha

### 1. Crear el proyecto en Supabase

En [supabase.com/dashboard](https://supabase.com/dashboard) → **New project** (el plan gratuito permite
2 proyectos activos). Cuando termine de crearse:

1. **SQL Editor** → pega y corre, en orden, cada archivo de `supabase/migrations/`
   (`20261216000000_init.sql`, `20261217000000_content_modes.sql`,
   `20261218000000_guilds_compositions.sql`, `20261219000000_guild_invites.sql` y
   `20261220000000_killboard.sql`) → **Run**.
2. **Project Settings → API**: copia la URL, la llave pública (`anon` / `publishable`) y la secreta
   (`service_role` / `secret`).

### 2. Configurar `.env`

```powershell
Copy-Item .env.example .env
```

Rellena `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `SUPABASE_SECRET_KEY`.
La llave secreta solo la usa el importador; nunca le pongas el prefijo `VITE_`.

### 3. Instalar e importar el catálogo

```powershell
npm install
npm run import
```

Descarga ~150 MB de datos a `.cache/` (solo la primera vez) y sube unos 1 450 ítems y 350 hechizos.
Después de un parche del juego: `npm run import -- --refresh`.

Si prefieres no usar la llave secreta: `npm run import -- --sql catalogo.sql` genera un archivo que
puedes pegar en el SQL Editor.

### 4. Arrancar

```powershell
npm run dev
```

Abre http://localhost:5174.

### Killboard en producción

La API del killboard de Albion (`gameinfo.albiononline.com`) no permite llamadas desde el navegador.
En desarrollo, Vite hace de proxy (`/albion-api/<servidor>`, ver `vite.config.js`). En Vercel lo hace
`api/albion.js` (ver `vercel.json`), que además guarda cada respuesta unos segundos para que varios
usuarios no repitan la misma consulta. En otro hosting hace falta un proxy equivalente: pon su dirección en
`VITE_ALBION_API_BASE`.

## Recolector del radar

Una función de Supabase lee las kills de América cada minuto y guarda 24 horas de dúos y caídos. El radar
pide esa lista ya hecha en vez de leer la API de Albion desde cada navegador. Si el recolector no está
instalado o lleva más de 5 minutos sin leer, el radar vuelve solo a leer la API directamente.

1. Pega `supabase/migrations/20261223000000_radar_collector.sql`, luego `20261224000000_radar_crowd.sql`, `20261227000000_radar_crowd_weapon.sql`, `20261228000000_radar_battles.sql` y `20261229000000_radar_feed_slice.sql` en el SQL Editor.
2. En **Edge Functions** crea una función llamada `collect-kills` con el contenido de
   `supabase/functions/collect-kills/index.ts` y apaga **Verify JWT**.
3. Para revisarlo: `select * from radar_state;` debe tener `finished_at` de hace menos de 2 minutos.

## Publicar en Vercel

Importa el repositorio y agrega solo `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` como variables.
**No agregues `SUPABASE_SECRET_KEY`.** Después, en Supabase → Authentication → URL Configuration, pon la
dirección de Vercel como Site URL y en Redirect URLs.

## Cómo funciona

| Pieza | Dónde |
|---|---|
| Esquema, seguridad y reglas | `supabase/migrations/` (en orden por fecha) |
| Composiciones (roles, puestos) | `src/lib/compositions.js`, `src/components/compositions/`, `src/pages/Composition*` |
| Gremios (código de invitación, rangos, builds del gremio) | `src/lib/guilds.js`, `src/pages/Guild*`, `src/pages/JoinGuildPage.jsx` |
| Killboard (API oficial de Albion, personaje propio, jugadores rastreados) | `src/lib/killboard.js`, `src/components/killboard/`, `src/pages/KillboardPage.jsx`, `src/pages/TrackedPlayersPage.jsx` |
| Modos de contenido y submodos | `CONTENT_TYPES` en `src/lib/albion.js` y la regla `builds_content_type_check` |
| Importador del catálogo | `scripts/import-catalog.mjs` |
| Ranuras, teclas de hechizo, URLs de imágenes | `src/lib/albion.js` |
| Páginas (builds públicas, mis builds, enlace de una build, login) | `src/pages/` |
| Editor, selector de ítems, hechizos y vista previa | `src/components/builds/` |
| Tema (Tailwind, estrellas, colores), igual al AlbionGG original | `src/index.css`, `src/components/ui/` |

En el editor no se elige tier: cada ítem se ofrece una sola vez, en su tier más alto (T8 o el máximo
que exista), y los iconos se piden siempre en calidad 4.

Las builds se guardan solo con la función `save_build()` de la base de datos, que valida en una sola
transacción:

- que cada ítem exista y vaya en esa ranura;
- que el encantamiento no pase del máximo del ítem;
- que un arma a dos manos no lleve mano secundaria;
- que cada hechizo pertenezca a ese ítem y vaya en su tecla (Q/W/E del arma, R del pecho, D de la
  cabeza, F de los zapatos, pasivas P y P2).

Row Level Security: las builds públicas las ve cualquiera, las privadas solo su dueño, y solo el
dueño puede editarlas o borrarlas. El catálogo es de solo lectura para la app.

## Autenticación

- **Correo y contraseña** funcionan sin configurar nada. Supabase manda el correo de confirmación,
  pero su servidor de correo gratuito tiene un límite bajo por hora; para producción configura un
  SMTP propio en **Authentication → Emails → SMTP Settings**, o desactiva la confirmación en
  **Authentication → Sign In / Providers → Email** mientras desarrollas.
- **Discord**: actívalo en **Authentication → Sign In / Providers → Discord** con el Client ID y
  Secret de tu aplicación de Discord, y agrega la URL de callback que te muestra Supabase en el
  portal de desarrolladores de Discord.
- En **Authentication → URL Configuration** agrega `http://localhost:5174` (y tu dominio cuando
  publiques) a las URLs de redirección.

## Respaldos

El plan gratuito de Supabase no guarda respaldos que puedas descargar. Haz uno de vez en cuando con
la cadena de conexión de **Project Settings → Database**:

```powershell
pg_dump "postgresql://postgres.[proyecto]:[contraseña]@[host]:5432/postgres" --schema=public -Fc -f respaldo.dump
```
