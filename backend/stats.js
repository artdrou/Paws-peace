// Page privée /stats : temps passé dehors par chat, par jour / semaine / mois.
// Accessible seulement avec ?key=<STATS_KEY> (variable d'env Railway, jamais dans le repo).
// Sans STATS_KEY, la page n'existe pas (404). Lien direct, pas accessible depuis l'app.

const crypto = require('crypto');

const TZ = 'Europe/Paris';
const NAMES = { nara: 'Nara', leon: 'Léon' };
const COLORS = { nara: '#3B82C4', leon: '#E07A2E' }; // palette vérifiée (daltonisme, contraste)

const PERIODS = [
  { unit: 'day', count: 14, title: 'Par jour', sub: '14 derniers jours' },
  { unit: 'week', count: 12, title: 'Par semaine', sub: '12 dernières semaines' },
  { unit: 'month', count: 12, title: 'Par mois', sub: '12 derniers mois' },
];

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

// Secondes passées dehors par chat et par période (heure de Paris).
// Une sortie = un événement « dehors » jusqu'à l'événement suivant du même chat
// (ou maintenant si le chat est encore dehors), découpée sur les périodes qu'elle chevauche.
async function outsideTime(pool, unit, count) {
  const { rows } = await pool.query(
    `WITH ev AS (
       SELECT cat, outside, at, LEAD(at) OVER (PARTITION BY cat ORDER BY at, id) AS next_at FROM events
     ),
     sess AS (SELECT cat, at AS s, COALESCE(next_at, now()) AS e FROM ev WHERE outside),
     p AS (
       SELECT gs AS local_start,
              gs AT TIME ZONE $3::text AS ps,
              (gs + ('1 ' || $1::text)::interval) AT TIME ZONE $3::text AS pe
       FROM generate_series(
         date_trunc($1::text, now() AT TIME ZONE $3::text) - (($2::int - 1) || ' ' || $1::text)::interval,
         date_trunc($1::text, now() AT TIME ZONE $3::text),
         ('1 ' || $1::text)::interval
       ) gs
     )
     SELECT to_char(p.local_start, 'YYYY-MM-DD') AS day, c.cat,
            -- FILTER : sans sortie, LEAST/GREATEST ignoreraient les NULL et compteraient toute la période
            COALESCE(SUM(EXTRACT(EPOCH FROM LEAST(sess.e, p.pe) - GREATEST(sess.s, p.ps))) FILTER (WHERE sess.s IS NOT NULL), 0)::float AS secs
     FROM p
     CROSS JOIN (VALUES ('nara'), ('leon')) AS c(cat)
     LEFT JOIN sess ON sess.cat = c.cat AND sess.s < p.pe AND sess.e > p.ps
     GROUP BY p.local_start, c.cat
     ORDER BY p.local_start DESC`,
    [unit, count, TZ]
  );
  const byPeriod = new Map();
  for (const r of rows) {
    if (!byPeriod.has(r.day)) byPeriod.set(r.day, { start: new Date(`${r.day}T00:00:00Z`), nara: 0, leon: 0 });
    byPeriod.get(r.day)[r.cat] = r.secs;
  }
  return [...byPeriod.values()];
}

// start = date de début (heure de Paris) stockée à minuit UTC : on lit donc les champs UTC
function label(unit, d, i) {
  if (unit === 'day') return i === 0 ? "Aujourd'hui" : `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  if (unit === 'week') return i === 0 ? 'Cette semaine' : `Sem. du ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return i === 0 ? 'Ce mois-ci' : `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function duration(secs) {
  const m = Math.round(secs / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function section(p, rows) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.nara, r.leon]));
  const bar = (cat, secs, lbl) => `
      <div class="bar" title="${esc(`${NAMES[cat]} · ${lbl} : ${duration(secs)}`)}">
        <span class="fill" style="width:${((secs / max) * 100).toFixed(1)}%;background:${COLORS[cat]}"></span>
        <span class="val">${duration(secs)}</span>
      </div>`;
  const body = rows
    .map((r, i) => {
      const lbl = label(p.unit, r.start, i);
      return `
    <div class="row">
      <div class="lbl">${esc(lbl)}</div>
      <div class="bars">${bar('nara', r.nara, lbl)}${bar('leon', r.leon, lbl)}</div>
    </div>`;
    })
    .join('');
  return `
  <section>
    <h2>${p.title} <small>${p.sub}</small></h2>
    ${body}
  </section>`;
}

function page(sections) {
  const now = new Date().toLocaleString('fr-FR', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' });
  return `<!doctype html>
<html lang="fr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Stats Paws Peace</title>
<style>
  :root { --bg:#FAF7F2; --card:#fff; --text:#3A3530; --muted:#7A7068; --track:#EFE6DA; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:15px/1.4 system-ui, -apple-system, sans-serif; }
  main { max-width:720px; margin:0 auto; padding:24px 16px 48px; }
  h1 { font-size:26px; margin:0 0 4px; }
  .meta { color:var(--muted); margin:0 0 16px; }
  .legend { display:flex; gap:16px; margin-bottom:16px; }
  .legend span::before { content:""; display:inline-block; width:12px; height:12px; border-radius:3px; margin-right:6px; vertical-align:-1px; background:var(--c); }
  section { background:var(--card); border-radius:20px; padding:16px 16px 8px; margin-bottom:16px; box-shadow:0 4px 12px rgba(0,0,0,.06); }
  h2 { font-size:19px; margin:0 0 12px; }
  h2 small { font-weight:400; color:var(--muted); font-size:14px; }
  .row { display:grid; grid-template-columns:112px 1fr; gap:8px; align-items:center; padding:5px 0; border-top:1px solid var(--track); }
  .lbl { font-size:14px; }
  .bars { display:flex; flex-direction:column; gap:2px; }
  .bar { position:relative; height:16px; display:flex; align-items:center; }
  .fill { display:block; height:100%; min-width:2px; border-radius:0 4px 4px 0; }
  .val { margin-left:6px; font-size:12px; color:var(--muted); white-space:nowrap; font-variant-numeric:tabular-nums; }
</style></head>
<body><main>
  <h1>Temps dehors</h1>
  <p class="meta">Mis à jour le ${esc(now)} · sorties en cours comptées jusqu'à maintenant</p>
  <div class="legend"><span style="--c:${COLORS.nara}">Nara</span><span style="--c:${COLORS.leon}">Léon</span></div>
  ${sections.join('')}
</main></body></html>`;
}

function keyMatches(given, expected) {
  const a = Buffer.from(String(given ?? ''));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function statsRoute(pool) {
  const STATS_KEY = process.env.STATS_KEY;
  return async (req, res, next) => {
    if (!STATS_KEY || !keyMatches(req.query.key, STATS_KEY)) return res.status(404).send('Not found');
    try {
      const data = await Promise.all(PERIODS.map((p) => outsideTime(pool, p.unit, p.count)));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.send(page(PERIODS.map((p, i) => section(p, data[i]))));
    } catch (e) {
      next(e);
    }
  };
}

module.exports = { statsRoute };
