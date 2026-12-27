/**
 * Keeps docs/calcul in step with the code. Without option, fails if a table or a value
 * quoted in the text no longer matches. With --write, rewrites the tables; the text itself
 * is corrected by hand. Needs only Node: it runs the TypeScript of src/core directly.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

const root = new URL('../../', import.meta.url)
// The app leaves out ".ts" in its imports, which Node does not accept
registerHooks({
  resolve: (name, context, next) =>
    next(/^\.\.?\//.test(name) && context.parentURL?.includes('/src/core/') && !name.endsWith('.ts') ? `${name}.ts` : name, context),
})
const { ANALYSIS, LEVEL_MIN, PRESETS, SCORING, SECTIONS } = await import(new URL('src/core/config.ts', root))
const { explainPoint, levelOf, scoreTrek } = await import(new URL('src/core/score.ts', root))

const FACTORS = {
  drop: 'Hauteur du vide', slope: 'Pente raide à côté', ridge: 'Vide des deux côtés',
  descent: 'Descente raide', equipment: 'Câbles, échelles, ponts',
}
const PRESET_NAMES = { uneasy: 'Gêne légère', sensitive: 'Vertige marqué', very: 'Vertige fort' }
const LEVELS = ['Rien de détecté', 'Sensible', 'Difficile', 'Très difficile', 'Extrême']
const EQUIPMENT = {
  'via-ferrata': 'Via ferrata', ladder: 'Échelle', cable: 'Câble',
  assisted: 'Aménagements pour les mains', bridge: 'Pont ou passerelle',
}
const NB = '\u00a0'
const number = (v, digits = 2) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits }).format(v)
const percent = (v) => `${number(100 * v, 1)}${NB}%`
const metres = (v) => `${number(v)}${NB}m`
const degrees = (v) => `${number(v)}°`
const table = (head, rows, align = []) =>
  [head, head.map((_, i) => (align[i] === 'r' ? '---:' : '---')), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')
const presetKeys = Object.keys(PRESET_NAMES)

// ---- Factors at one point, obtained from the scoring itself

const settings = (preset, weights = PRESETS[preset].weights) => ({ preset, weights: { ...weights } })
const point = {
  dropLeft: 9, dropRight: 25, slopeLeft: 33, slopeRight: 52, edgeLeft: 30, edgeRight: 12,
  gradient: -12, equipment: ['cable'], sac: null,
}
const FLAT = { dropLeft: 0, dropRight: 0, slopeLeft: 0, slopeRight: 0, edgeLeft: 30, edgeRight: 30, gradient: 0, equipment: [], sac: null }
const trek = (metrics) => ({ metrics, samples: metrics.map((_, i) => ({ dist: i * ANALYSIS.step, segment: 0 })) })
const scoreOf = (m, s) => scoreTrek(trek([m, m, m]), s).scores[1]
/** Effect of one factor alone, 0-1: its own weight at 1, the others at 0. */
function effect(m, factor, preset = 'sensitive') {
  const weights = Object.fromEntries(Object.keys(FACTORS).map((k) => [k, k === factor ? 1 : 0]))
  return scoreOf(m, settings(preset, weights)) / 100
}
/** Share left by the distance to the edge, and by a gentle slope, on a drop that counts in full. */
const nearness = (edge) => effect({ ...FLAT, dropRight: 500, slopeRight: 90, edgeRight: edge }, 'drop')
const steepness = (slope) => effect({ ...FLAT, dropRight: 500, slopeRight: slope, edgeRight: 0 }, 'drop')

// ---- Tables

const levels = table(
  ['Note', 'Niveau'],
  LEVELS.map((name, i) => {
    if (i === 0) return [`moins de ${LEVEL_MIN[0]}`, name]
    return [i < LEVEL_MIN.length ? `de ${LEVEL_MIN[i - 1]} à moins de ${LEVEL_MIN[i]}` : `${LEVEL_MIN[i - 1]} et plus`, name]
  }),
)

function exampleSteps() {
  const { factors, score } = explainPoint(point, settings('sensitive'))
  const exact = scoreOf(point, settings('sensitive'))
  if (Math.floor(exact + 1e-4) !== score) throw new Error(`explainPoint gives ${score}, scoreTrek ${exact}`)
  const near = nearness(point.edgeRight)
  const steep = steepness(point.slopeRight)
  const p = PRESETS.sensitive
  const share = (v, r) => Math.min(1, Math.max(0, (v - r.from) / (r.to - r.from)))
  const bothNear = nearness(point.edgeLeft) * steepness(point.slopeLeft)
  const lines = {
    drop: `rampe ${percent(share(point.dropRight, p.drop))} × proximité ${percent(near)} × raideur ${percent(steep)}`,
    slope: `rampe ${percent(share(point.slopeRight, p.slope))} × proximité ${percent(near)}`,
    ridge: `rampe ${percent(share(point.dropLeft, p.ridge))} × côté gauche ${percent(bothNear)}`,
    descent: `${degrees(-point.gradient)}, sous le seuil bas de ${degrees(p.descent.from)}`,
    equipment: 'câble',
  }
  const rows = factors.map((f) => [
    FACTORS[f.factor], lines[f.factor], percent(f.effect), percent(f.weight), number(f.effect * f.weight, 3), f.points ? `+${f.points}` : '0',
  ])
  const product = factors.map((f) => `(1 − ${number(f.effect * f.weight, 3)})`).join(' × ')
  return [
    table(['Critère', 'Détail', 'Intensité', 'Réglage', 'Part', 'Points'], rows, ['', '', 'r', 'r', 'r', 'r']),
    '',
    '```text',
    `note = 100 × (1 − ${product})`,
    `     = ${number(exact, 1)}`,
    '```',
    '',
    `La note est ${score} une fois arrondie à l’unité inférieure : le niveau est **${LEVELS[levelOf(exact)]}**.`,
  ].join('\n')
}

function variants() {
  const row = (name, m, s) => {
    const score = scoreOf(m, s)
    return [name, Math.floor(score + 1e-4), LEVELS[levelOf(score)]]
  }
  const noDrop = { ...PRESETS.sensitive.weights, drop: 0 }
  return table(['Réglages', 'Note', 'Niveau'], [
    ...presetKeys.map((k) => row(PRESET_NAMES[k], point, settings(k))),
    row('Vertige marqué, sans le câble', { ...point, equipment: [] }, settings('sensitive')),
    row('Vertige marqué, curseur «\u00a0Hauteur du vide\u00a0» à zéro', point, settings('sensitive', noDrop)),
  ], ['', 'r'])
}

function dip() {
  // Descents alone give round scores
  const weights = { drop: 0, slope: 0, ridge: 0, descent: 1, equipment: 0 }
  const down = (d) => ({ ...FLAT, gradient: -d })
  const list = [32, 24, 32].map(down)
  const raw = list.map((m) => Math.round(scoreOf(m, settings('sensitive', weights))))
  const final = scoreTrek(trek(list), settings('sensitive', weights)).scores[1]
  return `Trois points se suivent avec les notes ${raw.join(', ')}. La moyenne du point du milieu est (${raw[0]} + 2 × ${raw[1]} + ${raw[2]}) / 4 = ${number(final, 1)}. Elle dépasse sa note de ${raw[1]} : le point prend ${number(final, 1)} et passe de «${NB}${LEVELS[levelOf(raw[1])]}${NB}» à «${NB}${LEVELS[levelOf(final)]}${NB}».`
}

const blocks = {
  niveaux: levels,
  equipement: table(['Élément', 'Intensité'], [
    ...Object.entries(SCORING.equipment).sort((a, b) => b[1] - a[1]).map(([k, v]) => [EQUIPMENT[k], percent(v)]),
    ...Object.entries(SCORING.sac).map(([k, v]) => [`Sentier classé T${k}`, percent(v)]),
  ], ['', 'r']),
  seuils: table(
    ['Critère', ...presetKeys.map((k) => PRESET_NAMES[k])],
    ['drop', 'slope', 'ridge', 'descent'].map((f) => [
      FACTORS[f],
      ...presetKeys.map((k) => {
        const { from, to } = PRESETS[k][f]
        const unit = f === 'drop' || f === 'ridge' ? metres : degrees
        return `de ${unit(from)} à ${unit(to)}`
      }),
    ]),
  ),
  proximite: table(['Distance au bord', 'Proximité'], [ANALYSIS.gpsError, 12, 16, 20, 25, ANALYSIS.reach]
    .map((d) => [d === ANALYSIS.gpsError ? `${metres(d)} ou moins` : metres(d), percent(nearness(d))]), ['', 'r']),
  raideur: table(['Pente à côté', 'Raideur'], [SCORING.steep.from, 40, 45, 50, 55, SCORING.steep.to]
    .map((d) => [d === SCORING.steep.from ? `${degrees(d)} ou moins` : d === SCORING.steep.to ? `${degrees(d)} ou plus` : degrees(d), percent(steepness(d))]), ['', 'r']),
  poids: table(
    ['Critère', ...presetKeys.map((k) => PRESET_NAMES[k])],
    Object.keys(FACTORS).map((f) => [FACTORS[f], ...presetKeys.map((k) => percent(PRESETS[k].weights[f]))]),
    ['', 'r', 'r', 'r'],
  ),
  'exemple-mesures': table(['Mesure', 'À gauche', 'À droite'], [
    ['Hauteur du vide', metres(point.dropLeft), metres(point.dropRight)],
    ['Pente', degrees(point.slopeLeft), degrees(point.slopeRight)],
    ['Distance au bord', `${metres(point.edgeLeft)} (aucun bord trouvé)`, metres(point.edgeRight)],
  ]) + `\n\nLe sentier descend de ${degrees(-point.gradient)} et un câble est indiqué dans OpenStreetMap.`,
  'exemple-calcul': exampleSteps(),
  'exemple-variantes': variants(),
  'exemple-creux': dip(),
}

// ---- Values quoted in the text, which must be found word for word

/** Constant that its file keeps to itself. */
function constant(file, name) {
  const found = readFileSync(new URL(file, root), 'utf8').match(new RegExp(`const ${name} = (\\[[^\\n]*?\\]|[\\d._]+)`))
  if (!found) throw new Error(`${name} not found in ${file}: update ${import.meta.filename}`)
  return JSON.parse(found[1])
}
const A = ANALYSIS
const wall = constant('src/core/metrics.ts', 'WALL')
const [, side, , , wide] = constant('src/core/metrics.ts', 'FAN').map(Math.abs)
const far = 1 - SCORING.farEdge
const texts = {
  'index.md': [
    `tous les ${A.step} m`, `jusqu’à ${A.reach} m`, `moins de ${A.gpsError} m`,
    `${PRESETS.very.drop.to}, ${PRESETS.sensitive.drop.to} et ${PRESETS.uneasy.drop.to} m`,
  ],
  'details.md': [
    `à moins de ${constant('src/core/track.ts', 'JITTER')} m du précédent`, `un point tous les ${A.step} m`,
    `virages de plus de ${constant('src/core/track.ts', 'CORNER')}°`, `maille d’environ ${number(A.terrainCell)} m`,
    `dans un rayon de ${A.gpsError} m`, `plus de ${number(100 * constant('src/core/metrics.ts', 'WALKABLE'))} %`,
    `deux à ${side}° et deux à ${wide}°`, `lu tous les ${A.cell} m, jusqu’à ${A.reach} m`, `mesurée sur ${A.slopeWindow} m`,
    `d’au moins ${A.edgeSlope}°. Sans bord trouvé, elle vaut ${A.reach} m`, `monte de plus de ${wall} m`,
    `à ${A.osmMatch} m au plus, avec un angle de ${constant('src/services/overpass.ts', 'MAX_ANGLE')}° au plus`,
    `T1 à T${Math.min(...Object.keys(SCORING.sac)) - 1} n’ajoute rien`,
    `si le bord est à ${A.gpsError} m ou moins`,
    `1 − ${number(far)} × (distance − ${A.gpsError}) / ${A.reach - A.gpsError}`, `entre ${A.gpsError} m et ${A.reach} m`,
    `à partir de ${SCORING.steep.to}° de pente`, `pour ${number(100 * SCORING.gentleDrop)} % seulement jusqu’à ${SCORING.steep.from}°`,
    `${number(SCORING.gentleDrop)} + ${number(1 - SCORING.gentleDrop)} × (pente − ${SCORING.steep.from}) / ${SCORING.steep.to - SCORING.steep.from}`,
    `note atteint ${LEVEL_MIN[0]} sont retenus`, `à moins de ${SECTIONS.joinGap} m l’un de l’autre`,
    `moins de ${SECTIONS.minLength} m est écarté, sauf si sa note atteint ${SECTIONS.keepAnywayScore}`,
    `part atteint ${number(SCORING.reasonMin)} et au moins ${{ 0.25: 'un quart', 0.5: 'la moitié' }[SCORING.reasonShare] ?? SCORING.reasonShare}`,
  ],
}

// ---- Compare or write

const write = process.argv.includes('--write')
const problems = []
const used = new Set()
for (const name of ['index.md', 'details.md', 'exemple.md']) {
  const file = new URL(`docs/calcul/${name}`, root)
  const before = readFileSync(file, 'utf8')
  const after = before.replace(/(<!-- auto:([\w-]+) -->\n)[\s\S]*?(<!-- \/auto -->)/g, (_, open, key, close) => {
    if (!(key in blocks)) throw new Error(`${name}: unknown table "${key}"`)
    used.add(key)
    return `${open}\n${blocks[key]}\n\n${close}`
  })
  if (after !== before) {
    if (write) writeFileSync(file, after)
    else problems.push(`${name}: a table differs from the code. Run the same command with --write.`)
  }
  const plain = after.replace(/[\u00a0\u202f]/g, ' ')
  for (const text of texts[name] ?? []) if (!plain.includes(text.replace(/[\u00a0\u202f]/g, ' '))) problems.push(`${name}: expected the words "${text}". Correct the text by hand.`)
}
for (const key of Object.keys(blocks)) if (!used.has(key)) problems.push(`the table "${key}" is not used in any page`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(write ? 'docs/calcul is up to date.' : 'docs/calcul matches the code.')
