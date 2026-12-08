/* Notre tour du monde — fonctions communes au questionnaire et au tableau de bord.
   Format des fichiers : voir LISEZMOI.md. Ne jamais changer les clés de stockage ni les identifiants. */
(function () {
  'use strict';
  const Q = window.TDM_Q || 'Q1';                 // questionnaire de la page : 'Q1' ou 'QV'
  const DB = window[Q + '_DB'];
  const q = Q.toLowerCase();
  const CFG = Object.assign({ syncUrl: '' }, window.TDM_CONFIG || {});
  const PREFIX = 'tdm_' + q + '_v1_';
  const PHOTO_CACHE = 'tdm_' + q + '_photos_v1';
  const CHOIX_KEY = 'tdm_' + q + '_photo_choix_v1';
  const SCHEMA = 'tdm-reponses/1';
  const byId = new Map(DB.items.map(i => [i.id, i]));

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nowIso = () => new Date().toISOString();

  /* ---------- Stockage local ---------- */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return localStorage.getItem(k) === v; } catch (e) { return false; } }

  function emptyState(pid) {
    const p = DB.meta.participants.find(x => x.id === pid);
    return { schema: SCHEMA, projet: DB.meta.projet, questionnaire: DB.meta.questionnaire, version_base: DB.meta.version_base,
      participant: pid, nom: p ? p.nom : pid, cree_le: nowIso(), maj_le: nowIso(),
      reponses: {}, passees: {}, historique: [], libres: {}, position: 0, termine: false };
  }
  function loadState(pid) {
    const raw = lsGet(PREFIX + pid);
    if (!raw) return null;
    try { const s = JSON.parse(raw); return s && s.schema === SCHEMA ? s : null; } catch (e) { return null; }
  }
  function saveState(s) {
    s.maj_le = nowIso();
    const ok = lsSet(PREFIX + s.participant, JSON.stringify(s));
    if (ok) Sync.push(s);
    return ok;
  }
  function allLocalStates() { return DB.meta.participants.map(p => loadState(p.id)).filter(Boolean); }

  /* Fusion de deux sauvegardes d'un même participant : la réponse la plus récente l'emporte. */
  function mergeStates(a, b) {
    const out = JSON.parse(JSON.stringify(a));
    for (const [id, r] of Object.entries(b.reponses || {})) {
      const cur = out.reponses[id];
      if (!cur || (r.t || '') > (cur.t || '')) out.reponses[id] = r;
    }
    for (const [id, t] of Object.entries(b.passees || {})) if (!out.reponses[id]) out.passees[id] = t;
    for (const id of Object.keys(out.passees)) if (out.reponses[id]) delete out.passees[id];
    const seen = new Set(out.historique.map(h => h.id + h.t + h.v));
    for (const h of b.historique || []) if (!seen.has(h.id + h.t + h.v)) out.historique.push(h);
    out.historique.sort((x, y) => (x.t < y.t ? -1 : 1));
    for (const [k, v] of Object.entries(b.libres || {})) {
      const cur = out.libres[k];
      if (!cur || (v.t || '') > (cur.t || '')) out.libres[k] = v;
    }
    out.termine = !!(a.termine || b.termine);
    out.cree_le = (a.cree_le < b.cree_le ? a.cree_le : b.cree_le);
    return out;
  }
  function validateImport(obj) {
    if (!obj || obj.schema !== SCHEMA) return 'Ce fichier n\'est pas une sauvegarde du questionnaire.';
    if (obj.projet !== DB.meta.projet || obj.questionnaire !== DB.meta.questionnaire) return 'Ce fichier appartient à un autre projet ou questionnaire.';
    if (!DB.meta.participants.some(p => p.id === obj.participant)) return 'Participant inconnu dans ce fichier.';
    for (const id of Object.keys(obj.reponses || {})) {
      const v = obj.reponses[id].v;
      if (![0, 1, 2, 3].includes(v)) return 'Valeur de réponse invalide pour ' + id;
    }
    return null;
  }

  /* ---------- Exports ---------- */
  function download(name, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  async function shareFile(name, text, mime, title) {
    try {
      const f = new File([text], name, { type: mime || 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: title || name });
        return true;
      }
    } catch (e) { if (e && e.name === 'AbortError') return true; }
    download(name, text, mime);
    return false;
  }
  const stamp = () => { const d = new Date(); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + 'h' + p(d.getMinutes()); };
  const LABELS = DB.meta.echelle;
  function participantJson(s) { return JSON.stringify(s, null, 1); }
  function participantCsv(s) {
    // Volontairement sans nom de lieu : le participant ne doit pas découvrir les destinations.
    const rows = [['id', 'num_photo', 'serie', 'valeur', 'reponse', 'date', 'fichier_photo'].join(';')];
    for (const it of DB.items) {
      const r = s.reponses[it.id];
      if (r) rows.push([it.id, it.num, it.serie, r.v, LABELS[r.v], r.t, (r.photo || '').replace(/;/g, ',')].join(';'));
      else if (s.passees[it.id]) rows.push([it.id, it.num, it.serie, '', 'passée', s.passees[it.id], ''].join(';'));
    }
    return '﻿' + rows.join('\n');
  }

  /* ---------- Photos (Wikipédia / Wikimedia Commons) ---------- */
  const WIDTH = 1280;
  const BAD = /(\b(map|carte|locator|location map|logo|flag|coat of arms|montage|collage|mosaic|diagram|icon|emblem|signature|stamp|banknote|coin)\b|\.(svg|png|gif|tiff?|pdf|djvu)$)/i;
  let cache = {};
  try { cache = JSON.parse(lsGet(PHOTO_CACHE) || '{}') || {}; } catch (e) { cache = {}; }
  const saveCache = () => { lsSet(PHOTO_CACHE, JSON.stringify(cache)); };
  const FROZEN = window[Q + '_PHOTOS'] || {};   // manifeste figé (photos.js), prioritaire
  const overrides = () => { try { return JSON.parse(lsGet(CHOIX_KEY) || '{}'); } catch (e) { return {}; } };

  const strip = h => { const d = document.createElement('div'); d.innerHTML = h || ''; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };
  function infoFromImageinfo(page) {
    const ii = page.imageinfo && page.imageinfo[0];
    if (!ii) return null;
    const m = ii.extmetadata || {};
    return {
      fichier: page.title.replace(/^File:/, ''),
      url: ii.thumburl || ii.url, original: ii.url, page: ii.descriptionurl,
      largeur: ii.width, hauteur: ii.height, mime: ii.mime,
      auteur: strip(m.Artist && m.Artist.value).slice(0, 120) || 'Auteur non indiqué',
      licence: (m.LicenseShortName && m.LicenseShortName.value) || '',
      licence_url: (m.LicenseUrl && m.LicenseUrl.value) || '',
    };
  }
  const good = i => i && /jpe?g/i.test(i.mime || '') && Math.max(i.largeur || 0, i.hauteur || 0) >= 900 && !BAD.test(i.fichier);
  async function api(base, params) {
    const u = base + '?' + new URLSearchParams(Object.assign({ format: 'json', origin: '*', formatversion: '2' }, params));
    const r = await fetch(u);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  const COMMONS = 'https://commons.wikimedia.org/w/api.php';
  const WIKI = 'https://en.wikipedia.org/w/api.php';
  const IIPROP = { prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(WIDTH), iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl' };

  async function commonsFiles(files) {
    const out = {};
    for (let i = 0; i < files.length; i += 40) {
      const chunk = files.slice(i, i + 40);
      const j = await api(COMMONS, Object.assign({ action: 'query', titles: chunk.map(f => 'File:' + f).join('|') }, IIPROP));
      for (const p of (j.query && j.query.pages) || []) { const inf = infoFromImageinfo(p); if (inf) out[inf.fichier] = inf; }
      const norm = (j.query && j.query.normalized) || [];
      for (const n of norm) { const to = n.to.replace(/^File:/, ''); const from = n.from.replace(/^File:/, ''); if (out[to]) out[from] = out[to]; }
    }
    return out;
  }
  async function wikiLeadFiles(titles) {
    const out = {};
    for (let i = 0; i < titles.length; i += 40) {
      const chunk = titles.slice(i, i + 40);
      const j = await api(WIKI, { action: 'query', prop: 'pageimages', piprop: 'name', titles: chunk.join('|'), redirects: '1' });
      const map = {};
      for (const n of (j.query && j.query.normalized) || []) map[n.to] = n.from;
      for (const n of (j.query && j.query.redirects) || []) map[n.to] = map[n.from] || n.from;
      for (const p of (j.query && j.query.pages) || []) if (p.pageimage) out[map[p.title] || p.title] = p.pageimage.replace(/_/g, ' ');
    }
    return out;
  }
  async function commonsSearch(q, n) {
    const j = await api(COMMONS, Object.assign({ action: 'query', generator: 'search', gsrsearch: q + ' filetype:bitmap', gsrnamespace: '6', gsrlimit: String(n || 12) }, IIPROP));
    const pages = ((j.query && j.query.pages) || []).sort((a, b) => (a.index || 0) - (b.index || 0));
    return pages.map(infoFromImageinfo).filter(good);
  }

  /* Résout les photos d'une liste de propositions (une série à la fois de préférence). */
  async function resolveItems(items, opts) {
    opts = opts || {};
    const ov = overrides();
    const todo = items.filter(it => opts.force || (!FROZEN[it.id] && !ov[it.id] && !cache[it.id]));
    if (todo.length) {
      let leads = {};
      const titles = todo.map(it => it.photo_recherche.wiki).filter(Boolean);
      try { if (titles.length) leads = await wikiLeadFiles(titles); } catch (e) { leads = {}; }
      let leadInfo = {};
      try { const f = Object.values(leads); if (f.length) leadInfo = await commonsFiles(f); } catch (e) { leadInfo = {}; }
      const queue = todo.slice();
      const worker = async () => {
        while (queue.length) {
          const it = queue.shift();
          const pr = it.photo_recherche;
          const lead = pr.wiki && leads[pr.wiki] ? leadInfo[leads[pr.wiki]] : null;
          const leadOk = good(lead) ? Object.assign({ origine: 'Wikipédia (image principale de l\'article)' }, lead) : null;
          let cands = [];
          if (pr.priorite === 'commons' || !leadOk) {
            try { cands = (await commonsSearch(pr.commons, 12)).map(c => Object.assign({ origine: 'Wikimedia Commons (recherche)' }, c)); } catch (e) { cands = []; }
          }
          const list = pr.priorite === 'commons' ? cands.concat(leadOk ? [leadOk] : []) : (leadOk ? [leadOk] : []).concat(cands);
          const uniq = []; const seen = new Set();
          for (const c of list) if (!seen.has(c.fichier)) { seen.add(c.fichier); uniq.push(c); }
          cache[it.id] = { t: nowIso(), choix: 0, candidats: uniq.slice(0, 8) };
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      saveCache();
    }
    return items.map(it => photoFor(it));
  }
  function photoFor(it) {
    if (FROZEN[it.id]) return Object.assign({ fige: true }, FROZEN[it.id]);
    const ov = overrides()[it.id];
    if (ov) return Object.assign({ choisi: true }, ov);
    const c = cache[it.id];
    if (!c || !c.candidats || !c.candidats.length) return null;
    return c.candidats[Math.min(c.choix || 0, c.candidats.length - 1)];
  }
  function nextCandidate(it) {
    const c = cache[it.id];
    if (!c || !c.candidats || c.candidats.length < 2) return null;
    c.choix = ((c.choix || 0) + 1) % c.candidats.length;
    saveCache();
    return c.candidats[c.choix];
  }
  function setOverride(id, info) {
    const ov = overrides();
    if (info) ov[id] = info; else delete ov[id];
    lsSet(CHOIX_KEY, JSON.stringify(ov));
  }
  function candidates(it) { const c = cache[it.id]; return c ? c.candidats || [] : []; }
  function hasPhotoState(it) { return !!(FROZEN[it.id] || overrides()[it.id] || cache[it.id]); }

  /* ---------- Synchronisation facultative (Google Sheets via Apps Script) ---------- */
  const Sync = {
    enabled: !!CFG.syncUrl, status: CFG.syncUrl ? 'attente' : 'desactivee', timer: null, pending: null, listeners: [],
    on(fn) { this.listeners.push(fn); },
    set(st) { this.status = st; this.listeners.forEach(f => { try { f(st); } catch (e) {} }); },
    push(s) {
      if (!this.enabled) return;
      this.pending = s; clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), 2500);
    },
    async flush() {
      if (!this.pending) return;
      let s = this.pending; this.pending = null; this.set('envoi');
      if (JSON.stringify(s).length > 170000) s = Object.assign({}, s, { historique: [] }); // limite d'une cellule Google Sheets
      try {
        const r = await fetch(CFG.syncUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'save', participant: s.participant, questionnaire: Q, data: s }) });
        const j = await r.json();
        this.set(j && j.ok ? 'ok' : 'erreur');
      } catch (e) { this.set('erreur'); this.pending = this.pending || s; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 30000); }
    },
    async fetchAll() {
      const r = await fetch(CFG.syncUrl + (CFG.syncUrl.includes('?') ? '&' : '?') + 'action=all&questionnaire=' + Q);
      const j = await r.json();
      return (j && j.data) || [];
    },
    async fetchOne(pid) {
      const r = await fetch(CFG.syncUrl + (CFG.syncUrl.includes('?') ? '&' : '?') + 'action=get&questionnaire=' + Q + '&participant=' + encodeURIComponent(pid));
      const j = await r.json();
      return j && j.data ? j.data : null;
    },
  };
  window.addEventListener('pagehide', () => { if (Sync.pending && navigator.sendBeacon) { try { navigator.sendBeacon(CFG.syncUrl, new Blob([JSON.stringify({ action: 'save', participant: Sync.pending.participant, questionnaire: Q, data: Sync.pending })], { type: 'text/plain' })); Sync.pending = null; } catch (e) {} } });

  async function askPersist() { try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) {} return false; }

  window.TDM = { Q, DB, CFG, byId, esc, nowIso, stamp, LABELS, PREFIX, SCHEMA,
    emptyState, loadState, saveState, allLocalStates, mergeStates, validateImport,
    download, shareFile, participantJson, participantCsv,
    resolveItems, photoFor, nextCandidate, setOverride, candidates, hasPhotoState, Sync, askPersist, lsGet, lsSet };
})();
