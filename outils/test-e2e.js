// Tests de bout en bout avec un réseau Wikimedia SIMULÉ (le bac à sable n'a pas accès à Wikimedia).
const { chromium, devices } = require('/opt/node-tools/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const APP = process.env.APP || '/home/user/q1/app';
const JPG = fs.readFileSync('/home/user/q1/test.jpg');
const results = [];
const ok = (name, cond, info) => { results.push([cond ? 'OK ' : 'ÉCHEC', name, info || '']); };

const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(APP, p);
  if (!f.startsWith(APP) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }[ext] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8765);

let apiCalls = 0;
async function mockNet(ctx) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com|tile\.openstreetmap/, r => r.fulfill({ status: 200, body: '' }));
  await ctx.route(/upload\.wikimedia\.org/, r => {
    if (r.request().url().includes('BROKEN')) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: 'image/jpeg', body: JPG });
  });
  await ctx.route(/wikipedia\.org\/w\/api\.php|commons\.wikimedia\.org\/w\/api\.php/, r => {
    apiCalls++;
    const u = new URL(r.request().url()); const q = Object.fromEntries(u.searchParams);
    const info = (title, i) => ({ title, index: i, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/thumb/' + encodeURIComponent(title) + '/1280px-x.jpg', url: 'https://upload.wikimedia.org/' + encodeURIComponent(title), descriptionurl: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(title), width: 4000, height: 3000, mime: 'image/jpeg', extmetadata: { Artist: { value: '<a>Photographe Test</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] });
    let body;
    if (q.prop === 'pageimages') body = { query: { pages: q.titles.split('|').map(t => ({ title: t, pageimage: 'Lead ' + t + '.jpg' })) } };
    else if (q.generator === 'search') { const s = q.gsrsearch.replace(' filetype:bitmap', ''); body = { query: { pages: [0, 1, 2].map(i => info('File:Search ' + s + ' ' + i + (s.startsWith('Ad Deir') && i === 0 ? ' BROKEN' : '') + '.jpg', i + 1)) } }; }
    else body = { query: { pages: q.titles.split('|').map((t, i) => info(t, i)) } };
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext(Object.assign({}, devices['iPhone 13'], { acceptDownloads: true }));
  await mockNet(ctx);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text()); });
  await page.goto('http://localhost:8765/index.html');
  ok('Écran d\'accueil : titre', (await page.textContent('h1')) === 'NOTRE TOUR DU MONDE');
  ok('Écran d\'accueil : 4 profils', (await page.$$('.prof')).length === 4);
  await page.click('[data-pid=P1]');
  await page.waitForSelector('#photo.on', { timeout: 10000 });
  ok('Photo 1 affichée', true);
  const num = async () => page.textContent('#qNum');
  ok('Numéro de photo = 001', (await num()) === '001');
  // aucune info de destination visible
  const visible = await page.evaluate(() => document.querySelector('#quiz').innerText);
  const first = await page.evaluate(() => window.Q1_DB.items[0]);
  ok('Nom du lieu non affiché', !visible.includes(first.nom) && !visible.includes(first.pays), first.nom);
  const alt = await page.getAttribute('#photo', 'alt');
  ok('Texte alternatif neutre', alt === 'Photo à évaluer');
  // les 4 boutons visibles sans défilement (iPhone 13 : 390×664)
  const vp = page.viewportSize();
  const boxes = await Promise.all([0, 1, 2, 3].map(v => page.locator('.vote[data-v="' + v + '"]').boundingBox()));
  ok('4 boutons visibles en même temps sur smartphone', boxes.every(b => b && b.y >= 0 && b.y + b.height <= vp.height && b.x >= 0 && b.x + b.width <= vp.width), JSON.stringify(boxes.map(b => Math.round(b.y))) + ' / hauteur ' + vp.height);
  ok('Disposition 2 boutons par ligne', boxes[0].y === boxes[1].y && boxes[2].y === boxes[3].y && boxes[2].y > boxes[0].y);
  const nav = await page.locator('.qnav').boundingBox();
  ok('Boutons Précédente/Passer/Suivante visibles', nav.y + nav.height <= vp.height);
  // vote + passage automatique
  await page.click('.vote[data-v="3"]');
  await page.waitForFunction(() => document.querySelector('#qNum').textContent === '002');
  ok('Passage automatique après réponse', true);
  let st = await page.evaluate(() => JSON.parse(localStorage.getItem('tdm_q1_v1_P1')));
  ok('Sauvegarde immédiate de la réponse', st.reponses[first.id] && st.reponses[first.id].v === 3);
  ok('Fichier photo enregistré avec la réponse', !!st.reponses[first.id].photo);
  // passer
  await page.click('.qnav [data-act=skip]');
  await page.waitForFunction(() => document.querySelector('#qNum').textContent === '003');
  st = await page.evaluate(() => JSON.parse(localStorage.getItem('tdm_q1_v1_P1')));
  const second = await page.evaluate(() => window.Q1_DB.items[1].id);
  ok('Photo passée ≠ réponse « pas du tout »', !st.reponses[second] && !!st.passees[second]);
  for (const v of [0, 1, 2]) { await page.click('.vote[data-v="' + v + '"]'); await page.waitForTimeout(450); }
  ok('Compteur de réponses', (await page.textContent('#counts')).startsWith('4 réponses'), await page.textContent('#counts'));
  // précédent + modification
  await page.click('[data-act=prev]'); await page.waitForTimeout(200);
  await page.click('[data-act=prev]'); await page.waitForTimeout(200);
  ok('Bouton précédent', (await num()) === '004');
  ok('Réponse existante surlignée', await page.$eval('.vote[data-v="1"]', b => b.classList.contains('sel')));
  await page.click('.vote[data-v="3"]'); await page.waitForTimeout(450);
  st = await page.evaluate(() => JSON.parse(localStorage.getItem('tdm_q1_v1_P1')));
  const it4 = await page.evaluate(() => window.Q1_DB.items[3].id);
  ok('Modification d\'une réponse', st.reponses[it4].v === 3 && st.historique.filter(h => h.id === it4).length === 2);
  // aller à une photo précise + navigation entre séries
  await page.click('[data-act=open-goto]');
  ok('Grille des séries', (await page.$$('#series .ser')).length === 13);
  await page.fill('#jumpNum', '120'); await page.click('#jumpForm button');
  await page.waitForFunction(() => document.querySelector('#qNum').textContent === '120');
  ok('Aller à la photo 120 (série 3)', (await page.textContent('#qSerie')) === 'Série 3');
  await page.waitForSelector('#photo.on', { timeout: 10000 });
  ok('Photo de la série 3 chargée', true);
  await page.click('[data-act=open-goto]'); await page.click('[data-act=next-unrated]');
  await page.waitForTimeout(300);
  ok('Prochaine non évaluée', (await num()) === '121');
  // photo indisponible -> pas de vote obligatoire
  const brokenIdx = await page.evaluate(() => window.Q1_DB.items.findIndex(i => i.nom.startsWith('Petra, le Monastère')));
  await page.click('[data-act=open-goto]'); await page.fill('#jumpNum', String(brokenIdx + 1)); await page.click('#jumpForm button');
  await page.waitForSelector('#unavail:not([hidden])', { timeout: 10000 });
  ok('Image cassée : message + choix « autre photo / passer »', await page.isVisible('#unavail [data-act=alt-photo]'));
  await page.click('#unavail [data-act=alt-photo]');
  await page.waitForSelector('#photo.on', { timeout: 10000 });
  ok('Remplacement automatique par une autre photo', true);
  // reprise après fermeture
  const before = await page.evaluate(() => localStorage.getItem('tdm_q1_v1_P1'));
  await page.close();
  const p2 = await ctx.newPage(); p2.on('pageerror', e => errors.push(e.message));
  await p2.goto('http://localhost:8765/index.html');
  const sub = await p2.textContent('[data-pid=P1] small');
  ok('Reprise après fermeture : progression affichée', sub.startsWith('4 /'), sub);
  await p2.click('[data-pid=P1]');
  await p2.waitForSelector('#photo.on', { timeout: 10000 });
  ok('Reprise à la dernière position', (await p2.textContent('#qNum')) === String(brokenIdx + 1).padStart(3, '0'));
  // séparation des profils
  await p2.click('[data-act=home]');
  p2.once('dialog', d => d.accept());
  await p2.click('[data-pid=P4]');
  await p2.waitForSelector('#dlg:not([hidden])'); await p2.click('#dlgOk');
  await p2.waitForSelector('#photo.on', { timeout: 10000 });
  ok('Profil Matthew démarre à 0', (await p2.textContent('#counts')).startsWith('0 réponse'));
  ok('Pas de réponse de Rachel visible pour Matthew', !(await p2.$eval('.vote[data-v="3"]', b => b.classList.contains('sel'))));
  await p2.click('.vote[data-v="2"]'); await p2.waitForTimeout(450);
  const P1 = await p2.evaluate(() => JSON.parse(localStorage.getItem('tdm_q1_v1_P1')));
  const P4 = await p2.evaluate(() => JSON.parse(localStorage.getItem('tdm_q1_v1_P4')));
  ok('Profils indépendants', Object.keys(P1.reponses).length === 4 && Object.keys(P4.reponses).length === 1);
  // questions libres
  await p2.click('[data-act=open-goto]'); await p2.click('#goto [data-act=open-libres]');
  await p2.fill('#lq1', 'Voir des requins-baleines'); await p2.locator('#lq1').blur(); await p2.waitForTimeout(700);
  const P4b = await p2.evaluate(() => JSON.parse(localStorage.getItem('tdm_q1_v1_P4')));
  ok('Questions libres : 8 questions', (await p2.$$('#libresForm textarea')).length === 8);
  ok('Question libre sauvegardée', P4b.libres.q1 && P4b.libres.q1.texte === 'Voir des requins-baleines');
  // export JSON / CSV
  await p2.click('[data-act=back-quiz]'); await p2.click('[data-act=open-goto]'); await p2.click('#goto [data-act=open-save]');
  const [dl] = await Promise.all([p2.waitForEvent('download'), p2.click('[data-act=share-json]')]);
  const jsonPath = '/home/user/q1/test/export_P4.json'; await dl.saveAs(jsonPath);
  const exp = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  ok('Export JSON', exp.participant === 'P4' && Object.keys(exp.reponses).length === 1 && exp.libres.q1);
  const [dl2] = await Promise.all([p2.waitForEvent('download'), p2.click('[data-act=dl-csv]')]);
  const csvPath = '/home/user/q1/test/export_P4.csv'; await dl2.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  ok('Export CSV (sans nom de lieu)', csv.split('\n').length === 2 && !csv.includes(first.nom), csv.split('\n')[1]);
  // export P1 pour l'import sur un autre appareil
  await p2.click('#save [data-act=home]'); await p2.click('[data-pid=P1]'); await p2.waitForSelector('#dlg:not([hidden])'); await p2.click('#dlgOk');
  await p2.click('[data-act=open-goto]'); await p2.click('#goto [data-act=open-save]');
  const [dl3] = await Promise.all([p2.waitForEvent('download'), p2.click('[data-act=share-json]')]);
  await dl3.saveAs('/home/user/q1/test/export_P1.json');

  // ===== Autre appareil : import =====
  const ctx2 = await browser.newContext(Object.assign({}, devices['Pixel 7'], { acceptDownloads: true }));
  await mockNet(ctx2);
  const q = await ctx2.newPage(); q.on('pageerror', e => errors.push(e.message));
  await q.goto('http://localhost:8765/index.html');
  await q.click('[data-act=open-save]');
  await q.setInputFiles('#importFile', '/home/user/q1/test/export_P1.json');
  await q.waitForSelector('#importMsg.ok', { timeout: 5000 });
  ok('Import sur un autre appareil', (await q.textContent('#importMsg')).includes('4 réponses'), await q.textContent('#importMsg'));
  await q.click('#save [data-act=home]');
  ok('Progression transférée', (await q.textContent('[data-pid=P1] small')).startsWith('4 /'));
  // fusion : réponse plus récente sur l'appareil 2 puis réimport de l'ancien fichier
  await q.click('[data-pid=P1]'); await q.waitForSelector('#photo.on, #unavail:not([hidden])', { timeout: 10000 });
  await q.click('[data-act=open-goto]'); await q.fill('#jumpNum', '1'); await q.click('#jumpForm button'); await q.waitForTimeout(300);
  await q.click('.vote[data-v="0"]'); await q.waitForTimeout(450);
  await q.click('[data-act=open-goto]'); await q.click('#goto [data-act=open-save]');
  await q.setInputFiles('#importFile', '/home/user/q1/test/export_P1.json'); await q.waitForSelector('#importMsg.ok');
  const m = await q.evaluate(id => JSON.parse(localStorage.getItem('tdm_q1_v1_P1')).reponses[id].v, first.id);
  ok('Réimport : la réponse la plus récente est conservée', m === 0);
  const bad = '/home/user/q1/test/bad.json'; fs.writeFileSync(bad, '{"schema":"autre"}');
  await q.setInputFiles('#importFile', bad); await q.waitForSelector('#importMsg.err');
  ok('Fichier invalide refusé', true);

  // ===== Tableau de bord avec 4 participants simulés =====
  const db = JSON.parse(fs.readFileSync(APP + '/base-q1.json', 'utf8'));
  const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(42);
  const names = { P1: 'Rachel', P2: 'Cédric', P3: 'Angelina', P4: 'Matthew' };
  const fav = { P1: ['ARCH', 'ASTR', 'PLAG'], P2: ['AUTO', 'MONT'], P3: ['BIBL', 'MUSE', 'PARC'], P4: ['GAST', 'CUIS', 'MARI', 'FAUN'] };
  for (const pid of Object.keys(names)) {
    const s = { schema: 'tdm-reponses/1', projet: db.meta.projet, questionnaire: 'Q1', version_base: db.meta.version_base, participant: pid, nom: names[pid], cree_le: '2027-01-01T10:00:00Z', maj_le: '2027-01-02T10:00:00Z', reponses: {}, passees: {}, historique: [], libres: { q1: { question: 'Q1', texte: 'Rêve de ' + names[pid], t: '2027-01-02T10:00:00Z' } }, position: 0, termine: pid !== 'P4' };
    db.items.forEach((it, i) => {
      if (pid === 'P4' && i > 600) return;
      if (rnd() < 0.03) { s.passees[it.id] = '2027-01-01T10:00:00Z'; return; }
      let v = Math.floor(rnd() * 3); if (fav[pid].includes(it.categorie) && rnd() < .7) v = 3;
      s.reponses[it.id] = { v, t: '2027-01-01T10:00:00Z', photo: 'x.jpg' };
    });
    fs.writeFileSync('/home/user/q1/test/sim_' + pid + '.json', JSON.stringify(s));
  }
  const d = await ctx.newPage(); d.on('pageerror', e => errors.push('DASH ' + e.message));
  await d.setViewportSize({ width: 390, height: 800 });
  await d.goto('http://localhost:8765/tableau-de-bord.html');
  await d.setInputFiles('#files', ['P1', 'P2', 'P3', 'P4'].map(p => '/home/user/q1/test/sim_' + p + '.json'));
  await d.waitForFunction(() => document.querySelector('#srcInfo').textContent.includes('Matthew'));
  ok('Tableau de bord : import des 4 fichiers', true, await d.textContent('#srcInfo'));
  for (const tab of ['prog', 'fam', 'pers', 'pays', 'exp', 'simul', 'conf', 'libres', 'photos', 'export']) {
    await d.click('#tabs [data-tab=' + tab + ']'); await d.waitForTimeout(250);
    const txt = await d.textContent('#t-' + tab);
    ok('Onglet ' + tab + ' affiché sans erreur', txt.length > 80 && !txt.includes('Erreur d\'affichage'), txt.slice(0, 70).replace(/\s+/g, ' '));
  }
  await d.click('#tabs [data-tab=pays]');
  const firstCountry = await d.textContent('#t-pays tbody tr td b');
  ok('Classement des pays calculé', !!firstCountry, firstCountry);
  await d.click('#t-pays [data-dpays][data-v=approfondir]');
  ok('Décision enregistrée', await d.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('tdm_q1_decisions_v1')).pays).length === 1));
  await d.click('#tabs [data-tab=fam]'); await d.click('#t-fam tr.click >> nth=0'); await d.waitForSelector('#modal:not([hidden])');
  ok('Clic sur une proposition → fiche avec réponses', (await d.textContent('#mbox')).includes('Q1-'));
  await d.keyboard.press('Escape');
  await d.click('#tabs [data-tab=export]');
  const [b1] = await Promise.all([d.waitForEvent('download'), d.click('#exBackup')]); await b1.saveAs('/home/user/q1/test/backup.json');
  const bk = JSON.parse(fs.readFileSync('/home/user/q1/test/backup.json', 'utf8'));
  ok('Sauvegarde générale complète', bk.base.items.length === db.items.length && bk.reponses.length === 4 && bk.analyses && bk.parametres_voyage && bk.instructions_reprise && Object.keys(bk.decisions).length === 1);
  const [b2] = await Promise.all([d.waitForEvent('download'), d.click('#exCsv')]); await b2.saveAs('/home/user/q1/test/all.csv');
  const all = fs.readFileSync('/home/user/q1/test/all.csv', 'utf8').trim().split('\n');
  ok('CSV de toutes les réponses : 1 ligne par photo', all.length === db.items.length + 1, all[0].slice(0, 90));
  const [b3] = await Promise.all([d.waitForEvent('download'), d.click('#exQ2')]); await b3.saveAs('/home/user/q1/test/q2.json');
  ok('Fichier de préparation du Questionnaire 2', JSON.parse(fs.readFileSync('/home/user/q1/test/q2.json', 'utf8')).pays.length > 50);
  // réimport de la sauvegarde générale dans un tableau de bord vide
  await d.click('#clearData');
  await d.setInputFiles('#files', '/home/user/q1/test/backup.json');
  await d.waitForFunction(() => document.querySelector('#srcInfo').textContent.includes('sauvegarde générale'));
  await d.click('#tabs [data-tab=prog]');
  ok('Réimport de la sauvegarde générale', (await d.textContent('#t-prog')).includes('Matthew'));
  // contrôle des photos
  await d.click('#tabs [data-tab=photos]'); await d.click('#resolveAll');
  await d.waitForFunction(() => document.querySelector('#t-photos .note').textContent.startsWith('656 / 656'), null, { timeout: 60000 }).catch(()=>{});
  ok('Résolution de toutes les photos (réseau simulé)', (await d.textContent('#t-photos .note')).startsWith('656 / 656'), await d.textContent('#t-photos .note'));
  const [b4] = await Promise.all([d.waitForEvent('download'), d.click('#freeze')]); await b4.saveAs('/home/user/q1/test/photos.js');
  ok('Export du manifeste photos.js', fs.readFileSync('/home/user/q1/test/photos.js', 'utf8').includes('Q1-0656'));
  await d.screenshot({ path: '/home/user/q1/test/dash.png', fullPage: false });

  ok('Aucune erreur JavaScript', errors.length === 0, errors.slice(0, 5).join(' | '));
  await page.context().pages()[0]?.screenshot?.({ path: '/home/user/q1/test/quiz.png' }).catch(() => {});
  await browser.close(); srv.close();
  for (const r of results) console.log(r.join(' | '));
  console.log('\n' + results.filter(r => r[0] === 'OK ').length + ' / ' + results.length + ' vérifications réussies ; appels API simulés : ' + apiCalls);
})().catch(e => { console.error(e); process.exit(1); });
