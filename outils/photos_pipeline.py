#!/usr/bin/env python3
"""Chaîne de sélection des photos (exécutée par GitHub Actions, qui a accès à Wikimedia).

  python outils/photos_pipeline.py candidats [IDS]   -> outils/photos/candidats.json + planches de contrôle
  python outils/photos_pipeline.py final             -> photos/Q1-xxxx.jpg + photos.js (d'après outils/photos/choix.json)

Priorité des candidates : Featured pictures > Quality images > image principale Wikipédia > recherche générale.
"""
import json, os, re, sys, time, io, html
import requests
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PH = os.path.join(ROOT, 'outils', 'photos')
os.makedirs(PH, exist_ok=True)
UA = 'TourDuMondeFamille/1.0 (https://github.com/chapellierrachel-lab/tour-du-monde; questionnaire familial non commercial)'
S = requests.Session(); S.headers['User-Agent'] = UA
COMMONS = 'https://commons.wikimedia.org/w/api.php'
WIKI = 'https://en.wikipedia.org/w/api.php'
BAD = re.compile(r"(\b(map|carte|locator|logo|flag|coat of arms|montage|collage|mosaic|diagram|icon|emblem|signature|stamp|banknote|coin|plan|panorama of the|aerial view map)\b|\.(svg|png|gif|tiff?|pdf|djvu)$)", re.I)
NCAND = 5
# Jeu de données : 'q1' (découverte, par défaut) ou 'villes'
SET = os.environ.get('JEU', 'q1')
if SET == 'europe':  # questionnaire Europe : chaîne dédiée (Unsplash + Commons)
    import runpy; sys.argv = [os.path.join(ROOT, 'outils', 'europe', 'photos_europe.py')] + sys.argv[1:]
    runpy.run_path(sys.argv[0], run_name='__main__'); sys.exit(0)
CONF = {'q1': dict(base='base-q1.json', cand='candidats.json', choix='choix.json', final='final.json', planches='planches', js='photos.js', var='Q1_PHOTOS'),
        'villes': dict(base='base-villes.json', cand='candidats-villes.json', choix='choix-villes.json', final='final-villes.json', planches='planches-villes', js='photos-villes.js', var='QV_PHOTOS'),
        'monuments': dict(base='base-monuments.json', cand='candidats-monuments.json', choix='choix-monuments.json', final='final-monuments.json', planches='planches-monuments', js='photos-monuments.js', var='QM_PHOTOS')}[SET]


def get(url, params=None, tries=6, **kw):
    for i in range(tries):
        try:
            r = S.get(url, params=params, timeout=60, **kw)
            if r.status_code in (429, 503):
                time.sleep(int(r.headers.get('Retry-After', 0) or 0) or 5 * (i + 1)); continue
            r.raise_for_status(); return r
        except requests.RequestException:
            time.sleep(3 * (i + 1))
    raise RuntimeError('échec ' + url)


def api(base, **p):
    p.update(format='json', formatversion='2', maxlag='5')
    return get(base, p).json()


def strip(h):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', h or ''))).strip()


def info(page, tier):
    ii = (page.get('imageinfo') or [None])[0]
    if not ii: return None
    m = ii.get('extmetadata') or {}
    return {'fichier': page['title'][5:], 'tier': tier, 'w': ii.get('width'), 'h': ii.get('height'), 'mime': ii.get('mime'),
            'thumb': ii.get('thumburl') or ii.get('url'), 'original': ii.get('url'), 'page': ii.get('descriptionurl'),
            'auteur': strip((m.get('Artist') or {}).get('value'))[:150] or 'Auteur non indiqué',
            'licence': (m.get('LicenseShortName') or {}).get('value', ''), 'licence_url': (m.get('LicenseUrl') or {}).get('value', '')}


def ok(c):
    if not c or 'jpeg' not in (c['mime'] or ''): return False
    if BAD.search(c['fichier']): return False
    w, h = c['w'] or 0, c['h'] or 0
    if max(w, h) < 1600 or min(w, h) < 900: return False
    r = w / h
    return 0.6 <= r <= 2.1          # ni bandeau panoramique, ni format trop étroit


IIP = dict(prop='imageinfo', iiprop='url|size|mime|extmetadata', iiurlwidth='330', iiextmetadatafilter='Artist|LicenseShortName|LicenseUrl')


def search(q, tier, n=12):
    j = api(COMMONS, action='query', generator='search', gsrsearch=q + ' filetype:bitmap', gsrnamespace='6', gsrlimit=str(n), **IIP)
    pages = sorted((j.get('query') or {}).get('pages') or [], key=lambda p: p.get('index', 0))
    return [c for c in (info(p, tier) for p in pages) if ok(c)]


def lead_files(titles):
    out = {}
    for i in range(0, len(titles), 40):
        ch = titles[i:i + 40]
        j = api(WIKI, action='query', prop='pageimages', piprop='name', titles='|'.join(ch), redirects='1')
        q = j.get('query') or {}
        back = {}
        for n in q.get('normalized', []): back[n['to']] = n['from']
        for n in q.get('redirects', []): back[n['to']] = back.get(n['from'], n['from'])
        for p in q.get('pages', []):
            if p.get('pageimage'): out[back.get(p['title'], p['title'])] = p['pageimage']
    return out


def file_infos(files, width='330'):
    out = {}
    for i in range(0, len(files), 40):
        ch = files[i:i + 40]
        p = dict(IIP); p['iiurlwidth'] = width
        j = api(COMMONS, action='query', titles='|'.join('File:' + f for f in ch), **p)
        q = j.get('query') or {}
        norm = {n['to']: n['from'] for n in q.get('normalized', [])}
        for pg in q.get('pages', []):
            c = info(pg, 'lead')
            if c:
                out[c['fichier']] = c
                f = norm.get(pg['title'])
                if f: out[f[5:]] = c
    return out


def candidats(ids=None):
    db = json.load(open(os.path.join(ROOT, CONF['base']), encoding='utf-8'))
    items = [it for it in db['items'] if not ids or it['id'] in ids]
    path = os.path.join(PH, CONF['cand'])
    allc = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    rq = os.path.join(PH, 'requetes-' + SET + '.json')
    req = json.load(open(rq, encoding='utf-8')) if os.path.exists(rq) else {}
    titles = [it['photo_recherche']['wiki'] for it in items if it['photo_recherche']['wiki']]
    leads = lead_files(titles)
    linfo = file_infos([f.replace('_', ' ') for f in leads.values()])
    for k, it in enumerate(items):
        q = req.get(it['id'], it['photo_recherche']['commons'])
        seul_gen = q.startswith('!')  # '!' : ignorer les galeries FP/QI (résultats hors sujet)
        q = q.lstrip('!')
        found, seen = [], set()
        def add(lst):
            for c in lst:
                if c['fichier'] not in seen and len(found) < NCAND:
                    seen.add(c['fichier']); found.append(c)
        try:
            if not seul_gen:
                add(search(q + ' incategory:Featured_pictures_on_Wikimedia_Commons', 'FP'))
                add(search(q + ' incategory:Quality_images', 'QI'))
            w = it['photo_recherche']['wiki']
            if w and w in leads:
                c = linfo.get(leads[w].replace('_', ' '))
                if ok(c): add([c])
            if len(found) < NCAND: add(search(q, 'gen'))
        except Exception as e:
            print('ERREUR', it['id'], e, flush=True)
        allc[it['id']] = found
        print(k + 1, '/', len(items), it['id'], it['nom'], '->', [c['tier'] for c in found], flush=True)
        time.sleep(0.2)
    json.dump(allc, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    planches(db, allc, items)


def font(sz):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, sz)
    return ImageFont.load_default()


def planches(db, allc, items, per=8):
    out = os.path.join(PH, CONF['planches']); os.makedirs(out, exist_ok=True)
    F, Fs = font(22), font(17)
    CW, CH, LW = 300, 200, 230
    items = sorted(items, key=lambda it: it['id'])
    for s in range(0, len(items), per):
        chunk = items[s:s + per]
        im = Image.new('RGB', (LW + NCAND * (CW + 8), len(chunk) * (CH + 30) + 10), (245, 240, 230))
        d = ImageDraw.Draw(im)
        for r, it in enumerate(chunk):
            y = 10 + r * (CH + 30)
            d.text((8, y), it['id'], fill=(200, 50, 30), font=F)
            words, line, ly = it['nom'].split(), '', y + 30
            for wd in words:
                if d.textlength(line + ' ' + wd, font=Fs) > LW - 14:
                    d.text((8, ly), line.strip(), fill=(20, 30, 30), font=Fs); ly += 21; line = ''
                line += ' ' + wd
            d.text((8, ly), line.strip(), fill=(20, 30, 30), font=Fs)
            d.text((8, ly + 24), it['pays'], fill=(90, 100, 100), font=Fs)
            for c_i, c in enumerate(allc.get(it['id'], [])):
                x = LW + c_i * (CW + 8)
                try:
                    t = Image.open(io.BytesIO(get(c['thumb']).content)).convert('RGB')
                    t.thumbnail((CW, CH)); im.paste(t, (x + (CW - t.width) // 2, y + (CH - t.height) // 2))
                except Exception as e:
                    d.rectangle([x, y, x + CW, y + CH], outline=(200, 0, 0), width=3)
                d.text((x + 4, y + CH + 4), '%d · %s · %dx%d' % (c_i + 1, c['tier'], c['w'], c['h']), fill=(20, 30, 30), font=Fs)
                time.sleep(0.1)
        im.save(os.path.join(out, 'planche_%s_%s.jpg' % (chunk[0]['id'], chunk[-1]['id'])), quality=72)
        print('planche', chunk[0]['id'], flush=True)


def final():
    db = json.load(open(os.path.join(ROOT, CONF['base']), encoding='utf-8'))
    allc = json.load(open(os.path.join(PH, CONF['cand']), encoding='utf-8'))
    choix = json.load(open(os.path.join(PH, CONF['choix']), encoding='utf-8'))
    os.makedirs(os.path.join(ROOT, 'photos'), exist_ok=True)
    manual = [v['fichier'] for v in choix.values() if isinstance(v, dict) and v.get('fichier')]
    minfo = file_infos(manual, '1280') if manual else {}
    man, manque = {}, []
    for it in db['items']:
        v = choix.get(it['id'])
        if v is None: manque.append(it['id']); continue
        c = (minfo.get(v['fichier']) if isinstance(v, dict) else (allc.get(it['id']) or [None] * 9)[int(v) - 1])
        if not c: manque.append(it['id']); continue
        fn = 'photos/%s.jpg' % it['id']
        dest = os.path.join(ROOT, fn)
        prev = json.load(open(os.path.join(PH, CONF['final']), encoding='utf-8')) if os.path.exists(os.path.join(PH, CONF['final'])) else {}
        if not (os.path.exists(dest) and prev.get(it['id'], {}).get('fichier') == c['fichier']):
            u = c['thumb'].replace('/330px-', '/1280px-') if '/330px-' in c['thumb'] else c['thumb']
            if '/1280px-' not in u:
                u = file_infos([c['fichier']], '1280')[c['fichier']]['thumb']
            img = Image.open(io.BytesIO(get(u).content)).convert('RGB')
            img.thumbnail((1280, 1280))
            img.save(dest, quality=82, optimize=True, progressive=True)
            time.sleep(0.15)
        man[it['id']] = {'fichier': c['fichier'], 'url': fn, 'page': c['page'], 'auteur': c['auteur'], 'licence': c['licence'], 'licence_url': c['licence_url'], 'origine': {'FP': 'Wikimedia Commons — Featured picture', 'QI': 'Wikimedia Commons — Quality image'}.get(c['tier'], 'Wikimedia Commons')}
        print(it['id'], c['fichier'], flush=True)
    json.dump(man, open(os.path.join(PH, CONF['final']), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    js = '/* Photos vérifiées et hébergées sur le site (%d). Généré par outils/photos_pipeline.py */\nwindow.%s = %s;\n' % (len(man), CONF['var'], json.dumps(man, ensure_ascii=False, indent=0).replace('<', '\\u003c'))
    open(os.path.join(ROOT, CONF['js']), 'w', encoding='utf-8').write(js)
    print('Photos figées :', len(man), '| sans choix :', manque)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'candidats'
    if cmd == 'candidats': candidats(set(sys.argv[2].split(',')) if len(sys.argv) > 2 and sys.argv[2] else None)
    elif cmd == 'planches':
        db = json.load(open(os.path.join(ROOT, CONF['base']), encoding='utf-8'))
        allc = json.load(open(os.path.join(PH, CONF['cand']), encoding='utf-8'))
        planches(db, allc, [it for it in db['items'] if it['id'] in allc])
    elif cmd == 'final': final()
