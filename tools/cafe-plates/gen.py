"""Procedural café table plate (original, no external assets / no licence issues).
Perspective wood table + defocused café backdrop with warm bokeh, shallow depth of field, window light.
Run: python3 gen.py <out.jpg> [size=1800] [seed=3] [surface.jpg rot gain]
Optional surface = a real CC0 scanned texture (ambientCG-style Color map) used as the table top instead of the procedural wood."""
import sys, numpy as np, cv2
out = sys.argv[1]; S = int(sys.argv[2]) if len(sys.argv) > 2 else 1800; seed = int(sys.argv[3]) if len(sys.argv) > 3 else 3
SURF = sys.argv[4] if len(sys.argv) > 4 else None; ROT = int(sys.argv[5]) if len(sys.argv) > 5 else 1; GAIN = float(sys.argv[6]) if len(sys.argv) > 6 else 1.0
rng = np.random.default_rng(seed); k = S / 1800.0
TW, TH = 3200, 2600  # table space
def stretch(h, w, sy, sx):  # anisotropic noise
    n = rng.standard_normal((max(2, int(h / sy)), max(2, int(w / sx)))).astype(np.float32)
    return cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC)
y = np.arange(TH, dtype=np.float32)[:, None]; x = np.arange(TW, dtype=np.float32)[None, :]
# planks (horizontal boards)
ph = 340; pid = (y // ph).astype(int)
pcol = np.array([[88, 52, 30], [104, 62, 36], [78, 46, 28], [112, 68, 40], [94, 56, 33], [100, 60, 34], [84, 50, 29], [108, 66, 38], [92, 55, 32]], np.float32)
base = pcol[(pid * 5 + rng.integers(0, 3)) % len(pcol)] * np.ones((1, TW, 1), np.float32)  # (TH,1,3)->broadcast
base = np.broadcast_to(base, (TH, TW, 3)).copy()
# long grain streaks + figure
g1 = stretch(TH, TW, 3, 260); g2 = stretch(TH, TW, 2, 90); g3 = stretch(TH, TW, 1, 30); g4 = rng.standard_normal((TH, TW)).astype(np.float32)
warp = stretch(TH, TW, 120, 400) * 40
rings = np.sin((y + warp + g1 * 14) * (2 * np.pi / 22.0)) * 0.5 + 0.5
rings = cv2.GaussianBlur(rings, (0, 0), 1.2)
tone = 1.0 + 0.16 * g1 + 0.10 * g2 + 0.07 * g3 + 0.035 * g4 + 0.16 * (rings - 0.5)
tone += 0.10 * stretch(TH, TW, 260, 900)  # large-scale unevenness
# per-plank brightness shift + plank-end seams
tone *= (1 + 0.06 * rng.standard_normal(int(TH / ph) + 2)[pid])[:, :, None][:, :, 0]
col = base * tone[:, :, None]
# seams between planks
off = (y % ph); seam = np.exp(-((off - 1.5) / 3.2) ** 2) + np.exp(-((off - ph + 1.5) / 3.2) ** 2)
col *= (1 - 0.45 * seam)[:, :, None]
# butt joints (vertical seams at random x per plank)
for p in range(int(TH / ph) + 1):
    for _ in range(1):
        xj = int(rng.integers(300, TW - 300)); y0 = p * ph; col[y0:y0 + ph, max(0, xj - 2):xj + 2] *= 0.55
# pores (dark specks)
pores = (stretch(TH, TW, 1, 6) > 1.6).astype(np.float32); col *= (1 - 0.22 * cv2.GaussianBlur(pores, (0, 0), 0.8))[:, :, None]
col = np.clip(col, 0, 255)
if SURF:
    t0 = cv2.imread(SURF).astype(np.float32)[:, :, ::-1]; th, tw = t0.shape[:2]
    reps = int(np.ceil(max(TW / tw, TH / th))) + 1; t0 = np.tile(t0, (reps, reps, 1))  # seamless CC0 textures tile
    oy, ox = int(rng.integers(0, th)), int(rng.integers(0, tw)); col = t0[oy:oy + TH, ox:ox + TW] * GAIN
    col = np.clip(col, 0, 255)
if ROT: col = np.ascontiguousarray(np.rot90(col))  # boards run toward the camera
else: col = np.ascontiguousarray(col)
if ROT: TW, TH = TH, TW
else: TW, TH = TW, TH
# --- perspective: table -> screen
src = np.float32([[0, 0], [TW, 0], [TW, TH], [0, TH]])  # after rotation TW=2600,TH=3200
FAR = 0.215 * S  # far edge of table on screen
dst = np.float32([[-0.22 * S, FAR], [1.22 * S, FAR], [1.75 * S, 1.02 * S], [-0.75 * S, 1.02 * S]])
M = cv2.getPerspectiveTransform(src, dst)
tbl = cv2.warpPerspective(col.astype(np.float32), M, (S, S), flags=cv2.INTER_AREA)
mask = cv2.warpPerspective(np.ones((TH, TW), np.float32), M, (S, S), flags=cv2.INTER_LINEAR)[:, :, None]
mask = np.clip(cv2.GaussianBlur(mask, (0, 0), 6 * k)[:, :, None] if mask.ndim == 2 else cv2.GaussianBlur(mask, (0, 0), 6 * k), 0, 1)
if mask.ndim == 2: mask = mask[:, :, None]
yy = np.arange(S, dtype=np.float32)[:, None, None]; xx = np.arange(S, dtype=np.float32)[None, :, None]
# --- cafe backdrop (dark, warm) with bokeh
bk = np.zeros((S, S, 3), np.float32)
grad = np.clip(1 - yy / (FAR + 80 * k), 0, 1)
bk[:] = np.array([22, 14, 10], np.float32) * (0.5 + 0.9 * grad)
# warm window glow upper-left + shelf-like blurred dark bands
cx, cy = 0.18 * S, 0.04 * S
d = np.sqrt(((xx - cx) / (0.55 * S)) ** 2 + ((yy - cy) / (0.35 * S)) ** 2)
bk += np.array([200, 120, 55], np.float32) * np.exp(-d ** 2 * 2.2) * 0.30
for i in range(3):
    yb = (0.07 + 0.065 * i) * S; bk *= (1 - 0.22 * np.exp(-((yy - yb) / (0.010 * S)) ** 2))
for xs, wd in [(0.30, 0.05), (0.52, 0.035), (0.78, 0.06)]:
    bk *= (1 - 0.35 * np.exp(-((xx - xs * S) / (wd * S)) ** 2) * np.clip(1 - np.abs(yy - 0.12 * S) / (0.12 * S), 0, 1))
bokeh = np.zeros((S, S, 3), np.float32)
for _ in range(26):
    r = rng.uniform(12, 44) * k * (1.9 if rng.random() < 0.12 else 1); bx = rng.uniform(0, S); by = rng.uniform(0.01, 0.20) * S
    c = np.array([255, 190 + rng.uniform(-30, 25), 105 + rng.uniform(-30, 40)], np.float32) * rng.uniform(0.25, 0.8)
    layer = np.zeros((S, S), np.float32); cv2.circle(layer, (int(bx), int(by)), int(r), 1.0, -1, cv2.LINE_AA)
    ring = np.zeros((S, S), np.float32); cv2.circle(ring, (int(bx), int(by)), int(r), 1.0, max(1, int(2 * k)), cv2.LINE_AA)
    # only local ROI blur for speed
    x0, x1 = int(max(0, bx - r - 8)), int(min(S, bx + r + 8)); y0, y1 = int(max(0, by - r - 8)), int(min(S, by + r + 8))
    roi = (layer[y0:y1, x0:x1] * 0.55 + ring[y0:y1, x0:x1] * 0.55); roi = cv2.GaussianBlur(roi, (0, 0), 1.6 * k)
    bokeh[y0:y1, x0:x1] += roi[:, :, None] * c * 0.55
bk += bokeh
bk = cv2.GaussianBlur(bk, (0, 0), 3 * k)
# --- depth of field on table: blur grows with distance from focal row
focal = 0.66 * S
lv = [tbl, cv2.GaussianBlur(tbl, (0, 0), 2.2 * k), cv2.GaussianBlur(tbl, (0, 0), 5.5 * k), cv2.GaussianBlur(tbl, (0, 0), 11 * k)]
dist = np.abs(yy[:, :, 0] - focal) / (0.5 * S); dist = np.where(yy[:, :, 0] > focal, dist * 0.7, dist)
t = np.clip(dist * 3.0, 0, 3); lo = np.floor(t).astype(int); hi = np.minimum(lo + 1, 3); fr = (t - lo)[:, :, None]
stack = np.stack(lv)  # (4,S,S,3)
rows = np.arange(S)[:, None]; cols = np.arange(S)[None, :]
tb = stack[lo, rows, cols] * (1 - fr) + stack[hi, rows, cols] * fr
tb = tb * mask + bk * (1 - mask)
# table far edge: slight lighter rim catching light
edge = np.exp(-((yy - FAR) / (5 * k)) ** 2) * 0.10
tb += edge * np.array([255, 190, 120], np.float32) * mask
# --- lighting: key from upper-left window (soft), falloff to bottom-right; warm
lx, ly = 0.22 * S, 0.30 * S
L = np.exp(-(((xx - lx) / (0.95 * S)) ** 2 + ((yy - ly) / (0.85 * S)) ** 2) * 1.2)
light = 0.38 + 0.95 * L
tb = tb * (light * np.array([1.05, 1.0, 0.90], np.float32))
# sheen: wide soft specular band from window on varnished wood
sheen = np.exp(-((xx - (0.30 * S + (yy - 0.4 * S) * 0.35)) / (0.16 * S)) ** 2) * np.exp(-((yy - 0.60 * S) / (0.32 * S)) ** 2)
tb += sheen * np.array([60, 38, 20], np.float32) * mask * 0.9
# filmic-ish curve + vignette + subtle warm/teal split
v = tb / 255.0; v = np.clip(v, 0, 4)
v = 1 - np.exp(-v * 1.55); v = v ** 0.92
rr = np.sqrt(((xx - S / 2) / (S * 0.75)) ** 2 + ((yy - S / 2) / (S * 0.75)) ** 2); v *= (1 - 0.42 * np.clip(rr - 0.35, 0, 1) ** 1.4)
v[:, :, 0] += 0.012; v[:, :, 2] += 0.010 * (1 - np.clip(v.mean(2), 0, 1))
img = np.clip(v * 255, 0, 255).astype(np.uint8)[:, :, ::-1]
cv2.imwrite(out, img, [cv2.IMWRITE_JPEG_QUALITY, 93]); print(out, img.shape)
