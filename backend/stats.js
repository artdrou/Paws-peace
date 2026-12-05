// Page privée /stats : tableau de bord des sorties des chats.
// Accessible seulement avec ?key=<STATS_KEY> (variable d'env Railway, jamais dans le repo).
// Sans STATS_KEY, la page n'existe pas (404). Lien direct, pas accessible depuis l'app.
//
// Le serveur envoie la liste brute des sorties (début, fin) dans la page ;
// tous les calculs et graphiques sont faits dans le navigateur (stats-page.html).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TEMPLATE = fs.readFileSync(path.join(__dirname, 'stats-page.html'), 'utf8');

// Une sortie = un événement « dehors » jusqu'à l'événement suivant du même chat
// (fin null si le chat est encore dehors).
async function sessions(pool) {
  const { rows } = await pool.query(
    `WITH ev AS (
       SELECT cat, outside, at, LEAD(at) OVER (PARTITION BY cat ORDER BY at, id) AS next_at FROM events
     )
     SELECT cat, at, next_at FROM ev WHERE outside ORDER BY at`
  );
  return rows.map((r) => [r.cat, new Date(r.at).getTime(), r.next_at ? new Date(r.next_at).getTime() : null]);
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
      const data = { now: Date.now(), sessions: await sessions(pool) };
      // JSON dans une balise <script> : on échappe « < » pour qu'il ne puisse pas la fermer
      const json = JSON.stringify(data).replace(/</g, '\\u003c');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Robots-Tag', 'noindex');
      res.type('html').send(TEMPLATE.replace('__STATS_DATA__', () => json));
    } catch (e) {
      next(e);
    }
  };
}

module.exports = { statsRoute };
