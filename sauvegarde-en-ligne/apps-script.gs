/**
 * Sauvegarde en ligne FACULTATIVE du questionnaire « Notre tour du monde ».
 * À coller dans un projet Google Apps Script lié à une Google Sheet de Rachel
 * (Extensions → Apps Script), puis à déployer comme « Application Web »
 * (Exécuter en tant que : moi ; Qui a accès : tout le monde).
 * Copier ensuite l'adresse /exec dans config.js (syncUrl).
 *
 * Feuille « etat » : une ligne par participant, contenant sa dernière sauvegarde complète (JSON).
 * Feuille « historique » : une ligne par envoi (date, participant, nombre de réponses) — rien n'est jamais écrasé.
 */
const PARTICIPANTS = ['P1', 'P2', 'P3', 'P4'];

function sheet_(name, header) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(header); }
  return sh;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function readState_(pid) {
  const sh = sheet_('etat', ['participant', 'maj_le', 'nb_reponses', 'json_partie_1', 'json_partie_2', 'json_partie_3', 'json_partie_4']);
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) if (rows[i][0] === pid) return { row: i + 1, data: JSON.parse(rows[i].slice(3).join('')) };
  return { row: null, data: null };
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.action !== 'save' || PARTICIPANTS.indexOf(body.participant) < 0) return json_({ ok: false, error: 'requête invalide' });
    const s = body.data;
    if (!s || s.schema !== 'tdm-reponses/1' || s.participant !== body.participant) return json_({ ok: false, error: 'données invalides' });
    const key = (body.questionnaire || 'Q1') + ':' + body.participant;
    if (s.questionnaire !== (body.questionnaire || 'Q1')) return json_({ ok: false, error: 'questionnaire incohérent' });
    const cur = readState_(key);
    // fusion prudente : on garde, pour chaque photo, la réponse la plus récente
    if (cur.data) {
      for (const id in cur.data.reponses) {
        const a = cur.data.reponses[id], b = s.reponses[id];
        if (!b || (a.t || '') > (b.t || '')) s.reponses[id] = a;
      }
      for (const k in (cur.data.libres || {})) {
        const a = cur.data.libres[k], b = (s.libres || {})[k];
        if (!b || (a.t || '') > (b.t || '')) { s.libres = s.libres || {}; s.libres[k] = a; }
      }
    }
    const txt = JSON.stringify(s);
    const parts = [0, 1, 2, 3].map(i => txt.slice(i * 45000, (i + 1) * 45000)); // une cellule = 50 000 caractères max
    if (txt.length > 180000) return json_({ ok: false, error: 'sauvegarde trop volumineuse' });
    const n = Object.keys(s.reponses || {}).length;
    const sh = sheet_('etat', []);
    const row = [key, new Date().toISOString(), n].concat(parts);
    if (cur.row) sh.getRange(cur.row, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
    sheet_('historique', ['date', 'participant', 'nb_reponses']).appendRow([new Date().toISOString(), key, n]);
    return json_({ ok: true, nb_reponses: n });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const a = e.parameter.action;
  const q = e.parameter.questionnaire || 'Q1';
  if (a === 'get') return json_({ ok: true, data: readState_(q + ':' + e.parameter.participant).data });
  if (a === 'all') return json_({ ok: true, data: PARTICIPANTS.map(p => readState_(q + ':' + p).data).filter(Boolean) });
  return json_({ ok: true, info: 'Sauvegarde du questionnaire Notre tour du monde' });
}
