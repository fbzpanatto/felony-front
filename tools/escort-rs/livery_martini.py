# White body with one blue and one red stripe per stripe pair: python3 livery_martini.py <blue-escort.glb> <out.glb> <preview.png> <paint-mask.png>
import sys, json, struct, io
import numpy as np
from PIL import Image, ImageFilter

src, dst, preview, mask_out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
BASE_HUE, SPAN = 213.0, 38.0
WHITE = np.array([216, 218, 221]) / 255.0
BLUE = np.array([28, 63, 148]) / 255.0
RED = np.array([211, 33, 45]) / 255.0
PROTECT_1K = [(250, 618, 296, 752), (872, 570, 922, 655)]
R = 1024

d = open(src, 'rb').read()
jl = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + jl]); b0 = 20 + jl + 8
views = [d[b0 + v.get('byteOffset', 0): b0 + v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]

def acc(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
    dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    raw = d[b0 + v.get('byteOffset', 0) + a.get('byteOffset', 0):]
    return np.frombuffer(raw, dt, a['count'] * n).reshape(a['count'], n) if n > 1 else np.frombuffer(raw, dt, a['count'])

body = next(n['mesh'] for n in j['nodes'] if n.get('name') == 'body')
prim = j['meshes'][body]['primitives'][0]
P = acc(prim['attributes']['POSITION']).astype(float)
N = acc(prim['attributes']['NORMAL']).astype(float)
UV = acc(prim['attributes']['TEXCOORD_0']).astype(float)
IDX = acc(prim['indices']).reshape(-1, 3)

posmap = np.zeros((R, R, 3)); normap = np.zeros((R, R, 3)); cov = np.zeros((R, R), bool)
for tri in IDX:
    uv = UV[tri] * R - 0.5
    x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
    xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, R - 1) + 1), np.arange(max(y0, 0), min(y1, R - 1) + 1))
    (ax, ay), (bx, by), (cx, cy) = uv
    den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(den) < 1e-12: continue
    w0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
    w1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
    w2 = 1 - w0 - w1
    m = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
    if not m.any(): continue
    w = np.stack([w0[m], w1[m], w2[m]], -1)
    posmap[ys[m], xs[m]] = w @ P[tri]; normap[ys[m], xs[m]] = w @ N[tri]; cov[ys[m], xs[m]] = True
for _ in range(6):
    grow = ~cov
    acc_p = np.zeros_like(posmap); acc_n = np.zeros_like(normap); cnt = np.zeros((R, R))
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        c = np.roll(cov, (dy, dx), (0, 1))
        acc_p += np.roll(posmap, (dy, dx), (0, 1)) * c[..., None]; acc_n += np.roll(normap, (dy, dx), (0, 1)) * c[..., None]; cnt += c
    fill = grow & (cnt > 0)
    posmap[fill] = acc_p[fill] / cnt[fill, None]; normap[fill] = acc_n[fill] / cnt[fill, None]; cov |= fill

ii = next(i for i, im in enumerate(j['images']) if 'basecolor' in im.get('name', ''))
bvi = j['images'][ii]['bufferView']
a = np.asarray(Image.open(io.BytesIO(views[bvi])).convert('RGB')).astype(np.float64) / 255
S = a.shape[0]

def hsv(x):
    mx, mn = x.max(-1), x.min(-1); dd = mx - mn
    r, g, b = x[..., 0], x[..., 1], x[..., 2]
    with np.errstate(divide='ignore', invalid='ignore'):
        h = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) * 60
    return np.nan_to_num(h) % 360, mx, dd

h, mx, dd = hsv(a)
sat = np.where(mx > 0, dd / np.maximum(mx, 1e-6), 0)
paint = (mx >= 0.08) & (sat >= 0.3) & (np.abs(((h - BASE_HUE + 540) % 360) - 180) <= SPAN)
paint_mx = np.median(mx[paint])

def frac(mask, r):
    return np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(r))) / 255.0

near_paint = frac(paint, 60) > 0.07
white = (a.min(-1) > 0.88) | ((a.min(-1) > 0.55) & (a[..., 2] - a[..., 0] > 0.02))
protect = np.zeros((S, S), bool)
k = S // 1024
for x0, y0, x1, y1 in PROTECT_1K:
    protect[y0 * k:y1 * k, x0 * k:x1 * k] = True
on_body = np.asarray(Image.fromarray((cov * 255).astype(np.uint8)).resize((S, S), Image.NEAREST)) > 0
core = white & near_paint & ~protect & on_body
zone = (np.asarray(Image.fromarray((core * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(31))) > 0) & near_paint & ~protect & on_body

PMIN, WMIN = 0.03, 0.97
t = np.clip((a.min(-1) - PMIN) / (WMIN - PMIN), 0, 1) * zone
Wv = np.full(3, 0.97)
with np.errstate(divide='ignore', invalid='ignore'):
    Pe = np.where((t < 0.98)[..., None], (a - t[..., None] * Wv) / np.maximum(1 - t, 1e-3)[..., None], a)
Pe = np.clip(Pe, 0, 1)

def paint_white(x):
    shade = np.clip(x.max(-1) / paint_mx, 0.1, 1.12)
    return np.clip(WHITE * shade[..., None], 0, 1)

# Stripe colour from the texel's 3D place: pairs run along the centre line, so +X (car's left) is blue; side pairs, if any, split by height.
sy, sx = np.nonzero(zone)
q = np.clip((np.stack([sy, sx], -1) + 0.5) * R / S, 0, R - 1).astype(int)
pos = posmap[q[:, 0], q[:, 1]]; nor = normap[q[:, 0], q[:, 1]]
side = np.abs(nor[:, 0]) > 0.55
is_blue = pos[:, 0] > 0
zb = np.floor(pos[:, 2] / 0.04).astype(int)
st = core[sy, sx]
for s in (-1, 1):
    for b in np.unique(zb[side]):
        sel = side & (np.sign(pos[:, 0]) == s) & (zb == b)
        ref = sel & st
        if not ref.any(): continue
        is_blue[sel] = pos[sel, 1] > np.median(pos[ref, 1])
col = np.where(is_blue[:, None], BLUE, RED)
# Stripes sit within 5 cm of the centre line; white lamp lenses and handles in the paint matched the stripe test and got blue or red rings.
col[np.abs(pos[:, 0]) >= 0.06] = Wv
lum = np.clip(a[sy, sx].min(-1) / WMIN + (1 - t[sy, sx]), 0.6, 1.0)

out = np.where(paint[..., None], paint_white(a), a)
# Blue-tinted texels outside the paint mask (fog lamp rings, handle and indicator edges, navy underside) would stay blue on a white car: make them neutral at their own lightness.
off = np.abs(((h - BASE_HUE + 540) % 360) - 180)
leftover = on_body & ~paint & ~zone & (off <= 60) & (sat >= 0.07) & (mx >= 0.02)
out[leftover] = ((a.max(-1) + a.min(-1)) / 2)[leftover][:, None]
tz = t[sy, sx][:, None]
out[sy, sx] = (1 - tz) * paint_white(Pe[sy, sx]) + tz * col * lum[:, None]

# Paint weight for the game's colour variants: 1 on white paint (spoiler island included), 1 - t across stripe edges, ramped on fringes within 3 texels of paint (bluish glass and navy underside stay 0).
wm = paint.astype(float)
fringe = leftover & (np.asarray(Image.fromarray((paint * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0)
wm[fringe] = np.clip((sat[fringe] - 0.07) / 0.23, 0, 1)
# White left off the centre line on upward faces is stripe residue (hood), not a lens or handle: it takes the variant colour.
wm[sy, sx] = np.where((np.abs(pos[:, 0]) >= 0.06) & (nor[:, 1] > 0.5), 1, 1 - t[sy, sx])
Image.fromarray((wm * 255 + 0.5).astype(np.uint8)).resize((2048, 2048), Image.BOX).save(mask_out, optimize=True)

img = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8))
img.resize((1024, 1024)).save(preview)
buf = io.BytesIO(); img.save(buf, 'JPEG', quality=92); views[bvi] = buf.getvalue()
blob = b''
for i, v in enumerate(j['bufferViews']):
    v['byteOffset'] = len(blob); v['byteLength'] = len(views[i]); blob += views[i] + b'\0' * (-len(views[i]) % 4)
j['buffers'][0]['byteLength'] = len(blob)
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)

red = (sat > 0.6) & ((h < 12) | (h > 348)) & (mx > 0.5)
ry, rx = np.nonzero(red[::k, ::k])
rp = posmap[ry, rx]
rp = rp[rp[:, 2] < -0.3]
for s in (1, -1):
    g = rp[np.sign(rp[:, 0]) == s]
    if len(g): print('tail', s, g.mean(0).round(3), (np.abs(g - g.mean(0)).max(0)).round(3), len(g))
print('stripes', int(zone.sum()), 'blue', int(is_blue.sum()))
