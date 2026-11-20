"""
Klipper ut posituren til Kirsebærtyven fra figurarket, med gjennomsiktig bakgrunn, og lager logoen til
spillet (public/tyven/logo.png) fra tools/tyven/logo.webp (som allerede har gjennomsiktig bakgrunn).

    python3 tools/tyven/klipp.py [tools/tyven/ark.webp]

Skriver public/tyven/<navn>.png, public/tyven/<navn>-ojne.png (øynene, til lyset i mørket) og
public/tyven/ark.json (størrelsen på hver). Bakgrunnen er svart:
alt svart som henger sammen med kanten av utsnittet blir gjennomsiktig (svart inne i figuren, som
pupiller, blir stående), med myk overgang i kanten. Biter av nabofigurer som stikker inn i utsnittet
(rører kanten) fjernes.

Bytter du arket, må utsnittene under (x0, y0, x1, y1 i piksler) justeres til det nye arket. Navnene
brukes av spillet (src/scene/tyven.ts).
"""

import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'ark.webp')
OUT = os.path.join(ROOT, 'public', 'tyven')
# svarte flater inne i figuren større enn dette (piksler) blir gjennomsiktige
HOLE = 70

CUTS = {
    # titter rundt et hjørne (holder i kanten på venstre side, hodet til høyre)
    'titt-h1': (80, 120, 252, 334),
    'titt-h2': (1260, 124, 1460, 332),
    # titter rundt et hjørne (kanten på høyre side, hodet til venstre)
    'titt-v1': (344, 132, 528, 348),
    'titt-v2': (80, 334, 252, 522),
    # øynene og hendene over en kant
    'over1': (632, 144, 860, 270),
    'over2': (956, 208, 1192, 330),
    'over3': (352, 392, 520, 532),
    'over4': (672, 380, 836, 536),
    'opp': (956, 330, 1192, 526),
    # forskrekket (fanget)
    'fanget': (1260, 332, 1470, 540),
    # på vei over scenen
    'lister': (628, 544, 912, 766),
    'loper': (16, 776, 332, 1016),
    'sekk': (1228, 760, 1504, 1016),
    'lupe': (596, 784, 856, 1024),
    # til sluttkortet
    'slapper': (872, 832, 1180, 1004),
}


def grow(m):
    """Utvid en maske én piksel (4-nabo)."""
    g = m.copy()
    g[1:] |= m[:-1]
    g[:-1] |= m[1:]
    g[:, 1:] |= m[:, :-1]
    g[:, :-1] |= m[:, 1:]
    return g


def label(mask):
    """Sammenhengende områder (8-nabo); returnerer etikettene og antallet."""
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    n = 0
    for y, x in zip(*np.nonzero(mask)):
        if lab[y, x]:
            continue
        n += 1
        lab[y, x] = n
        st = [(y, x)]
        while st:
            cy, cx = st.pop()
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                        lab[ny, nx] = n
                        st.append((ny, nx))
    return lab, n


def cut(img, box):
    a = np.asarray(img.crop(box).convert('RGB')).astype(np.float32)
    h, w, _ = a.shape
    v = a.max(axis=2)
    dark = v < 30
    # bakgrunnen: mørkt som henger sammen med kanten
    bg = np.zeros((h, w), bool)
    bg[0, :] = dark[0, :]
    bg[-1, :] = dark[-1, :]
    bg[:, 0] = dark[:, 0]
    bg[:, -1] = dark[:, -1]
    while True:
        nb = grow(bg) & dark
        if (nb == bg).all():
            break
        bg = nb
    # store, helt svarte flater som er lukket inne (mellom beina, inni bokstavene) er også bakgrunn;
    # små (pupiller) blir stående
    holes, nh = label(dark & ~bg & (v < 16))
    if nh:
        hs = np.bincount(holes.ravel())
        for i in range(1, nh + 1):
            if hs[i] > HOLE:
                bg |= holes == i
    fig = ~bg
    # biter av nabofigurer som rører kanten fjernes (den største biten er figuren selv)
    lab, n = label(fig)
    if n > 1:
        sizes = np.bincount(lab.ravel())
        sizes[0] = 0
        main = sizes.argmax()
        edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0, main}
        for e in edge:
            fig[lab == e] = False
        for i in range(1, n + 1):
            if i != main and sizes[i] < 12:
                fig[lab == i] = False
    # myk kant: de ytterste pikslene får alfa etter hvor lyse de er
    alpha = fig.astype(np.float32)
    rim = fig & grow(~fig)
    alpha[rim] = np.clip((v[rim] - 12) / 50, 0, 1)
    # beskjær til figuren
    ys, xs = np.nonzero(alpha > 0.02)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgba = np.dstack([a, alpha * 255])[y0:y1, x0:x1].astype(np.uint8)
    return Image.fromarray(rgba)


# hvor høyt i figuren øynene kan sitte (andel av høyden ovenfra), per positur; ellers 0,5
EYES_TOP = {'lister': 0.32, 'loper': 0.3, 'sekk': 0.3, 'lupe': 0.3, 'over1': 0.85, 'over2': 0.85, 'over3': 0.75, 'over4': 0.75}


def eyes(im, name):
    """
    Maske for øynene (hvite flater med pupill, oppe i hodet): lyse, nesten fargeløse og kompakte flater
    med mørke piksler inni. Brukes som selvlysende kart, så øynene lyser i mørket.
    """
    a = np.asarray(im).astype(np.float32)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    h, w = al.shape
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    light = (mx > 195) & ((mx - mn) / np.maximum(mx, 1) < 0.32) & (al > 200) & (r >= g) & (g >= b)
    dark = (mx < 60) & (al > 200)
    lab, n = label(light)
    m = np.zeros((h, w), bool)
    for i in range(1, n + 1):
        ys, xs = np.nonzero(lab == i)
        if len(ys) < 10 or len(ys) > 0.07 * w * h or ys.mean() > EYES_TOP.get(name, 0.5) * h:
            continue
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        if y1 - y0 < 3 or x1 - x0 < 4:
            continue
        fill = len(ys) / ((y1 - y0) * (x1 - x0))
        if fill < 0.35 or max(y1 - y0, x1 - x0) / min(y1 - y0, x1 - x0) > 3.2:
            continue
        if dark[y0 + 1 : y1 - 1, x0 + 1 : x1 - 1].sum() < 3:
            continue
        m |= lab == i
    # pupillene lyser ikke, men en liten glorie rundt øyet gjør
    glow = m.astype(np.float32)
    near = grow(grow(m))
    far = grow(grow(grow(near)))
    glow[far & ~near] = 0.22
    glow[near & ~m] = 0.5
    v = (glow * 255).astype(np.uint8)
    return Image.fromarray(np.dstack([v, v, v]))


def main():
    img = Image.open(SRC)
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    for name, box in CUTS.items():
        im = cut(img, box)
        im.save(os.path.join(OUT, f'{name}.png'), optimize=True)
        eyes(im, name).save(os.path.join(OUT, f'{name}-ojne.png'), optimize=True)
        meta[name] = {'w': im.width, 'h': im.height}
        print(f'{name:10s} {im.width}x{im.height}')
    with open(os.path.join(OUT, 'ark.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    # logoen: skalert ned til skjermbruk (900 px bred holder til retina i poengtavla)
    logo = os.path.join(HERE, 'logo.webp')
    if os.path.exists(logo):
        im = Image.open(logo).convert('RGBA')
        w = 900
        im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(os.path.join(OUT, 'logo.png'), optimize=True)
        print('logo       900 bred')


if __name__ == '__main__':
    main()
