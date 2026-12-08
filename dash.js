/* Tableau de bord d'analyse — Questionnaire 1 */
{
'use strict';
const T = window.TDM, DB = T.DB, ITEMS = DB.items, byId = T.byId, esc = T.esc;
const P = DB.meta.participants;                    // [{id:'P1', nom:'Rachel'}, …]
const CAT = DB.meta.categories, EXP = DB.meta.experiences;
const $ = s => document.querySelector(s);
const IMPORT_KEY = 'tdm_' + T.Q.toLowerCase() + '_dash_imports_v1', DEC_KEY = 'tdm_' + T.Q.toLowerCase() + '_decisions_v1';
// Centres d'intérêt déjà connus (pour repérer les « surprises »)
const CONNUS = {
  P1: ['ARCH', 'RELI', 'MONU', 'PLAG', 'MARC', 'FEST', 'ASTR', 'ARTI', 'PAYS', 'PALA', 'SPEC'],
  P2: ['AUTO', 'PAYS', 'MONT', 'EAU', 'ARTI', 'CASC', 'GLAC'],
  P3: ['MUSE', 'BIBL', 'VILLE', 'MONU', 'ARCH', 'AUTO', 'PARC', 'SPEC', 'PALA'],
  P4: ['GAST', 'CUIS', 'MARC', 'FAUN', 'MARI', 'PARC', 'PAYS'],
};
const TABS = [['prog', 'Progression'], ['fam', 'Famille'], ['pers', 'Par personne'], ['pays', 'Pays et régions'], ['carte', 'Carte'], ['exp', 'Expériences'], ['simul', 'Activités simultanées'], ['conf', 'Différences'], ['libres', 'Réponses libres'], ['photos', 'Photos'], ['export', 'Sauvegarde et exports']];

let STATES = {};       // pid -> état fusionné
let A = null;          // résultats d'analyse
let DEC = (() => { try { return JSON.parse(T.lsGet(DEC_KEY) || '{}'); } catch (e) { return {}; } })();
DEC.pays = DEC.pays || {}; DEC.reves = DEC.reves || {}; DEC.journal = DEC.journal || [];
const saveDec = () => T.lsSet(DEC_KEY, JSON.stringify(DEC));
const nom = pid => (P.find(p => p.id === pid) || {}).nom || pid;
const fmt = (x, d = 2) => (x == null || isNaN(x)) ? '—' : x.toFixed(d).replace('.', ',');
const vcell = v => v == null ? '<span class="v vx">·</span>' : '<span class="v v' + v + '">' + v + '</span>';

/* ---------- données ---------- */
function addState(s) {
  const cur = STATES[s.participant];
  STATES[s.participant] = cur ? T.mergeStates(cur, s) : s;
}
function persistImports() { T.lsSet(IMPORT_KEY, JSON.stringify(Object.values(STATES))); }
function loadImports() { try { (JSON.parse(T.lsGet(IMPORT_KEY) || '[]') || []).forEach(s => { if (!T.validateImport(s)) addState(s); }); } catch (e) {} }

/* ---------- analyse ---------- */
function analyse() {
  const pids = P.map(p => p.id).filter(id => STATES[id] && Object.keys(STATES[id].reponses).length);
  const stats = {};
  for (const pid of pids) {
    const vals = Object.values(STATES[pid].reponses).map(r => r.v);
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length) || 1;
    stats[pid] = { n: vals.length, moyenne: m, ecart: sd, coeurs: vals.filter(v => v === 3).length, dist: [0, 1, 2, 3].map(k => vals.filter(v => v === k).length) };
  }
  const R = (pid, id) => { const r = STATES[pid] && STATES[pid].reponses[id]; return r ? r.v : null; };
  const Z = (pid, id) => { const v = R(pid, id); return v == null ? null : (v - stats[pid].moyenne) / stats[pid].ecart; };
  const items = ITEMS.map(it => {
    const v = {}; const z = {};
    pids.forEach(pid => { v[pid] = R(pid, it.id); z[pid] = Z(pid, it.id); });
    const vs = pids.map(p => v[p]).filter(x => x != null), zs = pids.map(p => z[p]).filter(x => x != null);
    return { it, v, z, n: vs.length, moy: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null,
      zmoy: zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : null,
      c3: vs.filter(x => x === 3).length, c2: vs.filter(x => x >= 2).length, c01: vs.filter(x => x <= 1).length,
      min: vs.length ? Math.min(...vs) : null, max: vs.length ? Math.max(...vs) : null };
  });
  // catégories (principale poids 1, secondaires poids 0,5) en scores normalisés
  const cats = {};
  for (const c of Object.keys(CAT)) {
    cats[c] = { c, label: CAT[c], par: {} };
    for (const pid of pids) {
      let s = 0, w = 0, n3 = 0;
      for (const x of items) {
        const wt = x.it.categorie === c ? 1 : x.it.categories_secondaires.includes(c) ? .5 : 0;
        if (!wt || x.z[pid] == null) continue;
        s += wt * x.z[pid]; w += wt; if (x.v[pid] === 3) n3++;
      }
      cats[c].par[pid] = { z: w ? s / w : null, n: w, coeurs: n3 };
    }
    const zs = pids.map(p => cats[c].par[p].z).filter(x => x != null);
    cats[c].fam = zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : null;
  }
  // pays : moyenne normalisée avec « rétrécissement » vers 0 (k = 2) pour ne pas favoriser les pays très représentés
  // ni surévaluer un pays ne comptant qu'une seule photo.
  const K = 2;
  const pays = {};
  for (const x of items) {
    const k = x.it.pays;
    pays[k] = pays[k] || { pays: k, continent: x.it.continent, items: [], par: {} };
    pays[k].items.push(x);
  }
  for (const c of Object.values(pays)) {
    for (const pid of pids) {
      const zs = c.items.map(x => x.z[pid]).filter(v => v != null);
      c.par[pid] = { score: zs.length ? zs.reduce((a, b) => a + b, 0) / (zs.length + K) : null, coeurs: c.items.filter(x => x.v[pid] === 3).length, aime: c.items.filter(x => x.v[pid] >= 2).length, n: zs.length };
    }
    const sc = pids.map(p => c.par[p].score).filter(v => v != null);
    c.score = sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null;
    c.couverture = pids.filter(p => c.par[p].aime > 0).length;                 // nb de personnes avec ≥1 photo « beaucoup » ou plus
    c.coeurs = c.items.reduce((a, x) => a + x.c3, 0);
    c.diversite = new Set(c.items.filter(x => x.c2 > 0).map(x => x.it.categorie)).size;
    c.reves = c.items.filter(x => x.c3 >= 1).length;
  }
  const continents = {};
  for (const c of Object.values(pays)) { const k = c.continent; continents[k] = continents[k] || []; continents[k].push(c); }
  A = { pids, stats, items, cats, pays, continents, R, Z };
  return A;
}

/* ---------- rendu ---------- */
function rowItem(x, extra) {
  return '<tr class="click" data-id="' + x.it.id + '"><td>' + esc(x.it.nom) + '<div class="muted">' + esc(x.it.pays) + ' · ' + esc(x.it.categorie_label) + '</div></td>' +
    A.pids.map(p => '<td class="n">' + vcell(x.v[p]) + '</td>').join('') + (extra ? extra(x) : '') + '</tr>';
}
function tableItems(list, extraHead, extra, limit) {
  if (!list.length) return '<p class="muted">Aucune photo dans cette catégorie pour l\'instant.</p>';
  const more = limit && list.length > limit;
  const L = more ? list.slice(0, limit) : list;
  return '<div class="scroll"><table><thead><tr><th>Proposition</th>' + A.pids.map(p => '<th class="n">' + esc(nom(p)) + '</th>').join('') + (extraHead || '') + '</tr></thead><tbody>' +
    L.map(x => rowItem(x, extra)).join('') + '</tbody></table></div>' + (more ? '<p class="muted">… et ' + (list.length - limit) + ' autres (voir l\'export CSV).</p>' : '');
}
function noData(el) { el.innerHTML = '<h2>Pas encore de réponses</h2><p class="lead">Importe les fichiers JSON envoyés par chacun (bouton en haut), ou charge les profils enregistrés sur cet appareil.</p>'; }

function renderProg() {
  const el = $('#t-prog');
  el.innerHTML = '<h2>Progression</h2><p class="lead">Une photo passée n\'est jamais comptée comme « pas du tout » ; elle est simplement ignorée dans les calculs.</p><div class="cards">' + P.map(p => {
    const s = STATES[p.id]; const st = A.stats[p.id];
    if (!s) return '<div class="card"><h3>' + esc(p.nom) + '</h3><p class="muted">Aucune réponse importée.</p></div>';
    const n = Object.keys(s.reponses).length, pct = 100 * n / ITEMS.length;
    return '<div class="card"><h3>' + esc(p.nom) + (s.termine ? ' ✓' : '') + '</h3><div class="big">' + n + '<span class="muted"> / ' + ITEMS.length + '</span></div><div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<p class="muted">' + Object.keys(s.passees).length + ' passée(s) · ' + Object.keys(s.libres).filter(k => (s.libres[k].texte || '').trim()).length + ' / 8 questions libres<br>Dernière activité : ' + esc(new Date(s.maj_le).toLocaleString('fr-BE')) + '</p>' +
      (st ? '<p class="muted">Répartition : ' + st.dist.map((d, i) => T.LABELS[i] + ' ' + d).join(' · ') + '<br>Moyenne personnelle ' + fmt(st.moyenne) + ' — les scores sont corrigés de cette tendance (score normalisé).</p>' : '') + '</div>';
  }).join('') + '</div>';
}

function renderFam() {
  const el = $('#t-fam'); if (!A.pids.length) return noData(el);
  const it = A.items.filter(x => x.n);
  const np = A.pids.length;
  const byLove = k => it.filter(x => x.c2 === k).sort((a, b) => b.zmoy - a.zmoy);
  const dreams = it.filter(x => x.c3 === 1 && x.c2 === 1).sort((a, b) => b.zmoy - a.zmoy);
  const low = it.filter(x => x.n === np && x.max <= 1).sort((a, b) => a.zmoy - b.zmoy);
  el.innerHTML = '<h2>Synthèse familiale</h2><p class="lead">« Apprécié » = noté Beaucoup ou À la folie. Le classement utilise des scores normalisés (chacun est comparé à sa propre façon de noter), pas une simple moyenne.</p>' +
    '<div class="sub"><h3>Appréciées par les ' + np + '</h3>' + tableItems(byLove(np), '<th class="n">Score</th>', x => '<td class="n">' + fmt(x.zmoy) + '</td>', 60) +
    (np > 3 ? '<h3>Appréciées par 3 personnes</h3>' + tableItems(byLove(3), '<th class="n">Score</th>', x => '<td class="n">' + fmt(x.zmoy) + '</td>', 60) : '') +
    (np > 2 ? '<h3>Appréciées par 2 personnes</h3>' + tableItems(byLove(2), '<th class="n">Score</th>', x => '<td class="n">' + fmt(x.zmoy) + '</td>', 60) : '') +
    '<h3>Rêves individuels à préserver</h3><p class="muted">Noté « À la folie » par une seule personne, alors que les autres sont moins intéressés. Une moyenne basse ne doit pas les faire disparaître. Clique sur ☆ pour marquer un rêve à préserver.</p>' +
    tableItems(dreams, '<th>Rêve de</th><th></th>', x => { const who = A.pids.find(p => x.v[p] === 3); return '<td>' + esc(nom(who)) + '</td><td><button class="btn small ghost" data-reve="' + x.it.id + '">' + (DEC.reves[x.it.id] ? '★ préservé' : '☆') + '</button></td>'; }) +
    '<h3>Peu d\'intérêt pour toute la famille</h3><p class="muted">Personne n\'a dépassé « Un peu ». Rien n\'est éliminé automatiquement.</p>' + tableItems(low, '', null, 40) + '</div>';
}

function renderPers() {
  const el = $('#t-pers'); if (!A.pids.length) return noData(el);
  const catRows = Object.values(A.cats).filter(c => A.pids.some(p => c.par[p].n)).sort((a, b) => (b.fam || -9) - (a.fam || -9));
  const heat = z => { if (z == null) return '<td class="muted">—</td>'; const a = Math.max(-1, Math.min(1, z)); const col = a >= 0 ? 'rgba(255,106,77,' + (0.12 + 0.7 * a) + ')' : 'rgba(93,107,104,' + (0.1 + 0.4 * -a) + ')'; return '<td style="background:' + col + '">' + fmt(z) + '</td>'; };
  let h = '<h2>Analyse individuelle</h2><p class="lead">Les catégories sont comparées avec des scores normalisés : au-dessus de 0, la personne aime plus que sa moyenne ; en dessous, moins.</p>' +
    '<div class="scroll"><table class="heat"><thead><tr><th>Catégorie</th>' + A.pids.map(p => '<th class="n">' + esc(nom(p)) + '</th>').join('') + '<th class="n">Famille</th></tr></thead><tbody>' +
    catRows.map(c => '<tr><td style="text-align:left">' + esc(c.label) + '</td>' + A.pids.map(p => heat(c.par[p].z)).join('') + heat(c.fam) + '</tr>').join('') + '</tbody></table></div>';
  for (const pid of A.pids) {
    const mine = A.items.filter(x => x.v[pid] != null);
    const coeurs = mine.filter(x => x.v[pid] === 3).sort((a, b) => b.zmoy - a.zmoy);
    const surprises = coeurs.filter(x => !CONNUS[pid].includes(x.it.categorie));
    const catsTop = catRows.filter(c => c.par[pid].z != null).sort((a, b) => b.par[pid].z - a.par[pid].z);
    const catSurp = catsTop.slice(0, 8).filter(c => !CONNUS[pid].includes(c.c) && c.par[pid].z > 0.2);
    const paysTop = Object.values(A.pays).filter(c => c.par[pid].n).sort((a, b) => b.par[pid].score - a.par[pid].score).slice(0, 12);
    const nope = mine.filter(x => x.v[pid] === 0).length;
    h += '<div class="sub"><h3>' + esc(nom(pid)) + '</h3><div class="cards">' +
      '<div class="card"><b>Catégories préférées</b><p>' + catsTop.slice(0, 6).map(c => '<span class="pill">' + esc(c.label) + '</span>').join('') + '</p><b>Moins attirée/attiré par</b><p>' + catsTop.slice(-4).reverse().map(c => '<span class="pill">' + esc(c.label) + '</span>').join('') + '</p></div>' +
      '<div class="card"><b>Pays et régions qui lui correspondent</b><p>' + paysTop.map(c => '<span class="pill">' + esc(c.pays) + ' ' + (c.par[pid].coeurs ? '❤️' + c.par[pid].coeurs : '') + '</span>').join('') + '</p></div>' +
      '<div class="card"><b>Surprises</b><p class="muted">Catégories appréciées en dehors de ses centres d\'intérêt connus :</p><p>' + (catSurp.map(c => '<span class="pill">' + esc(c.label) + '</span>').join('') || '<span class="muted">aucune nette</span>') + '</p><p class="muted">' + surprises.length + ' coup(s) de cœur hors centres d\'intérêt connus · ' + nope + ' photo(s) « pas du tout »</p></div></div>' +
      '<h3>Coups de cœur (' + coeurs.length + ')</h3>' + tableItems(coeurs, '', null, 50) + '</div>';
  }
  el.innerHTML = h;
}

function decBtns(k) {
  const cur = (DEC.pays[k] || {}).statut;
  return '<div class="dec">' + [['approfondir', 'À approfondir'], ['reserve', 'En réserve'], ['ecarte', 'Écarté']].map(([v, l]) => '<button data-dpays="' + esc(k) + '" data-v="' + v + '" class="' + (cur === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
}
function renderPays() {
  const el = $('#t-pays'); if (!A.pids.length) return noData(el);
  const L = Object.values(A.pays).filter(c => c.score != null).sort((a, b) => b.score - a.score);
  let h = '<h2>Pays et régions</h2><p class="lead">Score = moyenne des scores normalisés de chacun, avec une correction qui empêche un pays d\'être favorisé parce qu\'il a beaucoup de photos (ou d\'être survalorisé avec une seule photo). « Couverture » = nombre de personnes ayant au moins une photo appréciée dans ce pays. Les décisions restent les vôtres : marquez chaque pays.</p>' +
    '<div class="scroll"><table><thead><tr><th>Pays</th><th class="n">Score</th>' + A.pids.map(p => '<th class="n">' + esc(nom(p)) + '</th>').join('') + '<th class="n">Couverture</th><th class="n">❤️</th><th class="n hide-s">Diversité</th><th class="n hide-s">Photos</th><th>Décision</th></tr></thead><tbody>' +
    L.map(c => '<tr><td><b>' + esc(c.pays) + '</b><div class="muted">' + esc(c.continent) + '</div></td><td class="n">' + fmt(c.score) + '</td>' + A.pids.map(p => '<td class="n">' + fmt(c.par[p].score) + (c.par[p].coeurs ? '<div class="muted">❤️' + c.par[p].coeurs + '</div>' : '') + '</td>').join('') +
      '<td class="n">' + c.couverture + ' / ' + A.pids.length + '</td><td class="n">' + c.coeurs + '</td><td class="n hide-s">' + c.diversite + '</td><td class="n hide-s">' + c.items.length + '</td><td>' + decBtns(c.pays) + '</td></tr>').join('') + '</tbody></table></div>';
  h += '<div class="sub"><h3>Par grande région</h3><div class="cards">' + Object.entries(A.continents).map(([k, arr]) => {
    const s = arr.filter(c => c.score != null).sort((a, b) => b.score - a.score);
    const m = s.length ? s.reduce((a, c) => a + c.score, 0) / s.length : null;
    return '<div class="card"><b>' + esc(k) + '</b><div class="muted">score moyen ' + fmt(m) + '</div><p>' + s.slice(0, 6).map(c => '<span class="pill">' + esc(c.pays) + '</span>').join('') + '</p></div>';
  }).join('') + '</div></div>';
  el.innerHTML = h;
}

let map = null, layer = null;
function renderCarte() {
  if (!window.L) { $('#map').textContent = 'La carte n\'a pas pu être chargée (connexion ?).'; return; }
  if (!map) {
    map = L.map('map', { worldCopyJump: true }).setView([25, 20], 2);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, attribution: '© OpenStreetMap' }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }
  layer.clearLayers();
  const f = $('#mapFilter').value;
  let L2 = A.items.filter(x => x.n);
  if (f === 'fam') L2 = L2.filter(x => x.c2 >= 3);
  else if (f.startsWith('P')) L2 = L2.filter(x => x.v[f] === 3);
  for (const x of L2) {
    const m = x.moy;
    const col = m >= 2.5 ? '#c4321a' : m >= 2 ? '#ff6a4d' : m >= 1.5 ? '#ffab92' : m >= 1 ? '#e8cdb6' : '#9aa39f';
    const mk = L.circleMarker(x.it.coord, { radius: 5 + 3 * x.c3, color: '#14211f', weight: 1, fillColor: col, fillOpacity: .9 });
    mk.bindTooltip(x.it.nom);
    mk.on('click', () => openItem(x.it.id));
    mk.addTo(layer);
  }
  setTimeout(() => map.invalidateSize(), 50);
}

function renderExp() {
  const el = $('#t-exp'); if (!A.pids.length) return noData(el);
  const fam = {};
  for (const x of A.items) { const k = x.it.experience; if (!k) continue; (fam[k] = fam[k] || []).push(x); }
  const L = Object.entries(fam).map(([k, xs]) => {
    const best = {}; A.pids.forEach(p => { const vs = xs.map(x => x.v[p]).filter(v => v != null); best[p] = vs.length ? Math.max(...vs) : null; });
    const zs = xs.map(x => x.zmoy).filter(v => v != null);
    return { k, xs, best, score: zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : null, fans: A.pids.filter(p => best[p] >= 2).length };
  }).sort((a, b) => (b.fans - a.fans) || ((b.score || -9) - (a.score || -9)));
  el.innerHTML = '<h2>Expériences réalisables dans plusieurs destinations</h2><p class="lead">Aimer une photo de Voie lactée ne veut pas dire vouloir aller dans ce pays précis : le meilleur endroit sera choisi plus tard selon l\'itinéraire, la saison et le budget. Ici : la meilleure note donnée par chacun aux photos de cette expérience. Listes de destinations indicatives, à vérifier.</p>' +
    '<div class="scroll"><table><thead><tr><th>Expérience</th>' + A.pids.map(p => '<th class="n">' + esc(nom(p)) + '</th>').join('') + '<th class="n">Fans</th><th>Photos du questionnaire</th><th class="hide-s">Autres destinations possibles</th></tr></thead><tbody>' +
    L.map(e => '<tr><td><b>' + esc(EXP[e.k].label) + '</b></td>' + A.pids.map(p => '<td class="n">' + vcell(e.best[p]) + '</td>').join('') + '<td class="n">' + e.fans + '</td><td>' + e.xs.map(x => '<span class="pill click" data-id="' + x.it.id + '" style="cursor:pointer">' + esc(x.it.pays) + '</span>').join('') + '</td><td class="hide-s muted">' + esc(EXP[e.k].destinations.join(', ')) + '</td></tr>').join('') +
    '</tbody></table></div><div class="sub"><h3>Rêves liés à un lieu précis</h3><p class="muted">Propositions uniques (non substituables) avec au moins un « À la folie ».</p>' +
    tableItems(A.items.filter(x => x.it.unicite === 'unique' && x.c3 > 0).sort((a, b) => b.c3 - a.c3 || b.zmoy - a.zmoy), '<th class="n">❤️</th>', x => '<td class="n">' + x.c3 + '</td>', 80) + '</div>';
}

function renderSimul() {
  const el = $('#t-simul'); if (A.pids.length < 3) { el.innerHTML = '<h2>Activités simultanées</h2><p class="lead">Il faut au moins trois participants importés.</p>'; return; }
  const likes = (x, p) => x.v[p] != null && x.v[p] >= 2, cold = (x, p) => x.v[p] != null && x.v[p] <= 1;
  const out = [];
  // 1 contre 3 : X aime A (les autres non) ; les autres aiment B (X non) ; même pays.
  for (const X of A.pids) {
    const others = A.pids.filter(p => p !== X);
    const solo = A.items.filter(x => likes(x, X) && others.every(p => cold(x, p)));
    const group = A.items.filter(x => cold(x, X) && others.every(p => likes(x, p)));
    for (const a of solo) for (const b of group) if (a.it.pays === b.it.pays) out.push({ type: nom(X) + ' seul(e) / les autres ensemble', a, b, d: dist(a.it.coord, b.it.coord) });
  }
  // 2 contre 2
  if (A.pids.length === 4) {
    const pairs = [[0, 1], [0, 2], [0, 3]].map(([i, j]) => [[A.pids[i], A.pids[j]], A.pids.filter((_, k) => k !== i && k !== j)]);
    for (const [g1, g2] of pairs) {
      const x1 = A.items.filter(x => g1.every(p => likes(x, p)) && g2.every(p => cold(x, p)));
      const x2 = A.items.filter(x => g2.every(p => likes(x, p)) && g1.every(p => cold(x, p)));
      for (const a of x1) for (const b of x2) if (a.it.pays === b.it.pays) out.push({ type: g1.map(nom).join(' + ') + ' / ' + g2.map(nom).join(' + '), a, b, d: dist(a.it.coord, b.it.coord) });
    }
  }
  out.sort((u, v) => u.d - v.d);
  el.innerHTML = '<h2>Activités simultanées possibles</h2><p class="lead">Paires d\'activités dans un même pays : pendant que l\'un réalise son envie, les autres font une activité qui les intéresse et qui ne l\'intéresse pas. Triées par distance (à vol d\'oiseau, approximative). L\'âge de Matthew, la supervision, les horaires et la sécurité seront vérifiés lors de la planification.</p>' +
    (out.length ? '<div class="scroll"><table><thead><tr><th>Répartition</th><th>Activité A</th><th>Activité B</th><th class="n">Distance</th></tr></thead><tbody>' +
      out.slice(0, 150).map(o => '<tr><td>' + esc(o.type) + '</td><td class="click" data-id="' + o.a.it.id + '" style="cursor:pointer">' + esc(o.a.it.nom) + '<div class="muted">' + esc(o.a.it.pays) + '</div></td><td class="click" data-id="' + o.b.it.id + '" style="cursor:pointer">' + esc(o.b.it.nom) + '</td><td class="n">' + Math.round(o.d) + ' km</td></tr>').join('') + '</tbody></table></div>' : '<p class="muted">Aucune paire trouvée pour l\'instant.</p>');
}
function dist(a, b) { const R = 6371, r = Math.PI / 180; const dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }

function renderConf() {
  const el = $('#t-conf'); if (A.pids.length < 2) return noData(el);
  const c = A.items.filter(x => x.n >= 2 && x.max === 3 && x.min === 0).sort((a, b) => b.c3 - a.c3);
  const comp = [];
  for (let i = 0; i < A.pids.length; i++) for (let j = i + 1; j < A.pids.length; j++) {
    const p = A.pids[i], q = A.pids[j]; let s = 0, n = 0;
    for (const x of A.items) if (x.z[p] != null && x.z[q] != null) { s += x.z[p] * x.z[q]; n++; }
    comp.push({ p, q, r: n ? s / n : null, n });
  }
  el.innerHTML = '<h2>Différences et complémentarités</h2><p class="lead">Affinités entre participants (corrélation des scores normalisés : 1 = goûts identiques, 0 = indépendants, négatif = opposés).</p><div class="cards">' +
    comp.sort((a, b) => b.r - a.r).map(o => '<div class="card"><b>' + esc(nom(o.p)) + ' & ' + esc(nom(o.q)) + '</b><div class="big">' + fmt(o.r) + '</div><div class="muted">sur ' + o.n + ' photos communes</div></div>').join('') + '</div>' +
    '<div class="sub"><h3>Conflits de préférences</h3><p class="muted">Au moins un « À la folie » et au moins un « Pas du tout ». À discuter : ce sont souvent de bonnes candidates aux activités simultanées.</p>' + tableItems(c, '', null, 100) + '</div>';
}

function renderLibres() {
  const el = $('#t-libres');
  const qs = {};
  for (const p of P) { const s = STATES[p.id]; if (!s) continue; for (const [k, v] of Object.entries(s.libres || {})) { qs[k] = qs[k] || { q: v.question, r: [] }; if ((v.texte || '').trim()) qs[k].r.push([p.nom, v.texte]); } }
  const keys = Object.keys(qs).sort((a, b) => +a.slice(1) - +b.slice(1));
  el.innerHTML = '<h2>Réponses libres</h2>' + (keys.length ? keys.map(k => '<div class="card" style="margin-bottom:12px"><h3>' + esc(k.slice(1) + '. ' + qs[k].q) + '</h3>' + (qs[k].r.map(([n, t]) => '<p><b>' + esc(n) + ' :</b> ' + esc(t).replace(/\n/g, '<br>') + '</p>').join('') || '<p class="muted">Pas encore de réponse.</p>') + '</div>').join('') : '<p class="lead">Aucune réponse libre importée pour l\'instant.</p>');
}

/* ---------- Photos : contrôle et figeage ---------- */
let photoFilter = 'all', photoSerie = '1';
function renderPhotos() {
  const el = $('#t-photos');
  const all = ITEMS;
  const resolved = all.filter(it => T.photoFor(it)).length;
  const files = {}; all.forEach(it => { const p = T.photoFor(it); if (p) (files[p.fichier] = files[p.fichier] || []).push(it.id); });
  const dups = new Set(Object.values(files).filter(a => a.length > 1).flat());
  const frozen = Object.keys(window[T.Q + '_PHOTOS'] || {}).length;
  let list = all.filter(it => photoSerie === 'all' || String(it.serie) === photoSerie);
  if (photoFilter === 'none') list = list.filter(it => !T.photoFor(it));
  if (photoFilter === 'dup') list = list.filter(it => dups.has(it.id));
  el.innerHTML = '<h2>Contrôle des photos</h2><p class="lead">Les photos sont choisies automatiquement sur Wikipédia et Wikimedia Commons. Vérifie ici qu\'elles correspondent bien au lieu ou à l\'expérience, change celles qui ne conviennent pas, puis fige la sélection pour que les quatre participants voient exactement les mêmes images.</p>' +
    '<div class="note">' + resolved + ' / ' + all.length + ' photos trouvées · ' + dups.size + ' en double · ' + frozen + ' figées dans photos.js</div>' +
    '<div class="filters"><button class="btn" id="resolveAll">Chercher toutes les photos manquantes</button><span class="prog" id="resProg"></span>' +
    '<label>Série <select id="phSerie"><option value="all">toutes</option>' + Array.from({ length: DB.meta.nb_series }, (_, i) => '<option value="' + (i + 1) + '"' + (photoSerie === String(i + 1) ? ' selected' : '') + '>' + (i + 1) + '</option>').join('') + '</select></label>' +
    '<label>Filtre <select id="phFilter"><option value="all">toutes</option><option value="none"' + (photoFilter === 'none' ? ' selected' : '') + '>sans photo</option><option value="dup"' + (photoFilter === 'dup' ? ' selected' : '') + '>en double</option></select></label>' +
    '<button class="btn ghost" id="freeze">Exporter la sélection (photos.js)</button><button class="btn ghost" id="credits">Crédits photos (CSV)</button></div>' +
    '<div class="ph">' + list.map(it => {
      const p = T.photoFor(it);
      const thumb = p ? p.url.replace(/\/(\d+)px-/, '/500px-') : '';
      return '<div class="c' + (p ? '' : ' bad') + (dups.has(it.id) ? ' dup' : '') + '">' + (p ? '<img loading="lazy" src="' + esc(thumb) + '" alt="" data-id="' + it.id + '" onerror="this.style.opacity=.2">' : '<div style="aspect-ratio:4/3;display:grid;place-items:center;background:#eee">Aucune photo</div>') +
        '<div><b>' + it.num + '. ' + esc(it.nom) + '</b><br><span class="muted">' + esc(it.id) + ' · ' + esc(it.pays) + '</span><br>' + (p ? '<span class="muted">' + esc(p.fichier).slice(0, 70) + '<br>' + esc(p.auteur || '') + ' · ' + esc(p.licence || '') + (p.fige ? ' · figée' : p.choisi ? ' · choisie' : '') + '</span>' : '') +
        '<div class="dec" style="margin-top:6px"><button data-nextph="' + it.id + '">Autre photo</button><button data-setph="' + it.id + '">Choisir un fichier…</button></div></div></div>';
    }).join('') + '</div>';
  $('#phSerie').onchange = e => { photoSerie = e.target.value; renderPhotos(); };
  $('#phFilter').onchange = e => { photoFilter = e.target.value; renderPhotos(); };
  $('#resolveAll').onclick = async () => {
    const todo = ITEMS.filter(it => !T.hasPhotoState(it));
    for (let i = 0; i < todo.length; i += 25) {
      $('#resProg').textContent = 'Recherche… ' + i + ' / ' + todo.length;
      try { await T.resolveItems(todo.slice(i, i + 25)); } catch (e) { $('#resProg').textContent = 'Erreur réseau, réessaie.'; return; }
    }
    renderPhotos();
  };
  $('#freeze').onclick = () => {
    const man = {};
    for (const it of ITEMS) { const p = T.photoFor(it); if (p) man[it.id] = { fichier: p.fichier, url: p.url, page: p.page, auteur: p.auteur, licence: p.licence, licence_url: p.licence_url, origine: p.origine || '' }; }
    T.download(({QV:'photos-villes.js',QM:'photos-monuments.js'})[T.Q] || 'photos.js', '/* Manifeste des photos figées — ' + new Date().toLocaleString('fr-BE') + ' — ' + Object.keys(man).length + ' photos */\nwindow.' + T.Q + '_PHOTOS = ' + JSON.stringify(man, null, 1).replace(/</g, '\\u003c') + ';\n', 'text/javascript');
  };
  $('#credits').onclick = () => {
    const rows = ['id;proposition;fichier;auteur;licence;page'];
    for (const it of ITEMS) { const p = T.photoFor(it); if (p) rows.push([it.id, it.nom, p.fichier, p.auteur, p.licence, p.page].map(s => String(s || '').replace(/;/g, ',')).join(';')); }
    T.download('credits-photos-' + T.Q + '.csv', '﻿' + rows.join('\n'), 'text/csv');
  };
}
async function choosePhotoFile(id) {
  const it = byId.get(id);
  openBox('<div class="in"><h3>Choisir une photo pour « ' + esc(it.nom) + ' »</h3><p class="muted">Colle le nom du fichier Wikimedia Commons (ex. « Petra Jordan BW 21.JPG ») ou l\'adresse de sa page.</p><form id="pf"><input type="text" id="pfIn" style="width:100%"><p><button class="btn">Utiliser cette photo</button> <button type="button" class="btn ghost" id="pfReset">Revenir au choix automatique</button></p><p id="pfMsg" class="muted"></p></form></div>');
  $('#pfReset').onclick = () => { T.setOverride(id, null); closeBox(); renderPhotos(); };
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    let f = $('#pfIn').value.trim().replace(/^.*\/wiki\/(File|Fichier):/i, '').replace(/^(File|Fichier):/i, '');
    try { f = decodeURIComponent(f); } catch (er) {}
    f = f.replace(/_/g, ' ');
    try {
      const r = await (async () => { const u = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ action: 'query', titles: 'File:' + f, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1280', format: 'json', formatversion: '2', origin: '*' }); return (await fetch(u)).json(); })();
      const pg = r.query.pages[0];
      if (!pg.imageinfo) throw new Error('fichier introuvable');
      const ii = pg.imageinfo[0], m = ii.extmetadata || {};
      const tmp = document.createElement('div'); tmp.innerHTML = (m.Artist && m.Artist.value) || '';
      T.setOverride(id, { fichier: pg.title.replace(/^File:/, ''), url: ii.thumburl || ii.url, page: ii.descriptionurl, auteur: tmp.textContent.trim().slice(0, 120), licence: (m.LicenseShortName || {}).value || '', licence_url: (m.LicenseUrl || {}).value || '', origine: 'Choix manuel' });
      closeBox(); renderPhotos();
    } catch (er) { $('#pfMsg').textContent = 'Impossible : ' + er.message; }
  };
}

/* ---------- Exports ---------- */
// Paramètres du voyage : volontairement réduits ici car ce code est publié sur un site public.
// Les détails personnels (âges, budget, santé, études) restent dans la mémoire du projet Claude, pas sur le site.
const PARAMS = {
  participants: P.map(p => ({ id: p.id, nom: p.nom })),
  depart: 'à partir de l\'été 2027', duree: '6, 8, 10 ou 12 mois maximum',
  souhaits_fixes: ['Noël à New York (sapin du Rockefeller Center)'],
  exclusions: ['Belgique', 'France (métropole)', 'Espagne', 'Portugal continental (Açores acceptées)', 'Royaume-Uni', 'Irlande', 'Allemagne', 'Pays-Bas', 'Luxembourg', 'Danemark', 'Finlande', 'Pologne', 'Lituanie', 'Lettonie', 'Estonie', 'Australie', 'Nouvelle-Zélande', 'Océanie'],
};
function summary() {
  const top = (arr, n) => arr.slice(0, n).map(x => '- ' + x.it.id + ' ' + x.it.nom + ' (' + x.it.pays + ') : ' + A.pids.map(p => nom(p) + ' ' + (x.v[p] ?? '·')).join(', '));
  const L = [];
  L.push('# Résultats du questionnaire ' + T.Q + ' (' + DB.meta.titre + ') — ' + new Date().toLocaleDateString('fr-BE'));
  L.push('Participants : ' + A.pids.map(p => nom(p) + ' (' + A.stats[p].n + ' réponses, ' + A.stats[p].coeurs + ' coups de cœur)').join(' ; '));
  L.push('\n## Appréciées par tous (≥ Beaucoup)'); L.push(...top(A.items.filter(x => x.n && x.c2 === A.pids.length).sort((a, b) => b.zmoy - a.zmoy), 40));
  L.push('\n## Rêves individuels'); L.push(...top(A.items.filter(x => x.c3 === 1 && x.c2 === 1).sort((a, b) => b.zmoy - a.zmoy), 40));
  L.push('\n## Pays (score normalisé, couverture, coups de cœur)');
  Object.values(A.pays).filter(c => c.score != null).sort((a, b) => b.score - a.score).forEach(c => L.push('- ' + c.pays + ' : ' + fmt(c.score) + ' · ' + c.couverture + '/' + A.pids.length + ' · ❤️' + c.coeurs + (DEC.pays[c.pays] ? ' · décision : ' + DEC.pays[c.pays].statut : '')));
  L.push('\n## Catégories (score famille)');
  Object.values(A.cats).filter(c => c.fam != null).sort((a, b) => b.fam - a.fam).forEach(c => L.push('- ' + c.label + ' : ' + fmt(c.fam) + ' (' + A.pids.map(p => nom(p) + ' ' + fmt(c.par[p].z)).join(', ') + ')'));
  return L.join('\n');
}
function backup() {
  const photos = {}; ITEMS.forEach(it => { const p = T.photoFor(it); if (p) photos[it.id] = { fichier: p.fichier, url: p.url, page: p.page, auteur: p.auteur, licence: p.licence }; });
  return {
    format: 'tdm-projet/1', projet: DB.meta.projet, exporte_le: new Date().toISOString(),
    instructions_reprise: 'Projet « Notre tour du monde en famille ». Ce fichier contient tout le projet : base de données des propositions (identifiants permanents Q1-xxxx pour le questionnaire de découverte, V-xxxx pour les grandes villes), réponses individuelles (échelle 0-3, une photo passée n\'est PAS une réponse 0), analyses, décisions, rêves à préserver et paramètres du voyage. Étape suivante prévue : analyser le questionnaire de découverte et celui des grandes villes, puis construire le Questionnaire 2 (sélection des destinations) à partir des résultats réels. Ne jamais renuméroter les identifiants ; les nouvelles propositions reçoivent de nouveaux numéros. Ne pas proposer d\'itinéraire avant les questionnaires 2 à 5.',
    parametres_voyage: PARAMS,
    questionnaires: [{ id: T.Q, titre: DB.meta.titre, version_base: DB.meta.version_base, statut: A.pids.every(p => STATES[p] && STATES[p].termine) && A.pids.length === 4 ? 'terminé' : 'en cours' }],
    base: DB, photos, reponses: P.map(p => STATES[p.id]).filter(Boolean),
    analyses: A.pids.length ? { resume_texte: summary(), pays: Object.values(A.pays).map(c => ({ pays: c.pays, score: c.score, couverture: c.couverture, coeurs: c.coeurs, diversite: c.diversite, par_personne: c.par })), categories: Object.values(A.cats).map(c => ({ categorie: c.label, famille: c.fam, par_personne: c.par })) } : null,
    decisions: DEC.pays, reves_a_preserver: Object.keys(DEC.reves), journal_decisions: DEC.journal,
  };
}
function wideCsv() {
  const head = ['id', 'num', 'serie', 'nom', 'pays', 'continent', 'region', 'categorie', 'experience', 'unicite'].concat(P.map(p => p.nom), ['moyenne', 'score_normalise', 'nb_coeurs', 'nb_apprecie']);
  const rows = [head.join(';')];
  for (const x of A.items) rows.push([x.it.id, x.it.num, x.it.serie, x.it.nom, x.it.pays, x.it.continent, x.it.region || '', x.it.categorie_label, x.it.experience_label || '', x.it.unicite].concat(P.map(p => x.v[p.id] ?? ''), [x.moy == null ? '' : x.moy.toFixed(2), x.zmoy == null ? '' : x.zmoy.toFixed(2), x.c3, x.c2]).map(s => String(s).replace(/;/g, ',')).join(';'));
  return '﻿' + rows.join('\n');
}
function q2Seed() {
  const L = Object.values(A.pays).filter(c => c.score != null).sort((a, b) => b.score - a.score);
  return { format: 'tdm-q2-preparation/1', projet: DB.meta.projet, cree_le: new Date().toISOString(), source: T.Q,
    note: 'Base pour construire le Questionnaire 2 (sélection des destinations). Aucun pays n\'est éliminé sans validation de la famille.',
    pays: L.map(c => ({ pays: c.pays, continent: c.continent, score: c.score, couverture: c.couverture, coeurs: c.coeurs, decision: (DEC.pays[c.pays] || {}).statut || null,
      photos_appreciees: c.items.filter(x => x.c2 > 0).map(x => ({ id: x.it.id, nom: x.it.nom, votes: x.v })) })),
    reves_individuels: A.items.filter(x => x.c3 === 1 && x.c2 === 1).map(x => ({ id: x.it.id, nom: x.it.nom, pays: x.it.pays, de: nom(A.pids.find(p => x.v[p] === 3)), preserve: !!DEC.reves[x.it.id] })),
    experiences_substituables: Object.keys(EXP).map(k => ({ experience: EXP[k].label, photos: A.items.filter(x => x.it.experience === k && x.c2 > 0).map(x => ({ id: x.it.id, pays: x.it.pays, votes: x.v })) })).filter(e => e.photos.length) };
}
function renderExport() {
  const el = $('#t-export');
  el.innerHTML = '<h2>Sauvegarde et exports</h2><p class="lead">La sauvegarde générale contient tout le projet. Garde-la dans un endroit sûr (Google Drive, e-mail à toi-même) : elle permet de tout reprendre dans une nouvelle conversation avec Claude, sur un autre appareil ou un autre compte.</p>' +
    '<div class="cards"><div class="card"><h3>Sauvegarde générale du projet</h3><p class="muted">Base de données, réponses des quatre, analyses, décisions, rêves à préserver, paramètres du voyage et instructions de reprise.</p><button class="btn" id="exBackup">Télécharger (JSON)</button></div>' +
    '<div class="card"><h3>Tableau de toutes les réponses</h3><p class="muted">Une ligne par photo, une colonne par personne. S\'ouvre dans Excel, Numbers ou Google Sheets.</p><button class="btn" id="exCsv">Télécharger (CSV)</button></div>' +
    '<div class="card"><h3>Base de données seule</h3><p class="muted">Les ' + ITEMS.length + ' propositions avec toutes leurs informations, sans réponses.</p><button class="btn" id="exDb">JSON</button> <button class="btn ghost" id="exDbCsv">CSV</button></div>' +
    '<div class="card"><h3>Préparer le Questionnaire 2</h3><p class="muted">Fichier de travail à transmettre à Claude pour construire le questionnaire suivant à partir de vos vrais résultats.</p><button class="btn" id="exQ2">Télécharger (JSON)</button></div></div>' +
    '<div class="sub"><h3>Résumé à copier dans une conversation avec Claude</h3><textarea id="sumTxt" readonly></textarea><p><button class="btn ghost" id="cpSum">Copier</button></p></div>';
  $('#sumTxt').value = A.pids.length ? summary() : 'Pas encore de réponses.';
  $('#exBackup').onclick = () => T.download('tour-du-monde_sauvegarde-projet_' + T.stamp() + '.json', JSON.stringify(backup(), null, 1));
  $('#exCsv').onclick = () => T.download('tour-du-monde_' + T.Q + '_toutes-reponses_' + T.stamp() + '.csv', wideCsv(), 'text/csv');
  $('#exDb').onclick = () => T.download('tour-du-monde_base-' + T.Q + '_v' + DB.meta.version_base + '.json', JSON.stringify(DB, null, 1));
  $('#exDbCsv').onclick = async () => { const r = await fetch(({QV:'base-villes.csv',QM:'base-monuments.csv'})[T.Q] || 'base-q1.csv'); T.download('tour-du-monde_base-' + T.Q + '_v' + DB.meta.version_base + '.csv', await r.text(), 'text/csv'); };
  $('#exQ2').onclick = () => T.download('tour-du-monde_preparation-Q2_' + T.stamp() + '.json', JSON.stringify(q2Seed(), null, 1));
  $('#cpSum').onclick = () => { navigator.clipboard.writeText($('#sumTxt').value).then(() => { $('#cpSum').textContent = 'Copié ✓'; }, () => { $('#sumTxt').select(); }); };
}

/* ---------- fiche détaillée ---------- */
function openBox(html) { $('#mbox').innerHTML = html; $('#modal').hidden = false; }
function closeBox() { $('#modal').hidden = true; }
async function openItem(id) {
  const it = byId.get(id); const x = A.items.find(y => y.it.id === id);
  let p = T.photoFor(it);
  if (!p) { try { await T.resolveItems([it]); p = T.photoFor(it); } catch (e) {} }
  openBox((p ? '<img src="' + esc(p.url) + '" alt="">' : '') + '<div class="in"><h3>' + esc(it.num + '. ' + it.nom) + '</h3><p class="muted">' + esc(it.id) + ' · ' + esc([it.ville, it.region, it.pays, it.continent].filter(Boolean).join(', ')) + '</p>' +
    '<p>' + A.pids.map(q => esc(nom(q)) + ' ' + vcell(x.v[q])).join(' &nbsp; ') + '</p>' +
    '<p><span class="pill">' + esc(it.categorie_label) + '</span>' + it.categories_secondaires.map(c => '<span class="pill">' + esc(CAT[c]) + '</span>').join('') + (it.experience_label ? '<span class="pill">' + esc(it.experience_label) + '</span>' : '') + '</p>' +
    (it.legende ? '<p><i>' + esc(it.legende) + '</i></p>' : '') +
    '<p class="muted">Caractère : ' + esc(it.unicite) + (it.destinations_similaires.length ? ' — expérience aussi possible : ' + esc(it.destinations_similaires.join(', ')) : '') + '</p>' +
    (it.contraintes ? '<p class="muted">Contraintes (à vérifier) : ' + esc(it.contraintes) + '</p>' : '') +
    (p ? '<p class="muted">Photo : ' + esc(p.auteur) + ' · ' + esc(p.licence) + (p.page && /^https:\/\//.test(p.page) ? ' · <a href="' + esc(p.page) + '" target="_blank" rel="noopener">page du fichier</a>' : '') + '</p>' : '') +
    (it.source_doc ? '<p class="muted"><a href="' + esc(it.source_doc) + '" target="_blank" rel="noopener">Article de référence (Wikipédia)</a></p>' : '') +
    '<p><button class="btn ghost" id="mClose">Fermer</button></p></div>');
  $('#mClose').onclick = closeBox;
}

/* ---------- orchestration ---------- */
let current = 'prog';
function renderAll() {
  analyse();
  const n = A.pids.length;
  $('#srcInfo').textContent = n ? 'Réponses chargées : ' + A.pids.map(p => nom(p) + ' (' + A.stats[p].n + ')').join(', ') : 'Aucune réponse chargée';
  const fns = { prog: renderProg, fam: renderFam, pers: renderPers, pays: renderPays, carte: renderCarte, exp: renderExp, simul: renderSimul, conf: renderConf, libres: renderLibres, photos: renderPhotos, export: renderExport };
  try { fns[current](); } catch (e) { console.error(e); $('#t-' + current).insertAdjacentHTML('beforeend', '<p class="note">Erreur d\'affichage : ' + esc(e.message) + '</p>'); }
}
function setTab(k) {
  current = k;
  document.querySelectorAll('section.tab').forEach(s => s.classList.toggle('on', s.id === 't-' + k));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === k));
  if (location.hash !== '#' + k) history.replaceState(null, '', '#' + k);
  renderAll();
}
$('#tabs').innerHTML = TABS.map(([k, l]) => '<button data-tab="' + k + '">' + l + '</button>').join('');
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); };
$('#files').onchange = async e => {
  const msgs = [];
  for (const f of e.target.files) {
    try {
      const txt = await f.text();
      if (!txt.trim().startsWith('{')) { msgs.push(f.name + ' : ' + importCodes(txt).join(', ')); continue; }
      const o = JSON.parse(txt);
      if (o.format === 'tdm-projet/1') { (o.reponses || []).forEach(s => { if (!T.validateImport(s)) addState(s); }); if (o.decisions) DEC.pays = Object.assign({}, o.decisions, DEC.pays); (o.reves_a_preserver || []).forEach(id => DEC.reves[id] = true); saveDec(); msgs.push(f.name + ' : sauvegarde générale importée'); continue; }
      const err = T.validateImport(o); if (err) throw new Error(err);
      addState(o); msgs.push(f.name + ' : ' + nom(o.participant) + ' ✓');
    } catch (er) { msgs.push(f.name + ' : ' + er.message); }
  }
  persistImports(); e.target.value = '';
  renderAll(); $('#srcInfo').textContent = msgs.join(' · ');
};
function importCodes(text) {
  const re = /TDM1\.[A-Z0-9]+\.P[1-4]\.[0-3s-]+\.[A-Za-z0-9_-]*\.[01]/g;
  const codes = String(text || '').replace(/\s+/g, ' ').match(re) || [];
  const msgs = [];
  for (const c of codes) {
    try { const s = T.fromCode(c); addState(s); msgs.push(nom(s.participant) + ' : ' + Object.keys(s.reponses).length + ' réponses ✓'); }
    catch (e) { msgs.push('Code refusé : ' + e.message); }
  }
  return codes.length ? msgs : ['Aucun code reconnu (il commence par TDM1.)'];
}
$('#pasteCodes').onclick = () => {
  openBox('<div class="in"><h3>Coller des codes de réponses</h3><p class="muted">Dans WhatsApp, appuie longuement sur le message reçu → Copier, puis colle-le ici. Tu peux coller plusieurs messages à la suite.</p><textarea id="codesIn" rows="8"></textarea><p><button class="btn" id="codesGo">Importer</button> <button class="btn ghost" id="codesClose">Fermer</button></p><p id="codesMsg" class="muted"></p></div>');
  $('#codesClose').onclick = closeBox;
  $('#codesGo').onclick = () => { const m = importCodes($('#codesIn').value); persistImports(); renderAll(); $('#codesMsg').textContent = m.join(' · '); $('#srcInfo').textContent = m.join(' · '); };
};
$('#useLocal').onclick = () => { const l = T.allLocalStates(); l.forEach(addState); persistImports(); renderAll(); $('#srcInfo').textContent = l.length + ' profil(s) local(aux) chargé(s)'; };
if (T.Sync.enabled) {
  $('#useSync').hidden = false;
  $('#useSync').onclick = async () => { try { const l = await T.Sync.fetchAll(); l.forEach(s => { if (!T.validateImport(s)) addState(s); }); persistImports(); renderAll(); } catch (e) { $('#srcInfo').textContent = 'Sauvegarde en ligne injoignable : ' + e.message; } };
}
$('#clearData').onclick = () => { STATES = {}; T.lsSet(IMPORT_KEY, '[]'); renderAll(); };
$('#mapFilter').onchange = renderCarte;
document.addEventListener('click', e => {
  const t = e.target;
  const row = t.closest('[data-id]');
  if (t.dataset.reve) { const id = t.dataset.reve; if (DEC.reves[id]) delete DEC.reves[id]; else DEC.reves[id] = true; DEC.journal.push({ t: new Date().toISOString(), type: 'reve', id, valeur: !!DEC.reves[id] }); saveDec(); renderAll(); return; }
  if (t.dataset.dpays) { const k = t.dataset.dpays, v = t.dataset.v; if ((DEC.pays[k] || {}).statut === v) delete DEC.pays[k]; else DEC.pays[k] = { statut: v, t: new Date().toISOString() }; DEC.journal.push({ t: new Date().toISOString(), type: 'pays', pays: k, statut: DEC.pays[k] ? v : null }); saveDec(); renderAll(); return; }
  if (t.dataset.nextph) { const it = byId.get(t.dataset.nextph); if (!T.nextCandidate(it)) T.resolveItems([it], { force: true }).then(renderPhotos); else renderPhotos(); return; }
  if (t.dataset.setph) { choosePhotoFile(t.dataset.setph); return; }
  if (t.id === 'modal') { closeBox(); return; }
  if (row && !t.closest('button') && !t.closest('a') && (A && A.items)) openItem(row.dataset.id);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeBox(); });
loadImports();
{ const h = location.hash.slice(1); setTab(TABS.some(t => t[0] === h) ? h : 'prog'); }
}
