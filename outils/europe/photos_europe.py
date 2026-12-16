#!/usr/bin/env python3
"""Photos du questionnaire Europe (exécuté par GitHub Actions, qui a accès à Unsplash et Wikimedia).

Lancement via outils/photos/commande.txt :
  europe candidats [E-001,E-002]  -> outils/europe/candidats.json + outils/europe/planches/E-xxx.jpg
  europe final                    -> photos/E-xxx.jpg + photos-europe.js (d'après outils/europe/choix.json)

Sources : Openverse (photos Flickr sous licence libre ; Unsplash refuse les robots) puis Wikimedia Commons
(Featured pictures > Quality images > recherche générale). Choix fait à la main sur les planches.
"""
import json, os, re, sys, time, io, html
import requests
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
UA = 'TourDuMondeFamille/1.0 (questionnaire familial non commercial)'
S = requests.Session(); S.headers['User-Agent'] = UA
COMMONS = 'https://commons.wikimedia.org/w/api.php'
NU, NC = 8, 12
BAD = re.compile(r"(\b(map|carte|locator|logo|flag|coat of arms|montage|collage|diagram|icon|emblem|stamp|coin|plan)\b|\.(svg|png|gif|tiff?|pdf|djvu)$)", re.I)


def get(url, params=None, tries=5, headers=None):
    err = None
    for i in range(tries):
        try:
            r = S.get(url, params=params, timeout=60, headers=headers)
            if r.status_code in (429, 503):
                time.sleep(5 * (i + 1)); continue
            r.raise_for_status(); return r
        except requests.RequestException as e:
            err = e; time.sleep(3 * (i + 1))
    raise RuntimeError('échec %s : %s' % (url, err))


def villes():
    out = []
    for l in open(os.path.join(HERE, 'villes-europe.txt'), encoding='utf-8'):
        l = l.strip()
        if not l or l.startswith('#'): continue
        i, pays, ville, qu, qc = l.split(';')
        out.append(dict(id=i, pays=pays, ville=ville, qu=qu, qc=qc))
    return out


def unsplash(q):
    r = get('https://unsplash.com/napi/search/photos', dict(query=q, per_page=30, orientation='landscape'),
            headers={'Accept': 'application/json', 'Accept-Language': 'en'})
    res = []
    for p in r.json().get('results', []):
        if p.get('premium') or p.get('plus') or 'plus.unsplash.com' in (p.get('urls') or {}).get('raw', ''): continue
        w, h = p.get('width') or 0, p.get('height') or 0
        if min(w, h) < 1500 or not (1.2 <= w / max(h, 1) <= 2.0): continue
        res.append({'src': 'U', 'id': p['id'], 'w': w, 'h': h, 'thumb': p['urls']['small'], 'raw': p['urls']['raw'],
                    'page': p['links']['html'], 'auteur': (p.get('user') or {}).get('name', ''),
                    'licence': 'Licence Unsplash', 'licence_url': 'https://unsplash.com/license',
                    'desc': (p.get('alt_description') or '')[:120]})
        if len(res) >= NU: break
    return res


def openverse(q):
    r = get('https://api.openverse.org/v1/images/', dict(q=q, page_size=20, source='flickr', mature='false'),
            headers={'Accept': 'application/json'})
    res = []
    for p in r.json().get('results', []):
        w, h = p.get('width') or 0, p.get('height') or 0
        if w and h and (min(w, h) < 900 or not (1.2 <= w / h <= 2.1)): continue
        if p.get('source') == 'wikimedia': continue
        res.append({'src': 'O', 'id': p['id'], 'w': w, 'h': h, 'thumb': p.get('thumbnail') or p['url'], 'raw': p['url'],
                    'page': p.get('foreign_landing_url') or '', 'auteur': p.get('creator') or 'Auteur non indiqué',
                    'licence': ('CC ' + (p.get('license') or '').upper() + ' ' + (p.get('license_version') or '')).strip().replace('CC PDM', 'Domaine public').replace('CC CC0', 'CC0'),
                    'licence_url': p.get('license_url') or '', 'desc': (p.get('title') or '')[:120]})
        if len(res) >= NU: break
    return res


def strip(h):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', h or ''))).strip()


def commons(q, extra, n=25):
    for essai in range(5):
        j = get(COMMONS, dict(action='query', generator='search', gsrsearch=q + ' filetype:bitmap' + extra, gsrnamespace='6', gsrlimit=str(n),
                              prop='imageinfo', iiprop='url|size|mime|extmetadata', iiurlwidth='400', maxlag='5',
                              iiextmetadatafilter='Artist|LicenseShortName|LicenseUrl', format='json', formatversion='2')).json()
        if 'error' not in j: break
        print('COMMONS attente', q, j['error'].get('code'), flush=True); time.sleep(10 * (essai + 1))
    time.sleep(1)
    res = []
    for p in sorted((j.get('query') or {}).get('pages') or [], key=lambda p: p.get('index', 0)):
        ii = (p.get('imageinfo') or [None])[0]
        if not ii or 'jpeg' not in ii.get('mime', '') or BAD.search(p['title']): continue
        w, h = ii.get('width') or 0, ii.get('height') or 0
        if min(w, h) < 1000 or not (1.15 <= w / max(h, 1) <= 2.2): continue
        m = ii.get('extmetadata') or {}
        res.append({'src': 'C', 'id': p['title'][5:], 'w': w, 'h': h, 'thumb': ii.get('thumburl'), 'raw': ii.get('url'),
                    'page': ii.get('descriptionurl'),
                    'auteur': strip((m.get('Artist') or {}).get('value'))[:150] or 'Auteur non indiqué',
                    'licence': (m.get('LicenseShortName') or {}).get('value', ''),
                    'licence_url': (m.get('LicenseUrl') or {}).get('value', '')})
    return res


def font(sz):
    f = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    return ImageFont.truetype(f, sz) if os.path.exists(f) else ImageFont.load_default()


def planche(v, cands):
    os.makedirs(os.path.join(HERE, 'planches'), exist_ok=True)
    CW, CH, COLS = 400, 260, 5
    rows = max(1, (len(cands) + COLS - 1) // COLS)
    im = Image.new('RGB', (COLS * (CW + 8) + 8, 50 + rows * (CH + 34)), (245, 240, 230))
    d = ImageDraw.Draw(im); F, Fs = font(26), font(18)
    d.text((10, 10), '%s  %s (%s)' % (v['id'], v['ville'], v['pays']), fill=(150, 30, 20), font=F)
    for k, c in enumerate(cands):
        x, y = 8 + (k % COLS) * (CW + 8), 50 + (k // COLS) * (CH + 34)
        try:
            t = Image.open(io.BytesIO(get(c['thumb']).content)).convert('RGB'); t.thumbnail((CW, CH))
            im.paste(t, (x + (CW - t.width) // 2, y + (CH - t.height) // 2))
        except Exception:
            d.rectangle([x, y, x + CW, y + CH], outline=(200, 0, 0), width=3)
        d.text((x + 4, y + CH + 6), '%s · %dx%d' % (c['cle'], c['w'], c['h']), fill=(20, 30, 30), font=Fs)
    im.save(os.path.join(HERE, 'planches', v['id'] + '.jpg'), quality=70)


WIKI = 'https://en.wikipedia.org/w/api.php'
IIP = dict(prop='imageinfo', iiprop='url|size|mime|extmetadata', iiurlwidth='400',
           iiextmetadatafilter='Artist|LicenseShortName|LicenseUrl', format='json', formatversion='2', maxlag='5')


def q_api(base, **p):
    p.update(IIP)
    for essai in range(5):
        j = get(base, p).json()
        if 'error' not in j: return j
        print('API attente', j['error'].get('code'), flush=True); time.sleep(10 * (essai + 1))
    return {}


def to_cand(p, tier):
    ii = (p.get('imageinfo') or [None])[0]
    if not ii or 'jpeg' not in ii.get('mime', '') or BAD.search(p['title']): return None
    w, h = ii.get('width') or 0, ii.get('height') or 0
    if min(w, h) < 1000 or not (1.15 <= w / max(h, 1) <= 2.2): return None
    m = ii.get('extmetadata') or {}
    return {'src': 'C', 'tier': tier, 'id': p['title'].split(':', 1)[1], 'w': w, 'h': h, 'thumb': ii.get('thumburl'), 'raw': ii.get('url'),
            'page': 'https://commons.wikimedia.org/wiki/' + p['title'].replace(' ', '_'),
            'auteur': strip((m.get('Artist') or {}).get('value'))[:150] or 'Auteur non indiqué',
            'licence': (m.get('LicenseShortName') or {}).get('value', ''), 'licence_url': (m.get('LicenseUrl') or {}).get('value', '')}


def fp_categorie(nom):
    j = q_api(COMMONS, action='query', generator='categorymembers', gcmtitle='Category:Featured pictures of ' + nom, gcmtype='file', gcmlimit='60')
    return [c for c in (to_cand(p, 'FP') for p in (j.get('query') or {}).get('pages') or []) if c]


def images_article(titre):
    j = q_api(WIKI, action='query', generator='images', titles=titre, gimlimit='60', redirects='1')
    return [c for c in (to_cand(p, 'WP') for p in (j.get('query') or {}).get('pages') or []) if c]


def candidats(ids):
    path = os.path.join(HERE, 'candidats.json')
    allc = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    for v in villes():
        if ids and v['id'] not in ids: continue
        fp, wp, seen = [], [], set()
        for cat in v['qc'].split('|'):
            try: fp += fp_categorie(cat)
            except Exception as e: print('FP ERREUR', v['id'], cat, e, flush=True)
        for art in v['qu'].split('|'):
            try: wp += images_article(art)
            except Exception as e: print('WP ERREUR', v['id'], art, e, flush=True)
        # Les images d'articles sur le monument d'abord ; les FP de la ville (souvent nombreuses) mêlées ensuite
        fp.sort(key=lambda c: -c['w'] * c['h'])
        cands = []
        for c in wp[:10] + fp[:10] + wp[10:] + fp[10:]:
            if c['id'] not in seen and len(cands) < 20:
                seen.add(c['id']); cands.append(c)
        for k, c in enumerate(cands): c['cle'] = '%s%d' % ('F' if c['tier'] == 'FP' else 'W', k + 1)
        allc[v['id']] = cands
        print(v['id'], v['ville'], 'FP', len(fp), 'articles', len(wp), '->', len(cands), flush=True)
        planche(v, cands)
        json.dump(allc, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        time.sleep(0.5)


def final():
    allc = json.load(open(os.path.join(HERE, 'candidats.json'), encoding='utf-8'))
    choix = json.load(open(os.path.join(HERE, 'choix.json'), encoding='utf-8'))
    os.makedirs(os.path.join(ROOT, 'photos'), exist_ok=True)
    fpath = os.path.join(HERE, 'final.json')
    prev = json.load(open(fpath, encoding='utf-8')) if os.path.exists(fpath) else {}
    man = {}
    for v in villes():
        cle = choix.get(v['id'])
        if isinstance(cle, dict):  # fichier Commons choisi à la main : {"fichier": "Nom.jpg"}
            j = q_api(COMMONS, action='query', titles='File:' + cle['fichier'])
            c = next((to_cand(pg, 'man') for pg in (j.get('query') or {}).get('pages') or []), None)
            if c: c['thumb'] = c['thumb'] or c['raw']
        else:
            c = next((x for x in allc.get(v['id'], []) if x['cle'] == cle), None)
        if not c: print('SANS CHOIX', v['id']); continue
        fn = 'photos/%s.jpg' % v['id']; dest = os.path.join(ROOT, fn)
        if not (os.path.exists(dest) and prev.get(v['id'], {}).get('id') == c['id']):
            if c['src'] == 'U':
                u = c['raw'] + ('&' if '?' in c['raw'] else '?') + 'w=1600&q=85&fm=jpg'
            elif c['src'] == 'O':
                u = c['raw']
            else:
                u = re.sub(r'/\d+px-', '/1920px-', c['thumb'].split('?')[0]) if re.search(r'/\d+px-', c['thumb'] or '') else c['raw']
            try:
                img = Image.open(io.BytesIO(get(u).content)).convert('RGB'); img.thumbnail((1600, 1600))
            except Exception as e:
                print('ECHEC TELECHARGEMENT', v['id'], u, e, flush=True); continue
            time.sleep(1)
            img.save(dest, quality=84, optimize=True, progressive=True)
            time.sleep(0.3)
        man[v['id']] = {'id': c['id'], 'url': fn, 'page': c['page'], 'auteur': c['auteur'], 'licence': c['licence'],
                        'licence_url': c['licence_url'], 'origine': {'U': 'Unsplash', 'O': 'Flickr (via Openverse)'}.get(c['src'], 'Wikimedia Commons')}
        print(v['id'], cle, flush=True)
    json.dump(man, open(fpath, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    js = '/* Photos du questionnaire Europe (%d). Généré par outils/europe/photos_europe.py */\nwindow.QE_PHOTOS = %s;\n' % (
        len(man), json.dumps(man, ensure_ascii=False, indent=0).replace('<', '\\u003c'))
    open(os.path.join(ROOT, 'photos-europe.js'), 'w', encoding='utf-8').write(js)
    print('Photos :', len(man))


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'candidats'
    if cmd == 'candidats': candidats(set(sys.argv[2].split(',')) if len(sys.argv) > 2 and sys.argv[2] else None)
    elif cmd == 'final': final()
