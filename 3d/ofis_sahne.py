# Ajan Ofisi 3D sahnesi: ofisi, mobilyaları ve 6 ajan karakterini Blender'da kurar, GLB olarak dışa aktarır.
#   blender -b -P ofis_sahne.py -- <config.json> <cikti.glb> [onizleme.png]
# Karakter düğüm adları (three.js tarafı bunları arar):
#   ajan_<id> (istasyon kökü), bas_<id> (kafa), govde_<id> (gövde), omuz_sol_<id>/omuz_sag_<id>, dirsek_sol_<id>/dirsek_sag_<id>,
#   ekran_<id> (monitör yüzeyi), kupa_<id>, buhar_<id>. Malzemeler: gomlek_<id>, sac_<id>, ten_<id>, ekran_<id>.
import bpy, bmesh, json, math, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
CONFIG, CIKTI = argv[0], argv[1]
ONIZLEME = argv[2] if len(argv) > 2 else None
cfg = json.load(open(CONFIG, encoding='utf-8'))
AJAN = {a['id']: a for a in cfg['ajanlar']}

bpy.ops.wm.read_factory_settings(use_empty=True)
SAHNE = bpy.context.scene
KOL = SAHNE.collection

# ---------- yardımcılar ----------
def lin(c):
    c = int(c, 16) / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def rgb(h):
    h = h.lstrip('#'); return (lin(h[0:2]), lin(h[2:4]), lin(h[4:6]))

MATS = {}
def mat(ad, renk, puruz=0.75, metal=0.0, isik=None, isik_guc=0.0):
    if ad in MATS: return MATS[ad]
    m = bpy.data.materials.new(ad)
    try: m.use_nodes = True
    except Exception: pass
    b = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    b.inputs['Base Color'].default_value = (*rgb(renk), 1)
    b.inputs['Roughness'].default_value = puruz
    b.inputs['Metallic'].default_value = metal
    if isik:
        b.inputs['Emission Color'].default_value = (*rgb(isik), 1)
        b.inputs['Emission Strength'].default_value = isik_guc
    m.diffuse_color = (*rgb(renk), 1)
    MATS[ad] = m
    return m

DUNYA = {}  # boş düğümlerin dünya konumu (ebeveyn tersini hesaplamak için)
def bos(ad, konum, ebeveyn=None):
    o = bpy.data.objects.new(ad, None); KOL.objects.link(o)
    o.empty_display_size = 0.1; o.location = konum
    DUNYA[ad] = Vector(konum)
    if ebeveyn: bagla(o, ebeveyn)
    return o

def bagla(o, ebeveyn):
    o.parent = ebeveyn
    o.matrix_parent_inverse = Matrix.Translation(-DUNYA.get(ebeveyn.name, Vector((0, 0, 0))))

def son():
    return bpy.context.view_layer.objects.active

def bitir(o, ad, m, ebeveyn=None, yumusak=False, pah=0.0):
    o.name = ad
    if m: o.data.materials.append(m)
    if yumusak:
        for p in o.data.polygons: p.use_smooth = True
    if pah:
        md = o.modifiers.new('pah', 'BEVEL'); md.width = pah; md.segments = 2; md.limit_method = 'ANGLE'
    if ebeveyn: bagla(o, ebeveyn)
    return o

def kutu(ad, boyut, konum, m, ebeveyn=None, pah=0.0, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=konum, rotation=rot)
    o = son(); o.scale = boyut
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return bitir(o, ad, m, ebeveyn, pah=pah)

def silindir(ad, r, h, konum, m, ebeveyn=None, kenar=24, rot=(0, 0, 0), yumusak=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=kenar, radius=r, depth=h, location=konum, rotation=rot)
    return bitir(son(), ad, m, ebeveyn, yumusak=yumusak)

def kure(ad, r, konum, m, ebeveyn=None, olcek=(1, 1, 1), seg=24, halka=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=halka, radius=r, location=konum)
    o = son(); o.scale = olcek
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return bitir(o, ad, m, ebeveyn, yumusak=True)

def cubuk(ad, a, b, r, m, ebeveyn=None, kapsul=True, kenar=14):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=kenar, radius=r, depth=d.length, location=(a + b) / 2)
    o = son(); o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bitir(o, ad, m, ebeveyn, yumusak=True)
    if kapsul:
        kure(ad + '_u1', r, tuple(a), m, ebeveyn, seg=14, halka=8)
        kure(ad + '_u2', r, tuple(b), m, ebeveyn, seg=14, halka=8)
    return o

def torus(ad, R, r, konum, m, ebeveyn=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=konum, rotation=rot, major_segments=28, minor_segments=10)
    return bitir(son(), ad, m, ebeveyn, yumusak=True)

def kesik_kure(ad, r, konum, m, ebeveyn=None, kosul=None, olcek=(1, 1, 1)):
    o = kure(ad, r, konum, m, ebeveyn, olcek=olcek, seg=28, halka=16)
    bm = bmesh.new(); bm.from_mesh(o.data)
    sil = [v for v in bm.verts if kosul(v.co)]
    bmesh.ops.delete(bm, geom=sil, context='VERTS'); bm.to_mesh(o.data); bm.free()
    return o

# ---------- ortak malzemeler ----------
M = dict(
    zemin=mat('zemin', '#b98b5e', 0.8), zemin_cizgi=mat('zemin_cizgi', '#9c7148', 0.9),
    duvar=mat('duvar', '#e9e1f2', 0.95), duvar2=mat('duvar2', '#d8cde6', 0.95), supurgelik=mat('supurgelik', '#4b3f63', 0.6),
    masa=mat('masa', '#d9b48a', 0.55), masa_ayak=mat('masa_ayak', '#2f2b3a', 0.4, 0.6), mudur_masa=mat('mudur_masa', '#6b4a33', 0.45),
    sandalye=mat('sandalye', '#2b2a35', 0.6), sandalye_metal=mat('sandalye_metal', '#8a8a96', 0.3, 0.8),
    monitor=mat('monitor', '#16151d', 0.35), klavye=mat('klavye', '#e5e5ea', 0.6), kagit=mat('kagit', '#fbfbf7', 0.9),
    kupa=mat('kupa', '#fdfdfd', 0.3), saksi=mat('saksi', '#c0623a', 0.8), yaprak=mat('yaprak', '#3f9d4b', 0.7), yaprak2=mat('yaprak2', '#2f7d3a', 0.7),
    cam=mat('cam', '#bfe6ff', 0.1, 0, '#bfe6ff', 0.6), cerceve=mat('cerceve', '#f4f1f8', 0.5),
    pano=mat('pano', '#ffffff', 0.4), pano_cerceve=mat('pano_cerceve', '#9aa0ad', 0.3, 0.7),
    hali=mat('hali', '#6d5bd0', 0.95), hali2=mat('hali2', '#8b7be0', 0.95), pantolon=mat('pantolon', '#2d3250', 0.8), ayakkabi=mat('ayakkabi', '#1c1b22', 0.5),
    goz=mat('goz', '#141318', 0.2), kitap1=mat('kitap1', '#ef4444', 0.6), kitap2=mat('kitap2', '#3b82f6', 0.6), kitap3=mat('kitap3', '#f59e0b', 0.6),
    kitap4=mat('kitap4', '#22c55e', 0.6), raf=mat('raf', '#8c6239', 0.6), makine=mat('makine', '#3a3a44', 0.35, 0.4),
    led=mat('led', '#ff3b3b', 0.4, 0, '#ff3b3b', 4), saat=mat('saat', '#fbfbff', 0.4), saat_ibre=mat('saat_ibre', '#1f2030', 0.4),
    kanepe=mat('kanepe', '#5b6b8c', 0.9), kanepe2=mat('kanepe2', '#4a5878', 0.9), yildiz=mat('yildiz', '#ffcc33', 0.3, 0, '#ffb300', 6),
    kravat=mat('kravat', '#c81e3a', 0.6), bere=mat('bere', '#be185d', 0.8), kulaklik=mat('kulaklik', '#f1f1f4', 0.4), gozluk=mat('gozluk', '#1a1a22', 0.3, 0.5),
    su=mat('su', '#7cc6ff', 0.05, 0, '#7cc6ff', 0.4), lamba=mat('lamba', '#fff3d6', 0.3, 0, '#ffe2a8', 8),
)

# ---------- oda ----------
G, D = 14.0, 10.0  # genişlik (x), derinlik (y)
kutu('zemin', (G + 0.4, D + 0.4, 0.25), (0, 0, -0.125), M['zemin'])
for i in range(int(D / 0.5)):
    y = -D / 2 + 0.5 * i
    kutu(f'zemin_derz_{i}', (G + 0.4, 0.012, 0.003), (0, y, 0.0015), M['zemin_cizgi'])
kutu('duvar_arka', (G + 0.4, 0.25, 3.4), (0, D / 2 + 0.125, 1.7), M['duvar'])
kutu('duvar_sol', (0.25, D + 0.4, 3.4), (-G / 2 - 0.125, 0, 1.7), M['duvar2'])
kutu('supurgelik_arka', (G, 0.05, 0.14), (0, D / 2 - 0.02, 0.07), M['supurgelik'])
kutu('supurgelik_sol', (0.05, D, 0.14), (-G / 2 + 0.02, 0, 0.07), M['supurgelik'])

def pencere(ad, merkez, gen, yuk, duvar):
    x, y, z = merkez
    if duvar == 'arka':
        kutu(ad + '_cam', (gen, 0.02, yuk), (x, y - 0.01, z), M['cam'])
        for dx in (-gen / 2, 0, gen / 2): kutu(f'{ad}_dikey{dx:.1f}', (0.07, 0.08, yuk + 0.07), (x + dx, y - 0.03, z), M['cerceve'])
        for dz in (-yuk / 2, yuk / 2): kutu(f'{ad}_yatay{dz:.1f}', (gen + 0.07, 0.08, 0.07), (x, y - 0.03, z + dz), M['cerceve'])
        kutu(ad + '_esik', (gen + 0.3, 0.2, 0.05), (x, y - 0.1, z - yuk / 2 - 0.04), M['cerceve'])
    else:
        kutu(ad + '_cam', (0.02, gen, yuk), (x + 0.01, y, z), M['cam'])
        for dy in (-gen / 2, 0, gen / 2): kutu(f'{ad}_dikey{dy:.1f}', (0.08, 0.07, yuk + 0.07), (x + 0.03, y + dy, z), M['cerceve'])
        for dz in (-yuk / 2, yuk / 2): kutu(f'{ad}_yatay{dz:.1f}', (0.08, gen + 0.07, 0.07), (x + 0.03, y, z + dz), M['cerceve'])
        kutu(ad + '_esik', (0.2, gen + 0.3, 0.05), (x + 0.1, y, z - yuk / 2 - 0.04), M['cerceve'])

pencere('pencere1', (-5.0, D / 2, 1.9), 2.4, 1.7, 'arka')
pencere('pencere2', (-7 + 0.0, -1.2, 1.9), 2.6, 1.7, 'sol')
pencere('pencere3', (-7 + 0.0, 2.4, 1.9), 2.0, 1.7, 'sol')

# marka panosu (yazı three.js tarafında üstüne yerleşir)
kutu('pano', (3.2, 0.05, 1.3), (0, D / 2 - 0.04, 2.15), M['pano'], pah=0.01)
kutu('pano_cerceve_ust', (3.3, 0.07, 0.06), (0, D / 2 - 0.05, 2.82), M['pano_cerceve'])
kutu('pano_cerceve_alt', (3.3, 0.14, 0.05), (0, D / 2 - 0.09, 1.48), M['pano_cerceve'])
for dx in (-1.62, 1.62): kutu(f'pano_cerceve_{dx}', (0.06, 0.07, 1.38), (dx, D / 2 - 0.05, 2.15), M['pano_cerceve'])
# parlayan yıldız (marka motifi)
bpy.ops.mesh.primitive_circle_add(vertices=10, radius=0.32, fill_type='TRIFAN', location=(0, D / 2 - 0.06, 3.1), rotation=(math.radians(90), 0, 0))
y_obj = son()
for i, v in enumerate(y_obj.data.vertices):
    if i < 10 and i % 2 == 1: v.co *= 0.45
bitir(y_obj, 'yildiz', M['yildiz'])
y_obj.modifiers.new('kalinlik', 'SOLIDIFY').thickness = 0.04

# saat
saat_merkez = (3.6, D / 2 - 0.02, 2.35)
silindir('saat_govde', 0.36, 0.06, (saat_merkez[0], saat_merkez[1] - 0.03, saat_merkez[2]), M['saat'], rot=(math.radians(90), 0, 0), kenar=40)
torus('saat_cember', 0.37, 0.035, (saat_merkez[0], saat_merkez[1] - 0.05, saat_merkez[2]), M['saat_ibre'], rot=(math.radians(90), 0, 0))
akrep = bos('akrep', (saat_merkez[0], saat_merkez[1] - 0.08, saat_merkez[2]))
kutu('akrep_ibre', (0.035, 0.01, 0.2), (saat_merkez[0], saat_merkez[1] - 0.08, saat_merkez[2] + 0.09), M['saat_ibre'], akrep)
yelkovan = bos('yelkovan', (saat_merkez[0], saat_merkez[1] - 0.09, saat_merkez[2]))
kutu('yelkovan_ibre', (0.022, 0.01, 0.3), (saat_merkez[0], saat_merkez[1] - 0.09, saat_merkez[2] + 0.14), M['saat_ibre'], yelkovan)
for i in range(12):
    a = i / 12 * 2 * math.pi
    kutu(f'saat_cizgi{i}', (0.02, 0.01, 0.06), (saat_merkez[0] + math.sin(a) * 0.29, saat_merkez[1] - 0.065, saat_merkez[2] + math.cos(a) * 0.29), M['saat_ibre'], rot=(0, -a, 0))

# kitaplık
for i, z in enumerate((1.3, 1.9, 2.5)):
    kutu(f'raf{i}', (1.8, 0.32, 0.05), (5.6, D / 2 - 0.17, z), M['raf'])
    x = 4.8
    for j in range(7):
        h = 0.3 + (j * 37 % 5) * 0.03; w = 0.07 + (j % 3) * 0.02
        kutu(f'kitap{i}_{j}', (w, 0.24, h), (x, D / 2 - 0.18, z + 0.025 + h / 2), M[f'kitap{1 + (i + j) % 4}'], pah=0.005)
        x += w + 0.035
kure('raf_kure', 0.12, (6.2, D / 2 - 0.18, 1.94), M['kitap2'])

def bitki(ad, konum, boy=1.0):
    x, y, z = konum
    silindir(ad + '_saksi', 0.26 * boy, 0.42 * boy, (x, y, z + 0.21 * boy), M['saksi'], kenar=20)
    silindir(ad + '_toprak', 0.23 * boy, 0.02, (x, y, z + 0.42 * boy), M['ayakkabi'])
    for i in range(9):
        a = i / 9 * 2 * math.pi; r = 0.12 * boy
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.2 * boy, location=(x + math.cos(a) * r, y + math.sin(a) * r, z + (0.6 + (i % 3) * 0.22) * boy))
        o = son(); o.scale = (0.7, 0.7, 1.4); o.rotation_euler = (math.cos(a) * 0.5, math.sin(a) * 0.5, 0)
        bitir(o, f'{ad}_yaprak{i}', M['yaprak' if i % 2 else 'yaprak2'])

bitki('bitki1', (-6.3, 4.3, 0), 1.3)
bitki('bitki2', (6.4, -4.4, 0), 1.2)
bitki('bitki3', (-6.4, -4.4, 0), 1.0)
bitki('bitki4', (2.2, 4.5, 0), 0.9)

# kahve köşesi
kutu('tezgah', (0.9, 2.2, 0.95), (6.5, 2.2, 0.475), M['raf'], pah=0.02)
kutu('tezgah_ust', (1.0, 2.3, 0.05), (6.5, 2.2, 0.975), M['klavye'])
kutu('kahve_makinesi', (0.45, 0.4, 0.55), (6.55, 2.7, 1.28), M['makine'], pah=0.03)
kutu('kahve_led', (0.06, 0.01, 0.03), (6.32, 2.62, 1.45), M['led'])
silindir('kahve_fincan', 0.05, 0.09, (6.4, 2.7, 1.05), M['kupa'])
kutu('su_sebili', (0.38, 0.38, 1.0), (-6.5, 3.5, 0.5), M['cerceve'], pah=0.03)
silindir('su_bidon', 0.17, 0.42, (-6.5, 3.5, 1.21), M['su'])

# dinlenme köşesi
# dinlenme köşesi: sol duvar boyunca, odaya bakan kanepe
kutu('kanepe_oturak', (0.9, 2.2, 0.42), (-6.25, -2.6, 0.21), M['kanepe'], pah=0.06)
kutu('kanepe_sirt', (0.25, 2.2, 0.55), (-6.8, -2.6, 0.62), M['kanepe2'], pah=0.08)
for dy in (-1.15, 1.15): kutu(f'kanepe_kol{dy}', (0.9, 0.22, 0.6), (-6.25, -2.6 + dy, 0.3), M['kanepe2'], pah=0.08)
silindir('lambader_ayak', 0.04, 1.6, (-6.5, -0.7, 0.8), M['masa_ayak'])
silindir('lambader_tabla', 0.18, 0.03, (-6.5, -0.7, 0.015), M['masa_ayak'])
silindir('lambader_bas', 0.22, 0.3, (-6.5, -0.7, 1.65), M['lamba'], kenar=20)

# müdür halısı
kutu('hali', (5.0, 3.4, 0.015), (0, 3.25, 0.008), M['hali'])
kutu('hali_ic', (4.6, 3.0, 0.017), (0, 3.25, 0.009), M['hali2'])

# ---------- istasyon: masa + sandalye + karakter ----------
def istasyon(aid, konum, yon, mudur=False):
    a = AJAN.get(aid, {'renk': '#888888', 'sac': '#222222', 'ten': '#f1c27d'})
    kok = bos(f'ajan_{aid}', (0, 0, 0))
    gm = mat(f'gomlek_{aid}', a.get('renk', '#888888'), 0.8)
    sm = mat(f'sac_{aid}', a.get('sac', '#222222'), 0.7)
    tm = mat(f'ten_{aid}', a.get('ten', '#f1c27d'), 0.6)
    em = mat(f'ekran_{aid}', '#0f172a', 0.3, 0, '#1e293b', 1.0)
    w = 2.0 if mudur else 1.5
    # masa
    kutu(f'masa_ust_{aid}', (w, 0.8, 0.05), (0, -0.62, 0.725), M['mudur_masa' if mudur else 'masa'], kok, pah=0.015)
    if mudur:
        kutu(f'masa_on_{aid}', (w - 0.06, 0.05, 0.68), (0, -0.99, 0.36), M['mudur_masa'], kok)
        for dx in (-w / 2 + 0.03, w / 2 - 0.03): kutu(f'masa_yan_{aid}{dx}', (0.05, 0.76, 0.7), (dx, -0.62, 0.35), M['mudur_masa'], kok)
    else:
        for dx in (-w / 2 + 0.06, w / 2 - 0.06):
            kutu(f'masa_ayak_{aid}{dx}', (0.05, 0.7, 0.04), (dx, -0.62, 0.02), M['masa_ayak'], kok)
            kutu(f'masa_dik_{aid}{dx}', (0.05, 0.05, 0.7), (dx, -0.62, 0.36), M['masa_ayak'], kok)
        kutu(f'masa_kiris_{aid}', (w - 0.12, 0.03, 0.06), (0, -0.62, 0.66), M['masa_ayak'], kok)
    # monitör
    kutu(f'monitor_ayak_{aid}', (0.24, 0.17, 0.02), (0, -0.86, 0.76), M['monitor'], kok, pah=0.005)
    kutu(f'monitor_boyun_{aid}', (0.05, 0.04, 0.26), (0, -0.9, 0.88), M['monitor'], kok)
    kutu(f'monitor_cerceve_{aid}', (0.7, 0.04, 0.42), (0, -0.91, 1.08), M['monitor'], kok, pah=0.012)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -0.886, 1.08), rotation=(math.radians(90), 0, math.radians(180)))
    o = son(); o.scale = (0.64, 0.37, 1); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bitir(o, f'ekran_{aid}', em, kok)
    # klavye, fare, kupa, kağıt
    kutu(f'klavye_{aid}', (0.46, 0.15, 0.02), (0, -0.44, 0.76), M['klavye'], kok, pah=0.005)
    kutu(f'fare_{aid}', (0.06, 0.1, 0.025), (0.36, -0.44, 0.762), M['klavye'], kok, pah=0.01)
    kupa_x = w / 2 - 0.22
    silindir(f'kupa_{aid}', 0.045, 0.11, (kupa_x, -0.5, 0.805), M['kupa'], kok, kenar=18)
    torus(f'kupa_kulp_{aid}', 0.03, 0.009, (kupa_x + 0.05, -0.5, 0.81), M['kupa'], kok, rot=(math.radians(90), 0, 0))
    buhar = bos(f'buhar_{aid}', (kupa_x, -0.5, 0.9), kok)
    for i in range(3): kure(f'buhar_{aid}_{i}', 0.025 - i * 0.005, (kupa_x + (i % 2) * 0.02, -0.5, 0.9 + i * 0.07), mat('buhar', '#ffffff', 0.9), buhar, seg=8, halka=6)
    kutu(f'kagit_{aid}', (0.24, 0.32, 0.006), (-w / 2 + 0.3, -0.55, 0.753), M['kagit'], kok, rot=(0, 0, 0.15))
    if mudur:
        kutu(f'isimlik_{aid}', (0.3, 0.06, 0.08), (0.55, -0.9, 0.79), M['raf'], kok, rot=(math.radians(-20), 0, 0))
        bitki(f'masa_bitki_{aid}', (-0.75, -0.8, 0.75), 0.35)
        for o2 in bpy.data.objects:
            if o2.name.startswith(f'masa_bitki_{aid}') and o2.parent is None: bagla(o2, kok)
    # sandalye
    kutu(f'sandalye_oturak_{aid}', (0.52, 0.52, 0.08), (0, 0.02, 0.44), M['sandalye'], kok, pah=0.03)
    kutu(f'sandalye_sirt_{aid}', (0.5, 0.07, 0.56 if not mudur else 0.75), (0, 0.29, 0.8 if not mudur else 0.9), M['sandalye'], kok, pah=0.03)
    silindir(f'sandalye_mil_{aid}', 0.03, 0.32, (0, 0.02, 0.24), M['sandalye_metal'], kok)
    for i in range(5):
        ang = i / 5 * 2 * math.pi
        cubuk(f'sandalye_bacak_{aid}{i}', (0, 0.02, 0.07), (math.cos(ang) * 0.28, 0.02 + math.sin(ang) * 0.28, 0.06), 0.02, M['sandalye_metal'], kok, kapsul=False)
        kure(f'sandalye_teker_{aid}{i}', 0.035, (math.cos(ang) * 0.28, 0.02 + math.sin(ang) * 0.28, 0.035), M['sandalye'], kok, seg=10, halka=6)
    # karakter: gövde, bacaklar
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.22, depth=0.48, location=(0, 0.02, 0.74))
    g = son(); bitir(g, f'govde_{aid}', gm, kok, yumusak=True)
    md = g.modifiers.new('pah', 'BEVEL'); md.width = 0.08; md.segments = 4
    if mudur:
        kutu(f'kravat_{aid}', (0.07, 0.02, 0.26), (0, -0.2, 0.82), M['kravat'], kok)
        kutu(f'yaka_{aid}', (0.2, 0.03, 0.05), (0, -0.19, 0.96), M['kagit'], kok)
    for s, dx in (('sol', 0.1), ('sag', -0.1)):
        cubuk(f'uyluk_{s}_{aid}', (dx, 0.02, 0.52), (dx, -0.36, 0.52), 0.085, M['pantolon'], kok)
        cubuk(f'baldir_{s}_{aid}', (dx, -0.36, 0.52), (dx, -0.4, 0.1), 0.075, M['pantolon'], kok)
        kutu(f'ayakkabi_{s}_{aid}', (0.12, 0.22, 0.08), (dx, -0.45, 0.04), M['ayakkabi'], kok, pah=0.03)
    # kafa
    bas = bos(f'bas_{aid}', (0, 0.02, 1.0), kok)
    kure(f'boyun_{aid}', 0.07, (0, 0.02, 1.0), tm, bas, seg=12, halka=8)
    kure(f'kafa_{aid}', 0.27, (0, 0.02, 1.25), tm, bas)
    kesik_kure(f'sac_{aid}_ust', 0.29, (0, 0.04, 1.28), sm, bas, kosul=lambda c: c.z < -0.02 and c.y < 0.08 or c.z < -0.16)
    for s, dx in (('sol', 0.09), ('sag', -0.09)):
        kure(f'goz_{s}_{aid}', 0.034, (dx, -0.235, 1.26), M['goz'], bas, seg=10, halka=6)
        kure(f'kulak_{s}_{aid}', 0.06, (dx * 3.0, 0.03, 1.24), tm, bas, olcek=(0.6, 1, 1), seg=10, halka=6)
    kutu(f'agiz_{aid}', (0.08, 0.01, 0.015), (0, -0.262, 1.15), M['goz'], bas)
    if aid == 'kreatif':
        kure(f'bere_{aid}', 0.25, (0.04, 0.05, 1.47), M['bere'], bas, olcek=(1.15, 1.15, 0.35))
        kure(f'bere_top_{aid}', 0.04, (0.04, 0.05, 1.56), M['bere'], bas, seg=10, halka=6)
    if aid == 'tiktok-reklam':
        torus(f'kulaklik_bant_{aid}', 0.29, 0.025, (0, 0.03, 1.28), M['kulaklik'], bas, rot=(0, math.radians(90), 0))
        for dx in (0.29, -0.29): silindir(f'kulaklik_kap_{aid}{dx}', 0.09, 0.07, (dx, 0.03, 1.22), M['kulaklik'], bas, rot=(0, math.radians(90), 0))
    if aid == 'analitik':
        for dx in (0.09, -0.09): torus(f'gozluk_{aid}{dx}', 0.06, 0.009, (dx, -0.255, 1.26), M['gozluk'], bas, rot=(math.radians(90), 0, 0))
        kutu(f'gozluk_kopru_{aid}', (0.06, 0.01, 0.012), (0, -0.258, 1.27), M['gozluk'], bas)
    if aid == 'meta-reklam':
        kesik_kure(f'sapka_{aid}', 0.3, (0, 0.04, 1.31), mat('sapka', '#1d4ed8', 0.7), bas, kosul=lambda c: c.z < 0.05)
        kutu(f'sapka_siper_{aid}', (0.3, 0.2, 0.02), (0, -0.25, 1.36), mat('sapka', '#1d4ed8', 0.7), bas, pah=0.008)
    if aid == 'planlayici':
        # masada duran takvim ve kulağında kalem
        kutu(f'takvim_{aid}', (0.26, 0.04, 0.22), (-w / 2 + 0.3, -0.8, 0.86), M['kagit'], kok, rot=(math.radians(-12), 0, 0), pah=0.005)
        kutu(f'takvim_bant_{aid}', (0.27, 0.05, 0.05), (-w / 2 + 0.3, -0.79, 0.96), M['kitap1'], kok, rot=(math.radians(-12), 0, 0))
        for i in range(3):
            for j in range(4): kutu(f'takvim_gun_{aid}{i}{j}', (0.035, 0.01, 0.03), (-w / 2 + 0.21 + j * 0.06, -0.825, 0.9 - i * 0.045), M['kitap2' if (i + j) % 5 else 'kitap1'], kok, rot=(math.radians(-12), 0, 0))
        cubuk(f'kalem_{aid}', (0.27, 0.0, 1.33), (0.3, -0.12, 1.3), 0.012, M['kitap3'], bas)
    if aid == 'raporcu':
        kesik_kure(f'topuz_{aid}', 0.1, (0, 0.24, 1.42), sm, bas, kosul=lambda c: False)
    # kollar: omuz -> dirsek -> el (eller klavyede)
    for s, dx in (('sol', 1), ('sag', -1)):
        omuz = bos(f'omuz_{s}_{aid}', (dx * 0.25, 0.02, 0.9), kok)
        cubuk(f'ust_kol_{s}_{aid}', (dx * 0.25, 0.02, 0.9), (dx * 0.29, -0.08, 0.66), 0.065, gm, omuz)
        dirsek = bos(f'dirsek_{s}_{aid}', (dx * 0.29, -0.08, 0.66), omuz)
        cubuk(f'on_kol_{s}_{aid}', (dx * 0.29, -0.08, 0.66), (dx * 0.15, -0.42, 0.79), 0.055, gm, dirsek)
        kure(f'el_{s}_{aid}', 0.058, (dx * 0.15, -0.44, 0.8), tm, dirsek, seg=12, halka=8)
    # konuma yerleştir
    kok.location = konum
    kok.rotation_euler = (0, 0, yon)
    return kok

YERLER = {
    'mudur': ((0, 3.6, 0), 0.0, True),
    'kreatif': ((-4.2, -0.3, 0), 0.0, False),
    'meta-reklam': ((0, -0.3, 0), 0.0, False),
    'tiktok-reklam': ((4.2, -0.3, 0), 0.0, False),
    'analitik': ((-4.2, -3.2, 0), 0.0, False),
    'planlayici': ((0, -3.2, 0), 0.0, False),
    'raporcu': ((4.2, -3.2, 0), 0.0, False),
}
for aid, (konum, yon, mudur) in YERLER.items():
    istasyon(aid, konum, yon, mudur)

# bölmeler (masa sıraları arasında alçak paravan)
kutu('paravan1', (11.0, 0.06, 0.5), (0, 1.25, 0.25), M['supurgelik'], pah=0.02)

bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=CIKTI, export_format='GLB', export_apply=True, export_cameras=False, export_lights=False,
                          export_extras=False, export_yup=True)
print('GLB yazıldı:', CIKTI, 'nesne:', len(bpy.data.objects))

if ONIZLEME:
    cam = bpy.data.objects.new('kamera', bpy.data.cameras.new('kamera')); KOL.objects.link(cam)
    cam.location = (9, -14, 9); cam.rotation_euler = (math.radians(60), 0, math.radians(32)); cam.data.lens = 32
    SAHNE.camera = cam
    gunes = bpy.data.objects.new('gunes', bpy.data.lights.new('gunes', 'SUN')); KOL.objects.link(gunes)
    gunes.rotation_euler = (math.radians(50), math.radians(10), math.radians(30)); gunes.data.energy = 3.5
    SAHNE.world = bpy.data.worlds.new('dunya'); SAHNE.world.color = (0.35, 0.33, 0.45)
    SAHNE.render.engine = 'BLENDER_WORKBENCH'
    SAHNE.display.shading.light = 'STUDIO'; SAHNE.display.shading.color_type = 'MATERIAL'
    SAHNE.display.shading.show_shadows = True; SAHNE.display.shading.show_cavity = True
    SAHNE.render.resolution_x, SAHNE.render.resolution_y = 1400, 900
    SAHNE.render.filepath = ONIZLEME
    bpy.ops.render.render(write_still=True)
    print('Önizleme:', ONIZLEME)
