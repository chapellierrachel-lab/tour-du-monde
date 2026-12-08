#!/usr/bin/env python3
"""Construit la base de données du Questionnaire 1 à partir des fichiers items_*.txt.

Règle d'or : les identifiants Q1-xxxx sont attribués UNE SEULE FOIS et conservés
dans ids.lock.json. Une proposition existante garde toujours son identifiant ;
une nouvelle proposition reçoit le numéro suivant ; l'ordre d'affichage existant
est conservé et les nouvelles propositions sont ajoutées à la fin.
"""
import json, random, re, sys, os, csv, io, datetime

import argparse
_ap = argparse.ArgumentParser()
_ap.add_argument('out', nargs='?')
_ap.add_argument('--q', default='Q1')                 # identifiant du questionnaire
_ap.add_argument('--prefix', default='Q1-')           # préfixe des identifiants permanents
_ap.add_argument('--src', default=None)              # dossier des fichiers *.txt
_ap.add_argument('--glob', default='items_')         # préfixe des fichiers sources
_ap.add_argument('--base', default='base-q1')        # nom des exports
_ap.add_argument('--js', default='data.js')
_ap.add_argument('--var', default='Q1_DB')
_ap.add_argument('--titre', default="Découverte mondiale à l'aveugle")
_ap.add_argument('--lock', default='ids.lock.json')
ARGS = _ap.parse_args()
HERE = os.path.abspath(ARGS.src) if ARGS.src else os.path.dirname(os.path.abspath(__file__))
OUT = ARGS.out or os.path.join(HERE, '..', 'app')
VERSION_DB = '1.0.0'

PAYS = {
 'IT':('Italie','Europe'),'VA':('Vatican','Europe'),'GR':('Grèce','Europe'),'CH':('Suisse','Europe'),
 'AT':('Autriche','Europe'),'CZ':('République tchèque','Europe'),'HU':('Hongrie','Europe'),'SI':('Slovénie','Europe'),
 'HR':('Croatie','Europe'),'ME':('Monténégro','Europe'),'AL':('Albanie','Europe'),'BA':('Bosnie-Herzégovine','Europe'),
 'BG':('Bulgarie','Europe'),'MK':('Macédoine du Nord','Europe'),'RO':('Roumanie','Europe'),'SK':('Slovaquie','Europe'),
 'RS':('Serbie','Europe'),'NO':('Norvège','Europe'),'IS':('Islande','Europe'),'SE':('Suède','Europe'),
 'PT':('Portugal (Açores)','Europe'),'MT':('Malte','Europe'),'TR':('Turquie','Europe / Asie'),'GE':('Géorgie','Caucase'),
 'AM':('Arménie','Caucase'),'RU':('Russie','Europe / Asie'),
 'JO':('Jordanie','Moyen-Orient'),'OM':('Oman','Moyen-Orient'),'AE':('Émirats arabes unis','Moyen-Orient'),
 'QA':('Qatar','Moyen-Orient'),'SA':('Arabie saoudite','Moyen-Orient'),
 'EG':('Égypte','Afrique'),'MA':('Maroc','Afrique'),'TN':('Tunisie','Afrique'),'KE':('Kenya','Afrique'),
 'TZ':('Tanzanie','Afrique'),'NA':('Namibie','Afrique'),'BW':('Botswana','Afrique'),'ZA':('Afrique du Sud','Afrique'),
 'ZW':('Zimbabwe','Afrique'),'ZM':('Zambie','Afrique'),'RW':('Rwanda','Afrique'),'UG':('Ouganda','Afrique'),
 'ET':('Éthiopie','Afrique'),'MG':('Madagascar','Océan Indien'),'RE':('La Réunion (France)','Océan Indien'),
 'MU':('Maurice','Océan Indien'),'SC':('Seychelles','Océan Indien'),'MV':('Maldives','Océan Indien'),
 'CN':('Chine','Asie'),'JP':('Japon','Asie'),'KR':('Corée du Sud','Asie'),'TW':('Taïwan','Asie'),
 'TH':('Thaïlande','Asie'),'KH':('Cambodge','Asie'),'VN':('Vietnam','Asie'),'LA':('Laos','Asie'),
 'MY':('Malaisie','Asie'),'SG':('Singapour','Asie'),'ID':('Indonésie','Asie'),'PH':('Philippines','Asie'),
 'IN':('Inde','Asie'),'LK':('Sri Lanka','Asie'),'NP':('Népal','Asie'),'BT':('Bhoutan','Asie'),
 'MN':('Mongolie','Asie'),'UZ':('Ouzbékistan','Asie'),'KZ':('Kazakhstan','Asie'),'KG':('Kirghizistan','Asie'),
 'US':('États-Unis','Amérique du Nord'),'CA':('Canada','Amérique du Nord'),'MX':('Mexique','Amérique du Nord'),
 'CR':('Costa Rica','Amérique centrale'),'PA':('Panama','Amérique centrale'),'GT':('Guatemala','Amérique centrale'),
 'BZ':('Belize','Amérique centrale'),'CU':('Cuba','Caraïbes'),
 'PE':('Pérou','Amérique du Sud'),'BO':('Bolivie','Amérique du Sud'),'CL':('Chili','Amérique du Sud'),
 'AR':('Argentine','Amérique du Sud'),'BR':('Brésil','Amérique du Sud'),'CO':('Colombie','Amérique du Sud'),
 'EC':('Équateur','Amérique du Sud'),'UY':('Uruguay','Amérique du Sud'),'MC':('Monaco','Europe'),'SN':('Sénégal','Afrique'),
}

CATEGORIES = {
 'VILLE':'Grandes villes','MONU':'Monuments','ARCH':'Sites archéologiques et civilisations','RELI':'Temples, églises et lieux sacrés',
 'PALA':'Palais et châteaux','MUSE':'Musées et œuvres d\'art','BIBL':'Bibliothèques et librairies','MONT':'Montagnes',
 'EAU':'Lacs, fjords et rivières','CASC':'Cascades','DESE':'Déserts','VOLC':'Volcans et géothermie','GROT':'Grottes, canyons et gorges',
 'GLAC':'Glaciers et grand froid','PLAG':'Plages et îles','FORE':'Forêts tropicales et jungles','FAUN':'Animaux sauvages et safaris',
 'MARI':'Rencontres marines','BATE':'Excursions en bateau','GAST':'Gastronomie','CUIS':'Cours de cuisine','MARC':'Marchés',
 'ARTI':'Artisanat, savoir-faire et rencontres','PARC':'Parcs d\'attractions','SPEC':'Spectacles et expériences immersives',
 'FEST':'Festivals et événements','AUTO':'Automobile et Formule 1','THER':'Thermes, bains et détente','TRAI':'Trains et voyages mythiques',
 'HEBE':'Hébergements insolites','ASTR':'Ciel nocturne et astronomie','PAYS':'Paysages et campagnes',
}

# Expériences réalisables dans plusieurs destinations (section 8). Listes indicatives, à vérifier.
EXPERIENCES = {
 'voie_lactee':('Observer la Voie lactée',['Maroc','Oman','Jordanie','Namibie','Chili','Argentine','Bolivie','États-Unis','Arabie saoudite','Égypte','Mongolie']),
 'aurores':('Observer des aurores boréales',['Norvège','Islande','Suède','Canada','États-Unis (Alaska)']),
 'baleines':('Observer des baleines',['Islande','Norvège','Canada','Afrique du Sud','Mexique','Açores','Argentine','Sri Lanka','États-Unis']),
 'requins_baleines':('Nager avec des requins-baleines',['Mexique','Philippines','Tanzanie','Madagascar','Maldives','Thaïlande','Indonésie','Djibouti']),
 'plongee_recifs':('Nager au-dessus des récifs coralliens',['Égypte','Maldives','Indonésie','Malaisie','Thaïlande','Belize','Philippines','Seychelles','Maurice','La Réunion']),
 'tortues':('Observer ou nager avec des tortues marines',['Oman','Costa Rica','Indonésie','Malaisie','Seychelles','Maldives','Mexique','La Réunion']),
 'dauphins':('Observer des dauphins',['Oman','Maurice','Brésil','Açores','Égypte','Nouvelle-Zélande (exclue)']),
 'safari':('Safari et grande faune',['Kenya','Tanzanie','Botswana','Afrique du Sud','Namibie','Ouganda','Zambie','Zimbabwe','Inde','Népal','Sri Lanka','Brésil (Pantanal)','États-Unis']),
 'primates':('Rencontrer de grands singes et lémuriens',['Rwanda','Ouganda','Malaisie','Indonésie','Madagascar']),
 'pandas':('Voir des pandas géants',['Chine']),
 'bibliotheques':('Découvrir des bibliothèques exceptionnelles',['Italie','Vatican','Autriche','Suisse','République tchèque','Égypte','Qatar','Chine','Corée du Sud','États-Unis','Mexique','Brésil','Arménie','Maroc']),
 'librairies':('Découvrir des librairies spectaculaires',['Argentine','Roumanie','Chine','Japon','Portugal (Porto, hors périmètre)']),
 'automobile':('Découvrir l\'univers automobile',['Italie','Japon','États-Unis','Cuba','Émirats arabes unis']),
 'f1':('Vivre l\'univers de la Formule 1 (circuits, musées, simulateurs)',['Italie','Émirats arabes unis','Japon','Singapour','États-Unis','Hongrie','Canada','Brésil','Monaco']),
 'route_mythique':('Parcourir une route mythique',['États-Unis','Norvège','Roumanie','Autriche','Canada','Vietnam','Islande']),
 'cours_cuisine':('Apprendre la cuisine locale',['Italie','Thaïlande','Japon','Chine','Inde','Maroc','Mexique','Vietnam','Grèce','Géorgie','Pérou','La Réunion','et beaucoup d\'autres']),
 'cuisine_rue':('Goûter la cuisine de rue',['Thaïlande','Vietnam','Singapour','Malaisie','Taïwan','Mexique','Japon','Corée du Sud','Égypte','Inde']),
 'barbecue':('Découvrir les grandes traditions du barbecue',['États-Unis (Texas)','Argentine','Afrique du Sud','Corée du Sud','Brésil']),
 'fabrication_fromage':('Voir fabriquer des fromages traditionnels',['Italie','Suisse','Grèce']),
 'marche_epices':('Explorer un marché aux épices',['Maroc','Inde','Tanzanie (Zanzibar)','Émirats arabes unis','Turquie','Sri Lanka','Égypte']),
 'marche_nuit':('Flâner dans un marché de nuit',['Taïwan','Thaïlande','Maroc','Malaisie','Chine']),
 'marche_noel':('Vivre l\'ambiance de Noël',['États-Unis (New York)','Autriche','République tchèque','Hongrie','Suisse','Canada']),
 'thermes':('Se détendre dans des eaux thermales',['Hongrie','Islande','Japon','Italie','Turquie','Açores','Costa Rica','Géorgie','Slovénie']),
 'hammam':('Vivre un hammam traditionnel',['Turquie','Maroc','Tunisie','Égypte']),
 'nuit_desert':('Dormir ou rouler dans le désert',['Maroc','Jordanie','Oman','Égypte','Émirats arabes unis','Inde','Mongolie','Namibie']),
 'montgolfiere':('Survoler des paysages en montgolfière',['Turquie','Égypte','Myanmar','Kenya','Tanzanie','États-Unis']),
 'train_panoramique':('Voyager à bord d\'un train panoramique',['Suisse','Norvège','Canada','Inde','Sri Lanka','Mexique','Italie','Pérou']),
 'train_mythique':('Faire un très long voyage en train',['Russie','Chine','Mongolie','Canada','États-Unis']),
 'parc_attractions':('Passer une journée dans un grand parc d\'attractions',['États-Unis','Japon','Chine','Émirats arabes unis','Corée du Sud','Italie','Mexique']),
 'opera':('Assister à un opéra ou un concert dans une salle mythique',['Italie','Autriche','République tchèque','Hongrie']),
 'carnaval':('Vivre un grand carnaval',['Brésil','Italie','États-Unis','Canada']),
 'festival_lanternes':('Assister à une fête des lanternes',['Thaïlande','Taïwan','Chine','Vietnam','Corée du Sud']),
 'cerisiers':('Voir les cerisiers en fleurs',['Japon','Corée du Sud','Chine','Taïwan']),
 'feuillage_automne':('Admirer les couleurs d\'automne',['Japon','Canada','États-Unis','Corée du Sud']),
 'rizieres':('Découvrir des rizières en terrasses',['Indonésie','Philippines','Vietnam','Chine']),
 'karst_bateau':('Naviguer entre des pics karstiques',['Vietnam','Chine','Thaïlande']),
 'croisiere_fjord':('Naviguer dans des fjords',['Norvège','Oman','Chili','Islande']),
 'glacier':('Approcher un glacier',['Islande','Suisse','Argentine','Chili','Canada','États-Unis (Alaska)','Norvège']),
 'volcan':('Monter au bord d\'un cratère',['Italie','Indonésie','Islande','La Réunion','Équateur','Guatemala','Costa Rica']),
 'volcan_actif':('Observer un volcan actif',['Italie','Islande','Indonésie','La Réunion','États-Unis (Hawaï)','Guatemala']),
 'plage_tropicale':('Se baigner sur une plage de rêve',['Grèce','Seychelles','Maldives','Maurice','Tanzanie (Zanzibar)','Thaïlande','Philippines','Indonésie','Mexique','Brésil','Panama']),
 'ile_tropicale':('Explorer des îles tropicales en bateau',['Thaïlande','Philippines','Maldives','Panama','Maurice','Indonésie','Belize']),
 'cenote':('Se baigner dans un cénote',['Mexique']),
 'kayak':('Faire du kayak ou du rafting',['Slovénie','Monténégro','Canada','Chili','Macédoine du Nord','Thaïlande']),
 'randonnee_montagne':('Faire une randonnée spectaculaire',['Suisse','Italie','Norvège','Népal','Pérou','Chili','Argentine','Afrique du Sud','La Réunion','Chine','Madagascar']),
 'chiens_traineau':('Conduire un traîneau à chiens',['Norvège','Suède','Canada','Islande']),
 'equitation_ranch':('Vivre la vie de ranch à cheval',['États-Unis','Argentine','Mongolie','Canada']),
 'hebergement_insolite':('Dormir dans un hébergement insolite',['Suède','Canada','Kenya','Japon','Mongolie','Maldives','Jordanie','Turquie']),
 'chateau_conte':('Visiter un château de conte de fées',['Roumanie','Suisse','Allemagne (hors périmètre)','Autriche']),
 'parapente':('Voler en parapente',['Turquie','Suisse','Népal','Colombie']),
 'tyrolienne':('Survoler la forêt en tyrolienne',['Costa Rica','Laos','Thaïlande','Mexique']),
 'velo':('Faire du vélo dans de beaux paysages',['Taïwan','Pays-Bas (hors périmètre)','Japon','Vietnam','Italie','Autriche']),
}

# Propositions pour lesquelles l'image principale de l'article Wikipédia est trop générique :
# on cherche d'abord directement sur Wikimedia Commons avec la requête précise.
COMMONS_FIRST_WIKI = set('''Aurora|Killer whale|Humpback whale|Dog sled|Glacier cave|Pasta|Gelato|Fondue|Sailing|Swiss chocolate|Christmas market|Viennese café|Turkish bath|Turkish breakfast|Greek salad|Khachapuri|Georgian wine|Bubble tent|Milky Way|Green sea turtle|Desert safari|Felucca|Nile cruise|Hot air balloon|Koshari|Tajine|Desert camp|Moroccan spice market|Maasai people|Himba people|Meerkat|Braai|Zanzibar spice farm|Dolphin|Overwater bungalow|Manta ray|Sandbank|Cherry blossom|Onsen|Ryokan|Sushi|Ramen|Geisha|Sumo|Korean barbecue|Thai cuisine|Pad thai|Muay Thai|Phở|Alms giving|Hawker centre|Batik|Whale shark|Indian spices|Indian cuisine|Yurt|Golden eagle|Plov|Peking duck|Xiaolongbao|Sichuan cuisine|Chinese tea|Lantern Festival|Neapolitan pizza|Mozzarella|Parmigiano-Reggiano|Texas barbecue|Rodeo|Ranch|Muscle car|Brown bear|American bison|West Indian manatee|Maple syrup|Cenote|Mexican cuisine|Taco|Gray whale|Lucha libre|Sloth|Zip-line|Red-eyed tree frog|Ceviche|Amazon rainforest|Tango|Asado|Gaucho|Antarctica|Colombian coffee|Atlantic puffin|Japanese tea ceremony|Holi|Broadway theatre|Ruin bar|Sri Lankan elephant|Tea production in Sri Lanka|Svalbard|Lofoten|Ladakh|Yukon|Tadoussac|Churchill, Manitoba|Kamchatka|Pantanal|Galápagos Islands|Jeju Island|Mekong Delta|Varanasi|Montreal|Havana|Chongqing|New Orleans|Quito|Sa Pa|Tbilisi|Valparaíso|Matera|Ushuaia|Stone Town|Fes el Bali|Chefchaouen|Hội An|Essaouira|Lake Baikal|Oia|Mykonos|Hvar|Hallstatt|Lake Como|Amalfi Coast|Cinque Terre|Dubrovnik|Berat|Ksamil|Sveti Stefan|Bay of Kotor|Lake Ohrid|Danube Delta|Cappadocia|Bosphorus|Dead Sea|Musandam|Wadi Shab|Dubai Creek|Mos Espa|Nungwi|Mafia Island|Skeleton Coast|Okavango Delta|Chobe National Park|Hermanus|Cape Winelands|Nosy Be|Le Morne Brabant|Dolomites|Mount Etna|Kenroku-en|Arashiyama|Dotonbori|Shirakawa-go|Nara Park|Lake Nakuru|Amboseli National Park|Serengeti|Etosha National Park|Kruger National Park|Ranthambore National Park|Chitwan National Park|Thar Desert|Kerala backwaters|Indian spices|Song-Kul|Kolsai Lakes|Gobi Desert|Naadam|Wahiba Sands|Wadi Rum|Erg Chebbi|White Desert|Ras Mohammed National Park|Raja Ampat Islands|Gili Islands|Koh Tao|Sipadan|El Nido, Palawan|Phi Phi Islands|Phang Nga Bay|Ha Long Bay|Tam Cốc|Hà Giang Loop|Vang Vieng|Cameron Highlands|George Town, Penang|Tegallalang|Kecak|Yi Peng|Songkran (Thailand)|Day of the Dead|Mardi Gras in New Orleans|Rio Carnival|Quebec Winter Carnival|Carnival of Venice|Harbin International Ice and Snow Sculpture Festival|Sapporo Snow Festival|Pingxi Sky Lantern Festival|Florida Keys|Everglades National Park|Yellowstone National Park|Death Valley National Park|Route 66|Glacier Bay National Park and Preserve|Icefields Parkway|Rocky Mountaineer|Pacific Rim National Park Reserve|Bay of Fundy|Old Quebec|Monteverde Cloud Forest Reserve|Tortuguero National Park|Manuel Antonio National Park|San Blas Islands|Lake Atitlán|Antigua Guatemala|Belize Barrier Reef|Viñales Valley|Trinidad, Cuba|Lake Titicaca|Sacred Valley|Colca Canyon|Atacama Desert|Chilean wine|Quebrada de Humahuaca|Amazon River|Bonito, Mato Grosso do Sul|Cartagena, Colombia|Cocora Valley|Guatapé|Tayrona National Natural Park|Fernando de Noronha|Lençóis Maranhenses National Park|Torres del Paine National Park|Ladakh|Annapurna Massif|Bohemian Switzerland|Soča|Furnas|Pico Island|Sete Cidades|Tbilisi|Ushguli|Lauterbrunnen|Grand Canal (Venice)|Val d'Orcia|Mount Vesuvius|Fagradalsfjall|Jökulsárlón|Diamond Beach|Reynisfjara|Silfra|Landmannalaugar|Abisko National Park|Gamla stan|Seven Rila Lakes|High Tatras|Baščaršija|Tara River Canyon|Matka Canyon|Transfăgărășan|Painted churches of northern Moldavia|Sedlec Ossuary|Christmas market|Vienna State Opera|Grossglockner High Alpine Road|Eisriesenwelt|Oslo Opera House|Bryggen|Trolltunga|Preikestolen|Geirangerfjord|Kirkjufell|Ölüdeniz|Whirling dervishes|Victoria Harbour|The Bund|Jiuzhaigou|Huangshan|Yellow Mountain|Li River|Longji Rice Terraces|Zhangye National Geopark|Giant panda|Mutianyu|Jinshanling|Jiufen|Sun Moon Lake|Shilin Night Market|Taroko National Park|Gwangjang Market|Bukchon Hanok Village|Gamcheon Culture Village|Damnoen Saduak floating market|Railay Beach|Elephant Nature Park|Tonlé Sap|Phong Nha-Kẻ Bàng National Park|Bornean orangutan|Kawasan Falls|Banaue Rice Terraces|Jaisalmer|Golden Temple|Hampi|Nine Arch Bridge|Galle Fort|Bhaktapur Durbar Square|Charyn Canyon|Itchan Kala|Po-i-Kalyan|Tsutaya Books|Toyota Automobile Museum|Universal Orlando|Walt Disney World|Miami Beach, Florida|Las Vegas Strip|Times Square|Central Park|New York Public Library Main Branch|Library of Congress|Metropolitan Museum of Art|San Antonio River Walk|Space Center Houston|Kennedy Space Center|Kīlauea|Na Pali Coast State Wilderness Park|Mauna Kea Observatories|Denali|Old Faithful|Bryce Canyon National Park|Zion National Park|Arches National Park|Grand Canyon|Monument Valley|Antelope Canyon|Horseshoe Bend (Arizona)|Moraine Lake|Lake Louise|Montreal|Notre-Dame Basilica (Montreal)|CN Tower|Horseshoe Falls|Isla Holbox|Copper Canyon|Xcaret Park|Guanajuato|Monarch Butterfly Biosphere Reserve|Mexican cuisine|Arenal Volcano|Panama Canal|Tikal|Great Blue Hole|Salar de Uyuni|Laguna Colorada|Mi Teleférico|Uyuni train cemetery|Paranal Observatory|El Tatio|Moai|Marble Caves|Iguazu Falls|Perito Moreno Glacier|Mount Fitz Roy|Sugarloaf Mountain|Escadaria Selarón|Caño Cristales|Galápagos tortoise|Blue-footed booby|Cotopaxi|Middle of the World City|Rainbow Mountain (Peru)|Huacachina|Nazca Lines|Inca Trail to Machu Picchu|NamibRand Nature Reserve|Makgadikgadi Pan|Boulders Beach|Cape of Good Hope|Blyde River Canyon|Drakensberg|Devil's Pool|Volcanoes National Park|Murchison Falls National Park|Avenue of the Baobabs|Tsingy de Bemaraha National Park|Ring-tailed lemur|Andasibe-Mantadia National Park|Isalo National Park|Cirque de Mafate|Cirque de Cilaos|Trou de Fer|L'Ermitage-les-Bains|Réunion creole cuisine|Plaine des Sables|Chamarel|Île aux Cerfs|Anse Source d'Argent|Aldabra giant tortoise|Vallée de Mai|Saint Catherine's Monastery|Tomb of Seti I|Edge of the World (Saudi Arabia)|Elephant Rock|Maraya (building)|Hegra (Mada'in Salih)|Jebel Shams|Wadi Mujib|Ad Deir|Lake Hévíz|Széchenyi thermal bath|Hungarian Parliament Building'''.split('|'))
# Remarque : la liste ci-dessus est volontairement large. Pour ces propositions, la photo est cherchée
# d'abord sur Commons avec une requête descriptive ; l'image principale de l'article Wikipédia
# sert alors de secours. Pour les autres (monuments très identifiés), c'est l'inverse.


def parse():
    rows = []
    for fn in sorted(os.listdir(HERE)):
        if not (fn.startswith(ARGS.glob) and fn.endswith('.txt')):
            continue
        for ln, line in enumerate(open(os.path.join(HERE, fn), encoding='utf-8'), 1):
            line = line.rstrip('\n')
            if not line.strip() or line.lstrip().startswith('#'):
                continue
            f = [x.strip() for x in line.split('|')]
            f += [''] * (13 - len(f))
            if len(f) > 13:
                raise SystemExit(f'{fn}:{ln}: trop de champs')
            cc, wiki, q, nom, reg, ville, lat, lon, cat, sec, exp, leg, contr = f[:13]
            if cc not in PAYS: raise SystemExit(f'{fn}:{ln}: pays inconnu {cc}')
            if cat not in CATEGORIES: raise SystemExit(f'{fn}:{ln}: catégorie inconnue {cat}')
            secs = [s for s in sec.split(',') if s]
            for s in secs:
                if s not in CATEGORIES: raise SystemExit(f'{fn}:{ln}: catégorie secondaire inconnue {s}')
            if exp and exp not in EXPERIENCES: raise SystemExit(f'{fn}:{ln}: expérience inconnue {exp}')
            rows.append(dict(cc=cc, wiki=None if wiki in ('', '-') else wiki, q=q, nom=nom,
                             region=None if reg in ('', '-') else reg, ville=None if ville in ('', '-') else ville,
                             lat=float(lat), lon=float(lon), cat=cat, sec=secs, exp=exp or None,
                             legende=leg or None, contraintes=contr or None, src=fn))
    return rows


def key(r):
    # clé stable d'une proposition (sert à conserver l'identifiant)
    return r['cc'] + '|' + (r['wiki'] or '') + '|' + r['q']


def order_mix(items, seed=20270701):
    """Ordre d'affichage mélangé : jamais deux fois de suite la même catégorie ni le même continent,
    même pays au plus une fois sur 12 photos (dans la mesure du possible)."""
    rnd = random.Random(seed)
    uniform = len(set(i['cat'] for i in items)) == 1
    pool = items[:]
    rnd.shuffle(pool)
    out = []
    while pool:
        best = None
        for relax in range(4):
            cands = []
            for it in pool:
                if out:
                    last = out[-1]
                    if relax < 3 and not uniform and it['cat'] == last['cat']: continue
                    if relax < 2 and PAYS[it['cc']][1] == PAYS[last['cc']][1]: continue
                    if relax < 1 and any(o['cc'] == it['cc'] for o in out[-12:]): continue
                    if relax < 2 and not uniform and any(o['cat'] == it['cat'] for o in out[-3:]): continue
                cands.append(it)
            if cands:
                # privilégier les pays très représentés pour ne pas les retrouver tous à la fin
                cands.sort(key=lambda x: -sum(1 for p in pool if p['cc'] == x['cc']))
                best = cands[min(len(cands) - 1, int(rnd.random() ** 2 * min(6, len(cands))))]
                break
        if best is None:
            best = pool[0]
        pool.remove(best)
        out.append(best)
    return out


def main():
    rows = parse()
    # doublons
    seen = {}
    for r in rows:
        k = key(r)
        if k in seen: raise SystemExit('Doublon : ' + k)
        seen[k] = r
        if r['wiki'] and sum(1 for x in rows if x['wiki'] == r['wiki']) > 1:
            raise SystemExit('Article Wikipédia utilisé deux fois : ' + r['wiki'])
    lockf = os.path.join(HERE, ARGS.lock)
    lock = json.load(open(lockf, encoding='utf-8')) if os.path.exists(lockf) else {'ids': {}, 'ordre': []}
    nxt = max([int(v[len(ARGS.prefix):]) for v in lock['ids'].values()] + [0]) + 1
    new = []
    for r in rows:
        k = key(r)
        if k not in lock['ids']:
            lock['ids'][k] = ARGS.prefix + '%04d' % nxt; nxt += 1
            new.append(r)
        r['id'] = lock['ids'][k]
    byid = {r['id']: r for r in rows}
    retired = [i for i in lock['ordre'] if i not in byid]
    if retired:
        print('ATTENTION : identifiants retirés de la base (conservés comme retirés) :', retired)
    if new:
        lock['ordre'] += [r['id'] for r in order_mix(new)]
    lock.setdefault('retires', [])
    for i in retired:
        if i not in lock['retires']: lock['retires'].append(i)
    json.dump(lock, open(lockf, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    ordre = [i for i in lock['ordre'] if i in byid]
    n_series = max(1, round(len(ordre) / 50))
    items = []
    for pos, iid in enumerate(ordre, 1):
        r = byid[iid]
        pays, cont = PAYS[r['cc']]
        exp = r['exp']
        commons_first = bool(r['legende']) or (r['wiki'] in COMMONS_FIRST_WIKI) or not r['wiki']
        items.append({
            'id': iid,
            'num': pos,                         # numéro de photo affiché (001, 002…)
            'serie': (pos - 1) * n_series // len(ordre) + 1,
            'nom': r['nom'],
            'pays': pays, 'code_pays': r['cc'], 'continent': cont,
            'region': r['region'], 'ville': r['ville'],
            'coord': [r['lat'], r['lon']], 'coord_precision': 'approximative',
            'categorie': r['cat'], 'categorie_label': CATEGORIES[r['cat']],
            'categories_secondaires': r['sec'],
            'type': 'experience' if r['legende'] else 'lieu',
            'legende': r['legende'],
            'unicite': 'substituable' if exp else 'unique',
            'experience': exp,
            'experience_label': EXPERIENCES[exp][0] if exp else None,
            'destinations_similaires': [d for d in (EXPERIENCES[exp][1] if exp else []) if d != pays],
            'contraintes': r['contraintes'],
            'saison': None,
            'source_doc': ('https://en.wikipedia.org/wiki/' + r['wiki'].replace(' ', '_')) if r['wiki'] else None,
            'photo_recherche': {'wiki': r['wiki'], 'commons': r['q'], 'priorite': 'commons' if commons_first else 'wiki'},
        })
    meta = {
        'projet': 'TDM-FAMILLE-2027', 'questionnaire': ARGS.q, 'titre': ARGS.titre,
        'version_base': VERSION_DB, 'genere_le': datetime.date.today().isoformat(),
        'nb_propositions': len(items), 'nb_series': n_series,
        'participants': [{'id': 'P1', 'nom': 'Rachel'}, {'id': 'P2', 'nom': 'Cédric'}, {'id': 'P3', 'nom': 'Angelina'}, {'id': 'P4', 'nom': 'Matthew'}],
        'echelle': {'0': 'Pas du tout', '1': 'Un peu', '2': 'Beaucoup', '3': 'À la folie'},
        'categories': CATEGORIES,
        'experiences': {k: {'label': v[0], 'destinations': v[1]} for k, v in EXPERIENCES.items()},
        'avertissement': 'Saisons, contraintes et listes de destinations similaires sont indicatives et non vérifiées : à actualiser lors de la planification réelle. Coordonnées approximatives.',
    }
    db = {'meta': meta, 'items': items}
    os.makedirs(OUT, exist_ok=True)
    js = 'window.' + ARGS.var + ' = ' + json.dumps(db, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c') + ';\n'
    open(os.path.join(OUT, ARGS.js), 'w', encoding='utf-8').write(js)
    json.dump(db, open(os.path.join(OUT, ARGS.base + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    # CSV de la base
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=';')
    cols = ['id', 'num', 'serie', 'nom', 'pays', 'continent', 'region', 'ville', 'lat', 'lon', 'categorie', 'categories_secondaires', 'type', 'legende', 'unicite', 'experience', 'destinations_similaires', 'contraintes', 'source_doc', 'recherche_wiki', 'recherche_commons']
    w.writerow(cols)
    for it in items:
        w.writerow([it['id'], it['num'], it['serie'], it['nom'], it['pays'], it['continent'], it['region'] or '', it['ville'] or '', it['coord'][0], it['coord'][1], it['categorie_label'], ', '.join(CATEGORIES[c] for c in it['categories_secondaires']), it['type'], it['legende'] or '', it['unicite'], it['experience_label'] or '', ', '.join(it['destinations_similaires']), it['contraintes'] or '', it['source_doc'] or '', it['photo_recherche']['wiki'] or '', it['photo_recherche']['commons']])
    open(os.path.join(OUT, ARGS.base + '.csv'), 'w', encoding='utf-8-sig').write(buf.getvalue())
    # stats
    from collections import Counter
    print('Propositions :', len(items), '| nouvelles :', len(new), '| séries :', items[-1]['serie'])
    print('Pays :', len(set(i['pays'] for i in items)))
    print('Catégories :', Counter(i['categorie'] for i in items).most_common())
    print('Continents :', Counter(i['continent'] for i in items).most_common())
    # vérif ordre
    same_cat = sum(1 for a, b in zip(items, items[1:]) if a['categorie'] == b['categorie'])
    same_cont = sum(1 for a, b in zip(items, items[1:]) if a['continent'] == b['continent'])
    print('Paires consécutives même catégorie :', same_cat, '| même continent :', same_cont)

if __name__ == '__main__':
    main()
