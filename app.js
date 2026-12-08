/* Notre tour du monde — Questionnaire 1 (application participant) */
{
'use strict';
const T = window.TDM, DB = T.DB, ITEMS = DB.items, N = ITEMS.length;
const $ = s => document.querySelector(s);
const LIBRES = DB.meta.questionnaire === 'QM' ? [
  'Y a-t-il un monument ou un lieu célèbre que tu rêves de voir et qui n\'était pas dans les photos ?',
  'Qu\'est-ce qui te donne le plus envie quand tu vois un monument : son histoire, son architecture, l\'ambiance autour ?',
] : DB.meta.questionnaire === 'QV' ? [
  'Y a-t-il une ville que tu rêves de découvrir et qui n\'était pas dans les photos ?',
  'Qu\'est-ce qui te plaît le plus quand tu visites une grande ville ?',
  'Y a-t-il un type de ville ou d\'ambiance que tu préfères éviter ?',
] : [
  'Quels sont les trois rêves de voyage que tu aimerais absolument réaliser ?',
  'Y a-t-il une activité que tu aimerais apprendre pendant ce voyage ?',
  'Y a-t-il un pays, une ville ou un endroit que tu rêves de découvrir et que tu n\'as pas reconnu dans les photographies ?',
  'Y a-t-il une expérience que tu ne souhaites absolument pas vivre ?',
  'Y a-t-il un événement, un festival, un spectacle ou une activité particulière que tu aimerais découvrir ?',
  'Qu\'aimerais-tu rapporter de ce voyage, en dehors des objets et des souvenirs matériels ?',
  'Qu\'aimerais-tu que ce voyage t\'apporte personnellement ?',
  'As-tu d\'autres envies, idées ou rêves que tu souhaites ajouter ?',
];
const LAST_KEY = 'tdm_q1_dernier_profil';
let S = null;          // état du participant courant
let idx = 0;           // position (0..N-1) dans l'ordre d'affichage
let busy = false;
let saveOk = true;

/* ---------- navigation entre écrans ---------- */
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  if (id === 'home') renderHome();
  if (id === 'save') renderSave();
  if (id === 'libres') renderLibres();
}
function confirmBox(txt) {
  return new Promise(res => {
    $('#dlgTxt').textContent = txt; $('#dlg').hidden = false;
    const done = v => { $('#dlg').hidden = true; $('#dlgOk').onclick = $('#dlgNo').onclick = null; res(v); };
    $('#dlgOk').onclick = () => done(true); $('#dlgNo').onclick = () => done(false);
  });
}

/* ---------- accueil ---------- */
function renderHome() {
  const last = T.lsGet(LAST_KEY);
  $('#profiles').innerHTML = DB.meta.participants.map(p => {
    const st = T.loadState(p.id);
    const n = st ? Object.keys(st.reponses).length : 0;
    const pct = Math.round(100 * n / N);
    const sub = st ? (st.termine ? 'Terminé ✓' : n + ' / ' + N + ' photos') : 'Commencer';
    return '<button class="prof' + (p.id === last ? ' current' : '') + '" data-pid="' + p.id + '"><b>' + T.esc(p.nom) + '</b><small>' + sub + '</small><span class="mini"><i style="width:' + pct + '%"></i></span></button>';
  }).join('');
}
async function choose(pid) {
  const last = T.lsGet(LAST_KEY);
  const other = last && last !== pid && T.loadState(last);
  if (other && !(await confirmBox('Ce téléphone est utilisé par ' + other.nom + '. Continuer en tant que ' + DB.meta.participants.find(p => p.id === pid).nom + ' ? Les réponses de chacun restent séparées.'))) return;
  S = T.loadState(pid);
  if (!S) { S = T.emptyState(pid); persist(); }
  T.lsSet(LAST_KEY, pid);
  T.askPersist();
  idx = Math.max(0, Math.min(N - 1, S.position || 0));
  show('quiz');
  render();
}

/* ---------- sauvegarde ---------- */
function persist() {
  saveOk = T.saveState(S);
  if (!saveOk) flash('⚠️ Enregistrement impossible sur ce téléphone : exporte tes réponses (menu ☰ → Sauvegarde)', 6000);
  return saveOk;
}
let flashT = null;
function flash(txt, ms, cls) {
  const el = $('#status'); el.textContent = txt; el.className = 'status on' + (cls ? ' ' + cls : '');
  clearTimeout(flashT); flashT = setTimeout(() => { el.className = 'status'; }, ms || 1200);
}

/* ---------- affichage d'une photo ---------- */
const imgCache = new Map();
function preload(url) { if (!url || imgCache.has(url)) return; const im = new Image(); im.decoding = 'async'; im.src = url; imgCache.set(url, im); }
async function ensureSeries(i) {
  const it = ITEMS[i];
  if (T.hasPhotoState(it)) return;
  const ser = ITEMS.filter(x => x.serie === it.serie);
  // d'abord la photo courante et les suivantes, puis le reste de la série
  const near = ITEMS.slice(i, i + 4).filter(x => !T.hasPhotoState(x));
  try { await T.resolveItems(near); } catch (e) {}
  T.resolveItems(ser.filter(x => !T.hasPhotoState(x))).catch(() => {});
}
async function render() {
  const it = ITEMS[idx];
  S.position = idx; T.lsSet(T.PREFIX + S.participant, JSON.stringify(S));
  $('#qSerie').textContent = 'Série ' + it.serie;
  $('#qNum').textContent = String(it.num).padStart(3, '0');
  $('#qTot').textContent = N;
  const nAns = Object.keys(S.reponses).length;
  $('#qProg').style.width = (100 * nAns / N) + '%';
  const nSkip = Object.keys(S.passees).length;
  $('#counts').textContent = nAns + ' réponse' + (nAns > 1 ? 's' : '') + ' enregistrée' + (nAns > 1 ? 's' : '') + ' · ' + nSkip + ' passée' + (nSkip > 1 ? 's' : '') + ' · ' + (N - nAns) + ' restante' + (N - nAns > 1 ? 's' : '');
  const r = S.reponses[it.id];
  document.querySelectorAll('.vote').forEach(b => b.classList.toggle('sel', !!r && +b.dataset.v === r.v));
  const cap = $('#caption'); cap.hidden = !it.legende; cap.textContent = it.legende || '';
  if (r) flash('Ta réponse : ' + T.LABELS[r.v], 1500, 'answered');
  const img = $('#photo');
  img.classList.remove('on'); $('#unavail').hidden = true; $('#loading').hidden = false; $('#credit').textContent = '';
  const myIdx = idx;
  await ensureSeries(idx);
  if (myIdx !== idx) return;
  showPhoto(it);
  for (let k = 1; k <= 3; k++) { const nx = ITEMS[idx + k]; if (nx) { const p = T.photoFor(nx); if (p) preload(p.url); } }
}
function showPhoto(it) {
  const img = $('#photo');
  const p = T.photoFor(it);
  if (!p) { $('#loading').hidden = true; $('#unavail').hidden = false; return; }
  img.onload = () => { if (ITEMS[idx] !== it) return; $('#loading').hidden = true; img.classList.add('on'); $('#bg').style.backgroundImage = 'url("' + p.url.replace(/"/g, '%22') + '")'; };
  img.onerror = () => { if (ITEMS[idx] !== it) return; $('#loading').hidden = true; $('#unavail').hidden = false; };
  img.src = p.url;
  $('#credit').textContent = 'Photo : ' + (p.auteur || '?') + (p.licence ? ' · ' + p.licence : '') + ' · Wikimedia Commons';
}

/* ---------- actions ---------- */
function vote(v) {
  if (busy) return;
  const it = ITEMS[idx];
  const prev = S.reponses[it.id];
  const p = T.photoFor(it);
  const t = T.nowIso();
  S.reponses[it.id] = { v, t, photo: p ? p.fichier : null };
  delete S.passees[it.id];
  S.historique.push({ id: it.id, v, ancien: prev ? prev.v : null, t });
  const ok = persist();
  document.querySelectorAll('.vote').forEach(b => b.classList.toggle('sel', +b.dataset.v === v));
  if (ok) flash('✓ Enregistré', 700, 'answered');
  busy = true;
  setTimeout(() => { busy = false; go(+1, true); }, 260);
}
function skip() {
  const it = ITEMS[idx];
  if (!S.reponses[it.id]) { S.passees[it.id] = T.nowIso(); persist(); }
  go(+1, true);
}
function go(d, auto) {
  const n = idx + d;
  if (n >= N) { if (auto) { endReached(); } return; }
  if (n < 0) return;
  idx = n; render();
}
function endReached() {
  const missing = ITEMS.filter(x => !S.reponses[x.id]).length;
  if (missing) { flash('Dernière photo ! Il reste ' + missing + ' photo(s) non évaluée(s) : menu ☰', 3500); setTimeout(() => openGoto(), 900); }
  else show('libres');
}
function nextUnrated() {
  for (let k = 1; k <= N; k++) { const j = (idx + k) % N; if (!S.reponses[ITEMS[j].id]) { idx = j; closeGoto(); render(); return; } }
  closeGoto(); show('libres');
}
function altPhoto() {
  const it = ITEMS[idx];
  const p = T.nextCandidate(it);
  if (p) { $('#unavail').hidden = true; $('#loading').hidden = false; showPhoto(it); }
  else { T.resolveItems([it], { force: true }).then(() => showPhoto(it)).catch(() => {}); }
}

/* ---------- Aller à ---------- */
function openGoto() {
  const series = DB.meta.nb_series;
  let h = '';
  for (let s = 1; s <= series; s++) {
    const its = ITEMS.filter(x => x.serie === s);
    const a = its.filter(x => S.reponses[x.id]).length;
    h += '<div class="ser"><h4>Série ' + s + ' <span>' + a + ' / ' + its.length + '</span></h4><div class="grid">' + its.map(x => {
      const c = S.reponses[x.id] ? 'a' : S.passees[x.id] ? 's' : 'n';
      return '<button class="cell ' + c + (ITEMS[idx] === x ? ' cur' : '') + '" data-go="' + (x.num - 1) + '">' + x.num + '</button>';
    }).join('') + '</div></div>';
  }
  $('#series').innerHTML = h;
  $('#jumpNum').max = N;
  $('#goto').hidden = false;
  const cur = $('#series .cur'); if (cur) cur.scrollIntoView({ block: 'center' });
}
function closeGoto() { $('#goto').hidden = true; }

/* ---------- questions libres ---------- */
function renderLibres() {
  if (!S) return show('home');
  const f = $('#libresForm');
  f.innerHTML = LIBRES.map((q, i) => '<div class="q"><label for="lq' + (i + 1) + '">' + (i + 1) + '. ' + T.esc(q) + '</label><textarea id="lq' + (i + 1) + '" data-k="q' + (i + 1) + '"></textarea><div class="saved" id="sv' + (i + 1) + '"></div></div>').join('');
  f.querySelectorAll('textarea').forEach(ta => {
    const k = ta.dataset.k; ta.value = (S.libres[k] && S.libres[k].texte) || '';
    let tm = null;
    ta.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => saveLibre(ta), 500); });
    ta.addEventListener('blur', () => saveLibre(ta));
  });
}
function saveLibre(ta) {
  const k = ta.dataset.k, v = ta.value;
  if ((S.libres[k] && S.libres[k].texte) === v) return;
  S.libres[k] = { question: LIBRES[+k.slice(1) - 1], texte: v, t: T.nowIso() };
  const ok = persist();
  const el = document.getElementById('sv' + k.slice(1)); if (el) el.textContent = ok ? '✓ enregistré' : '⚠️ non enregistré';
}

/* ---------- sauvegarde / transfert ---------- */
function renderSave() {
  const box = $('#doneMsg');
  if (S) {
    const n = Object.keys(S.reponses).length;
    $('#saveWho').textContent = 'Profil : ' + S.nom + ' — ' + n + ' / ' + N + ' photos évaluées.';
    box.hidden = !S.termine;
    box.textContent = 'Merci ' + S.nom + ' ! Ton questionnaire est terminé. Envoie maintenant ton fichier de réponses à Rachel avec le bouton ci-dessous.';
  } else { $('#saveWho').textContent = 'Choisis d\'abord ton prénom sur l\'écran d\'accueil pour exporter tes réponses. L\'import reconnaît automatiquement le participant.'; box.hidden = true; }
  const persisted = navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false);
  persisted.then(p => {
    $('#storageTxt').textContent = 'Tes réponses sont enregistrées dans ce navigateur, sur cet appareil, après chaque clic. Elles restent après fermeture de l\'application. ' +
      (p ? 'Ce navigateur a accepté de les conserver durablement. ' : '') +
      'Elles peuvent toutefois disparaître si tu effaces les données du navigateur, utilises la navigation privée, ou (sur iPhone) si le site n\'est pas ouvert pendant plusieurs semaines. Ajoute l\'application à l\'écran d\'accueil et envoie régulièrement ton fichier de sauvegarde.' +
      (T.Sync.enabled ? ' Une copie est aussi envoyée automatiquement à la sauvegarde en ligne de la famille.' : '');
  });
  if (S) {
    const code = T.toCode(S);
    $('#codeTxt').value = code;
    $('#waLink').href = 'https://wa.me/?text=' + encodeURIComponent(shareMsg(code));
  }
  $('#syncBox').hidden = !T.Sync.enabled;
  if (T.Sync.enabled) $('#syncTxt').textContent = 'Chaque réponse est aussi copiée dans le tableur Google de la famille. État : ' + ({ ok: 'à jour ✓', envoi: 'envoi en cours…', erreur: 'échec du dernier envoi (nouvel essai automatique)', attente: 'en attente' }[T.Sync.status] || T.Sync.status);
}
function shareMsg(code) {
  const n = Object.keys(S.reponses).length;
  return 'Réponses de ' + S.nom + ' — ' + DB.meta.titre + ' (' + n + '/' + N + ' photos). Code à coller dans le tableau de bord :\n' + code;
}
async function importFile(file) { return importText(await file.text()); }
async function importText(text) {
  const msg = $('#importMsg'); msg.className = 'msg'; msg.textContent = '';
  try {
    const obj = T.parseAny(text);
    const err = T.validateImport(obj);
    if (err) throw new Error(err);
    const target = T.loadState(obj.participant);
    const nom = DB.meta.participants.find(p => p.id === obj.participant).nom;
    if (S && S.participant !== obj.participant && !(await confirmBox('Ce fichier contient les réponses de ' + nom + '. L\'importer dans le profil de ' + nom + ' ?'))) return;
    const merged = target ? (obj.cree_le && Object.values(obj.reponses).some(r => r.via === 'code') ? T.mergeCode(target, obj) : T.mergeStates(target, obj)) : obj;
    if (!T.saveState(merged)) throw new Error('Enregistrement impossible sur cet appareil.');
    if (!S || S.participant === merged.participant) S = merged;
    T.lsSet(LAST_KEY, merged.participant);
    msg.className = 'msg ok'; msg.textContent = '✓ Import réussi : ' + Object.keys(merged.reponses).length + ' réponses pour ' + nom + '.';
    renderSave();
  } catch (e) { msg.className = 'msg err'; msg.textContent = 'Import impossible : ' + e.message; }
  $('#importFile').value = '';
}

function copyCode() {
  if (!S) return;
  const ta = $('#codeTxt'); ta.value = T.toCode(S); ta.closest('details').open = true;
  const done = ok => { $('#codeMsg').className = 'msg ' + (ok ? 'ok' : ''); $('#codeMsg').textContent = ok ? '✓ Code copié : colle-le dans un message WhatsApp à Rachel.' : 'Sélectionne le code ci-dessous, copie-le et colle-le dans un message.'; };
  const fallback = () => { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} done(ok); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(shareMsg(ta.value)).then(() => done(true), fallback); else fallback();
}

/* ---------- événements ---------- */
document.addEventListener('click', async e => {
  const b = e.target.closest('button,[data-act]');
  if (!b) return;
  if (b.dataset.pid) return choose(b.dataset.pid);
  if (b.classList.contains('vote')) return vote(+b.dataset.v);
  if (b.dataset.go) { idx = +b.dataset.go; closeGoto(); return render(); }
  switch (b.dataset.act) {
    case 'home': show('home'); break;
    case 'prev': go(-1); break;
    case 'next': go(+1); break;
    case 'skip': skip(); break;
    case 'alt-photo': altPhoto(); break;
    case 'open-goto': openGoto(); break;
    case 'close-goto': closeGoto(); break;
    case 'next-unrated': nextUnrated(); break;
    case 'open-libres': closeGoto(); if (S) show('libres'); break;
    case 'open-save': closeGoto(); show('save'); break;
    case 'back-quiz': if (S) { show('quiz'); render(); } else show('home'); break;
    case 'finish': {
      const missing = ITEMS.filter(x => !S.reponses[x.id]).length;
      if (missing && !(await confirmBox('Il te reste ' + missing + ' photo(s) sans réponse. Les photos passées ne comptent pas comme « pas du tout ». Terminer quand même ? Tu pourras toujours y revenir.'))) return;
      S.termine = true; persist(); show('save'); break;
    }
    case 'share-code': {
      if (!S) return;
      const code = T.toCode(S);
      try { if (navigator.share) { await navigator.share({ text: shareMsg(code) }); break; } } catch (err) { if (err && err.name === 'AbortError') break; }
      copyCode(); break;
    }
    case 'copy-code': copyCode(); break;
    case 'paste-import': importText($('#pasteTxt').value).then(() => { if ($('#importMsg').classList.contains('ok')) $('#pasteTxt').value = ''; }); break;
    case 'share-json': if (S) T.shareFile('tour-du-monde_' + DB.meta.questionnaire + '_' + S.nom + '_' + T.stamp() + '.json', T.participantJson(S), 'application/json', 'Réponses de ' + S.nom); break;
    case 'dl-csv': if (S) T.download('tour-du-monde_' + DB.meta.questionnaire + '_' + S.nom + '_' + T.stamp() + '.csv', T.participantCsv(S), 'text/csv'); break;
    case 'sync-restore': {
      if (!S) return;
      try {
        const remote = await T.Sync.fetchOne(S.participant);
        if (!remote || T.validateImport(remote)) throw new Error('aucune sauvegarde trouvée');
        S = T.mergeStates(S, remote); persist();
        $('#importMsg').className = 'msg ok'; $('#importMsg').textContent = '✓ ' + Object.keys(S.reponses).length + ' réponses après récupération.';
      } catch (err) { $('#importMsg').className = 'msg err'; $('#importMsg').textContent = 'Récupération impossible : ' + err.message; }
      break;
    }
  }
});
$('#importFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) importFile(f); });
$('#jumpForm').addEventListener('submit', e => { e.preventDefault(); const n = parseInt($('#jumpNum').value, 10); if (n >= 1 && n <= N) { idx = n - 1; closeGoto(); render(); } });
document.addEventListener('keydown', e => {
  if (!$('#quiz').classList.contains('active') || !$('#goto').hidden || !$('#dlg').hidden) return;
  if (['1', '2', '3', '4'].includes(e.key)) vote(+e.key - 1);
  else if (e.key === 'ArrowRight') go(+1);
  else if (e.key === 'ArrowLeft') go(-1);
  else if (e.key === ' ') { e.preventDefault(); skip(); }
});
// balayage gauche / droite sur la photo
let tx = null, ty = null;
$('#stage').addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
$('#stage').addEventListener('touchend', e => {
  if (tx == null) return;
  const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(dx < 0 ? +1 : -1);
}, { passive: true });
T.Sync.on(st => { if ($('#save').classList.contains('active')) renderSave(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && T.Sync.pending) T.Sync.flush(); });

renderHome();
}
