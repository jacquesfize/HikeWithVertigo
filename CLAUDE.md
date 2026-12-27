# HikeWithVertigo

Static web app (Vue 3, TypeScript, Tailwind 4, Three.js, Pinia, vue-i18n) that reads a GPX
file and shows which sections may be hard for people with a fear of heights.
`README.md` covers usage, data sources, the detection method and known limits: read it first.

## Commands

Everything runs in Docker. Do not run npm on the host: its `node_modules` is not the one in use.

| Task | Command |
|---|---|
| Dev server, http://localhost:5173 | `docker compose up` |
| Types and tests (dev container running) | `docker compose exec -T app npm run check` |
| Types and tests (not running) | `docker compose run --rm app npm run check` |
| One test file | `docker compose exec -T app npx vitest run src/three/detail.test.ts` |
| Production, http://localhost:8080 | `docker compose -f compose.prod.yaml up -d --build` |

The production build runs types and tests too. There is no linter or CI.

## Decisions to respect

- **No backend, no database, no API key.** Only free public services, called from the browser.
- **GPX upload only for now.** Reading a trail from a web page is wanted later, but needs a relay server.
- **France first**, with coarser world terrain elsewhere and a visible warning.
- **French (default) and English**: add every text to both `src/i18n/fr.ts` and `en.ts`.
- **Never say a hike is safe.** Say "no difficult section detected" and keep the limits visible.
- The eye-level walk starts only on request, since it may be unpleasant for this audience.

### Design

- Opaque panels: no transparency, blur or glass effect. 5px radius everywhere (`--radius`).
- Primary colour `#6ab04c`. Text on a green background is always white, although the contrast
  (2.65:1) is below WCAG AA: this is a deliberate choice. Green text on white uses `primary-dark`.
- Avoid the generic AI-generated look: no cream and terracotta, all-caps labels, decorative
  gradients or scattered animations.
- Danger levels must differ by line width and label too, never by colour alone.
- Tokens and shared classes (`.panel`, `.chip`, `.btn-*`) are in `src/styles/main.css`.

## Architecture

```
GPX -> core/gpx, core/track (sample every 10 m)
    -> workers/pipeline: terrain (services/elevation) + OSM tags (services/overpass)
    -> core/metrics: raw facts per point, computed once
    -> core/score: settings -> scores, levels, sections (reruns on every slider change)
    -> stores/trek -> components, three/overview, three/section, exports
```

- `src/core` is pure logic: no Vue, network or Three.js. Shared contracts are in `types.ts`,
  and **every detection threshold is in `config.ts`**, marked "own calibration" when unpublished.
- One selected section (`stores/trek`) drives the map, preview, profile and list.
- **Coordinates:** one local frame, in metres: Web Mercator minus the trek origin, times
  cos(origin latitude). x = east, y = north. In Three.js: X = x, Y = height, Z = -y.
- Height grids: row 0 is the north edge, values are at cell centres, `NaN` means unknown.
- 3D renders on demand: call `stage.invalidate()` after a change. Async loading goes through
  `createJobs` (a new job aborts the previous one in its slot); check `signal.aborted` after each await.
- The left map (`three/overview.ts`) loads a sharper square around the viewed point once the camera
  rests, blended into the coarse terrain: `createDetail` in `three/detail.ts` owns its loading and
  removal. The right preview is `three/section.ts`.
- Never import `services/elevation` in the page: its computing would freeze it. 3D views use
  `services/terrain`, which runs it in `workers/terrain.worker`; the analysis has its own worker.
- A scene keeps one `createTrailStyle()` for its lifetime; creating materials recompiles shaders.

## Privacy rules

The GPX file and exact route never leave the browser. Requests must not reveal where a trail
starts or goes, so do not crop them to the trail:

- terrain: only whole blocks of a fixed world lattice (`loadLattice`);
- Overpass: only squares of about 2 km;
- maps: standard tiles.

## Map service pitfalls

- **LiDAR HD** (IGN) has real detail down to 0.5 m; `-9999` means no data. RGE ALTI only fills gaps:
  its heights come in steps, and coarse requests are wrong by up to 300 m near cliffs, so it is
  requested finer and averaged.
- **IGN can take 20 s per block when busy.** Keep the long timeout, and ask for few cells: too many
  blocks once kept a 10 km hike from finishing within 45 s.
- **Plan IGN is capped at zoom 17**: above that it has no hillshading and bare slopes turn white.
- **OpenStreetMap tiles** are run by volunteers: keep 2 parallel requests and 40 tiles per image.
  They need the site origin as referrer.
- **Overpass** is unreliable: the analysis must still work without it. It rejects vague client
  names with a 406; use an honest, neutral one and never imitate a browser.
- **A new service** must be added to the `Content-Security-Policy` in `docker/nginx.conf`. The policy
  applies only to the production image, so check there.
- `ANALYSIS.terrainCell` is 1.4 m on purpose: at 2 m, flagged length on the example fell from 601 to 491 m.

## Checking a change

1. Run types and tests.
2. For visual, map or network changes, rebuild production and look at it in a browser (Playwright),
   on desktop and at 375 px wide, with no console errors.
3. The example trail (Dent de Crolles, 3.1 km) should show **601 m exposed, 19 %** with default
   settings. A different result means detection changed: explain why.
4. For loading changes, also try a hike of about 10 km (the analysis took 8 to 21 s, depending on how busy IGN is).

Not tested yet: Safari, Firefox, real phones, very long hikes.

## Conventions

- Code, comments and docs in English, in plain words. Comments explain why, not what.
- Tests sit next to the code (`*.test.ts`); `core/testing.ts` and `dev/fixture.ts` hold helpers.
- TypeScript stays on 5.9 for `vue-tsc` compatibility.
- Commit or push only when asked. Work happens on `main`; there is no remote yet.
