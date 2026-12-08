// Test du code de transfert (WhatsApp / copier-coller)
const { chromium, devices } = require('/opt/node-tools/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const APP = process.env.APP || '/home/user/q1/app'; const JPG = fs.readFileSync('/home/user/q1/test.jpg');
const srv = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); const f = path.join(APP, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, {'Content-Type': {'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(res); }).listen(8769);
const R = []; const ok = (n, c, i) => R.push([c ? 'OK ' : 'ÉCHEC', n, i || '']);
async function mock(ctx) {
  await ctx.route(/fonts|cdnjs|openstreetmap/, r => r.fulfill({ status: 200, body: '' }));
  await ctx.route(/upload\.wikimedia\.org/, r => r.fulfill({ status: 200, contentType: 'image/jpeg', body: JPG }));
  await ctx.route(/api\.php/, r => { const q = Object.fromEntries(new URL(r.request().url()).searchParams); const info = (t,i) => ({ title: t, index: i, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/' + encodeURIComponent(t), url: 'https://upload.wikimedia.org/x', width: 3000, height: 2000, mime: 'image/jpeg', extmetadata: {} }] }); const body = q.prop === 'pageimages' ? { query: { pages: q.titles.split('|').map(t => ({ title: t, pageimage: t + '.jpg' })) } } : { query: { pages: (q.titles ? q.titles.split('|') : ['File:' + q.gsrsearch + '.jpg']).map(info) } }; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }); });
}
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  // Appareil A : une ancienne sauvegarde (format d'avant la mise à jour) déjà présente
  const ctxA = await b.newContext(devices['iPhone 13']); await mock(ctxA);
  const a = await ctxA.newPage(); a.on('pageerror', e => errs.push(e.message));
  await a.goto('http://localhost:8769/index.html');
  const legacy = await a.evaluate(() => {
    const s = { schema: 'tdm-reponses/1', projet: 'TDM-FAMILLE-2027', questionnaire: 'Q1', version_base: '1.0.0', participant: 'P1', nom: 'Rachel', cree_le: '2026-12-08T10:00:00Z', maj_le: '2026-12-08T11:00:00Z', reponses: {}, passees: {}, historique: [], libres: { q1: { question: 'Q', texte: 'Voir la Voie lactée — et Petra ! « éàü »', t: '2026-12-08T11:00:00Z' } }, position: 655, termine: true };
    window.Q1_DB.items.forEach((it, i) => { if (i % 50 === 7) s.passees[it.id] = '2026-12-08T10:00:00Z'; else s.reponses[it.id] = { v: i % 4, t: '2026-12-08T10:00:00Z', photo: 'x.jpg' }; });
    localStorage.setItem('tdm_q1_v1_P1', JSON.stringify(s)); return s;
  });
  await a.reload();
  ok('Ancienne sauvegarde relue après mise à jour', (await a.textContent('[data-pid=P1] small')).startsWith('Terminé'));
  await a.click('[data-act=open-save]');
  ok('Sans profil : pas de plantage', await a.isVisible('#save'));
  await a.click('#save [data-act=home]'); await a.click('[data-pid=P1]'); await a.waitForSelector('#photo.on');
  await a.click('[data-act=open-goto]'); await a.click('#goto [data-act=open-save]');
  const code = await a.inputValue('#codeTxt');
  ok('Code de transfert court', code.startsWith('TDM1.Q1.P1.') && code.length < 900, code.length + ' caractères');
  const wa = await a.getAttribute('#waLink', 'href');
  ok('Lien WhatsApp prêt', wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa).includes(code), wa.length + ' caractères');
  // Appareil B : collage du code
  const ctxB = await b.newContext(devices['Pixel 7']); await mock(ctxB);
  const bp = await ctxB.newPage(); bp.on('pageerror', e => errs.push(e.message));
  await bp.goto('http://localhost:8769/index.html'); await bp.click('[data-act=open-save]');
  await bp.fill('#pasteTxt', 'Réponses de Rachel — Découverte (640/656 photos). Code à coller :\n' + code);
  await bp.click('[data-act=paste-import]'); await bp.waitForSelector('#importMsg.ok, #importMsg.err');
  ok('Import du code collé', (await bp.textContent('#importMsg')).includes('Import réussi'), await bp.textContent('#importMsg'));
  const got = await bp.evaluate(() => JSON.parse(localStorage.getItem('tdm_q1_v1_P1')));
  const same = Object.keys(legacy.reponses).every(id => got.reponses[id] && got.reponses[id].v === legacy.reponses[id].v) && Object.keys(got.reponses).length === Object.keys(legacy.reponses).length;
  ok('Toutes les réponses identiques après transfert', same, Object.keys(got.reponses).length + ' réponses');
  ok('Photos passées conservées comme passées', Object.keys(got.passees).length === Object.keys(legacy.passees).length);
  ok('Texte libre avec accents conservé', got.libres.q1.texte === legacy.libres.q1.texte, got.libres.q1.texte);
  // tableau de bord : collage de plusieurs codes
  const d = await ctxB.newPage(); d.on('pageerror', e => errs.push('DASH ' + e.message));
  await d.goto('http://localhost:8769/tableau-de-bord.html');
  const code4 = code.replace('.P1.', '.P2.');
  await d.click('#pasteCodes'); await d.fill('#codesIn', 'msg 1 ' + code + '\n\nmsg 2 ' + code4); await d.click('#codesGo');
  ok('Tableau de bord : 2 codes collés', (await d.textContent('#srcInfo')).includes('Cédric'), await d.textContent('#srcInfo'));
  ok('Aucune erreur JS', errs.length === 0, errs.join(' | '));
  await b.close(); srv.close(); R.forEach(r => console.log(r.join(' | ')));
})();
