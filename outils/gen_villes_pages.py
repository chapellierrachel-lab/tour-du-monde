# Régénère villes.html et tableau-de-bord-villes.html à partir des pages du questionnaire principal.
import os, re
D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V = re.search(r'\?v=([0-9a-z]+)', open(os.path.join(D, 'index.html'), encoding='utf-8').read()).group(1)
def swap(s):
    return s.replace('<script src="config.js?v=%s"></script>\n<script src="data.js?v=%s"></script>\n<script src="photos.js?v=%s"></script>' % (V, V, V),
                     "<script>window.TDM_Q = 'QV';</script>\n<script src=\"config.js?v=%s\"></script>\n<script src=\"data-villes.js?v=%s\"></script>\n<script src=\"photos-villes.js?v=%s\"></script>" % (V, V, V))
s = open(os.path.join(D, 'index.html'), encoding='utf-8').read()
s = s.replace('<title>Notre tour du monde</title>', '<title>Grandes villes et monuments — Notre tour du monde</title>')
s = s.replace("<p class=\"howto\">Des centaines de photos du monde entier, sans le nom des lieux. Pour chacune, dis simplement si elle t'attire. Tes réponses sont enregistrées automatiquement sur ce téléphone.</p>", "<p class=\"howto\"><b>Grandes villes et monuments.</b> Environ 200 villes et monuments célèbres, sans leur nom. Pour chacun, dis simplement s’il te donne envie. Tes réponses sont enregistrées automatiquement sur ce téléphone.</p>")
s = s.replace('<a class="link" href="villes.html">Questionnaire « Grandes villes et monuments » →</a><br>', '<a class="link" href="index.html">← Questionnaire « Découverte du monde »</a><br>')
s = swap(s)
assert "TDM_Q = 'QV'" in s and 'index.html">←' in s and 'Grandes villes et monuments.</b>' in s
open(os.path.join(D, 'villes.html'), 'w', encoding='utf-8').write(s)
d = open(os.path.join(D, 'tableau-de-bord.html'), encoding='utf-8').read()
d = d.replace('<title>Tableau de bord — Tour du monde</title>', '<title>Tableau de bord villes et monuments — Tour du monde</title>').replace('<h1>Tableau de bord — Questionnaire 1</h1>', '<h1>Tableau de bord — Grandes villes et monuments</h1>')
d = d.replace('<a href="tableau-de-bord-villes.html" style="color:#ffd9c9">Tableau de bord des grandes villes et monuments →</a>', '<a href="tableau-de-bord.html" style="color:#ffd9c9">← Tableau de bord « Découverte du monde »</a>')
d = swap(d)
assert "TDM_Q = 'QV'" in d and 'tableau-de-bord.html" style' in d
open(os.path.join(D, 'tableau-de-bord-villes.html'), 'w', encoding='utf-8').write(d)
print('pages villes régénérées')

# Questionnaire 3 : monuments des grandes villes (QM)
def swapm(s):
    return s.replace('<script src="config.js?v=%s"></script>\n<script src="data.js?v=%s"></script>\n<script src="photos.js?v=%s"></script>' % (V, V, V),
                     "<script>window.TDM_Q = 'QM';</script>\n<script src=\"config.js?v=%s\"></script>\n<script src=\"data-monuments.js?v=%s\"></script>\n<script src=\"photos-monuments.js?v=%s\"></script>" % (V, V, V))
s = open(os.path.join(D, 'index.html'), encoding='utf-8').read()
s = s.replace('<title>Notre tour du monde</title>', '<title>Monuments des grandes villes — Notre tour du monde</title>')
s = s.replace("<p class=\"howto\">Des centaines de photos du monde entier, sans le nom des lieux. Pour chacune, dis simplement si elle t'attire. Tes réponses sont enregistrées automatiquement sur ce téléphone.</p>", "<p class=\"howto\"><b>Les monuments des grandes villes.</b> 152 monuments célèbres, un par grande ville, sans leur nom. Pour chacun, dis simplement s’il te donne envie. Tes réponses sont enregistrées automatiquement sur ce téléphone.</p>")
s = s.replace('<a class="link" href="villes.html">Questionnaire « Grandes villes et monuments » →</a><br><a class="link" href="monuments.html">Questionnaire « Monuments des grandes villes » →</a>', '<a class="link" href="index.html">← Questionnaire « Découverte du monde »</a><br><a class="link" href="villes.html">Questionnaire « Grandes villes et monuments » →</a>')
s = swapm(s)
assert "TDM_Q = 'QM'" in s and 'index.html">←' in s and 'monuments des grandes villes.</b>' in s
open(os.path.join(D, 'monuments.html'), 'w', encoding='utf-8').write(s)
d = open(os.path.join(D, 'tableau-de-bord.html'), encoding='utf-8').read()
d = d.replace('<title>Tableau de bord — Tour du monde</title>', '<title>Tableau de bord monuments — Tour du monde</title>').replace('<h1>Tableau de bord — Questionnaire 1</h1>', '<h1>Tableau de bord — Monuments des grandes villes</h1>')
d = d.replace('<a href="tableau-de-bord-villes.html" style="color:#ffd9c9">Tableau de bord des grandes villes et monuments →</a><br><a href="tableau-de-bord-monuments.html" style="color:#ffd9c9">Tableau de bord des monuments des grandes villes →</a>', '<a href="tableau-de-bord.html" style="color:#ffd9c9">← Tableau de bord « Découverte du monde »</a>')
d = swapm(d)
assert "TDM_Q = 'QM'" in d
open(os.path.join(D, 'tableau-de-bord-monuments.html'), 'w', encoding='utf-8').write(d)
print('pages monuments régénérées')
