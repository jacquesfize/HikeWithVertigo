# HikeWithVertigo

Finds the sections of a hike that may be difficult for people with a fear of heights.
Open a GPX file: the app measures the terrain on both sides of the trail and shows where
the drops are, why a section is flagged, and what it looks like in 3D.

The information icon of each section in the list shows how its score is made. The app can be installed, and one
hike at a time can be saved for use without network (needs HTTPS or localhost). After an update,
it shows once what changed; the list is in `src/news.ts`.

It helps prepare an outing. It is not a safety guarantee or medical advice.

## Run it

Only Docker is needed.

| Task | Command |
|---|---|
| Develop, with live reload | `docker compose up`, then http://localhost:5173 |
| Types and tests | `docker compose run --rm app npm run check` |
| Deploy | `docker compose -f compose.prod.yaml up -d --build`, then http://localhost:8080 |

Change the ports with `DEV_PORT` and `PORT`. After changing dependencies, run
`docker compose down -v && docker compose up --build`.

The production image is nginx serving static files: no backend, database or key. The build
fails if types or tests fail. Put it behind a reverse proxy for HTTPS. If you add a map
service, also allow it in the `Content-Security-Policy` line of `docker/nginx.conf`.

## Documentation

User guide, installation and scoring method, in French, in `docs/` (MkDocs).

| Task | Command |
|---|---|
| Read and edit, on http://localhost:8000 | `docker compose -f compose.docs.yaml up docs` |
| Build into `site/` | `docker compose -f compose.docs.yaml run --rm docs build --strict` |
| Redo all screenshots | `docker compose -f compose.docs.yaml run --rm screenshots` |
| Redo some (`--list` gives the names) | `docker compose -f compose.docs.yaml run --rm screenshots carte reglages` |
| Check the scoring tables against the code | `docker compose -f compose.docs.yaml run --rm tables` (`--write` updates them) |
| Stop what these commands started | `docker compose -f compose.docs.yaml --profile tools down` |

## Data

| Need | Source |
|---|---|
| Terrain in France | IGN LiDAR HD (0.5 m), then RGE ALTI for its gaps |
| Terrain elsewhere | Terrain Tiles on AWS, much coarser: the app shows a warning |
| Base maps | IGN Plan and aerial photo, OpenStreetMap |
| Cables, ladders, bridges, SAC grade | OpenStreetMap through Overpass; optional |

The GPX file and the exact route stay in the browser. These services receive the map areas to
load, which reveal roughly where the hike goes: fixed map blocks
of about 300 m or more for terrain, standard map tiles, and squares of about 2 km for OpenStreetMap.

## How detection works

1. The trail is resampled every 10 m (`src/core/track.ts`).
2. At each point, rays go 30 m to each side and measure the drop, the steepest slope and the
   distance to the edge, allowing for GPS error (`src/core/metrics.ts`). On a footbridge known to
   OpenStreetMap, they start from the deck.
3. The person's settings turn these facts into a score from 0 to 100, then into sections
   (`src/core/score.ts`). This step alone runs when a slider moves.

All thresholds are in `src/core/config.ts`. The drop heights start from a review of visual
height intolerance ([Huppert et al. 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7718183)):
effects on balance level off at a height of about 20 m, and anxiety at about 40 m, or 70 m in
people with acrophobia. The study does not give thresholds for hiking: using these heights for
our three sensitivity presets, 70 m for the least sensitive and 20 m for the most, is our own
assumption. Slope angles, weights and levels are our own calibration too.

## Known limits

- Path width, vegetation, snow, small ledges and unmapped handrails are not seen.
- Steep wooded slopes can be flagged although trees hide the void.
- A drop straight ahead, such as at a viewpoint, can be missed.
- Outside France the terrain is too coarse for narrow ledges.

## Code

`src/core` pure logic, `src/services` map services, `src/workers` analysis worker,
`src/three` 3D scenes, `src/components` panels, `src/exports` GPX, report and image,
`src/i18n` French and English, `tools` documentation scripts.

The example trail comes from OpenStreetMap contributors (ODbL) with IGN heights.
