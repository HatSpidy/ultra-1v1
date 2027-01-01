"""How the pictures in public/tex were made. Needs Python with numpy and Pillow, and curl.
    python3 tools/textures.py <folder for the downloads>
Fetches the originals from Poly Haven (CC0), evens out their colours and saves them small."""
import json, os, subprocess, sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tex', '')
SRC = os.path.join(sys.argv[1], '')
LUMA = np.array([.2126, .7152, .0722])
# id: share of the saturation kept, average brightness wanted (None: leave), contrast
SURFACES = {
    'damaged_concrete_floor': (.7, .16, 1.25), 'worn_corrugated_iron': (1, .2, 1.1), 'rusty_metal_04': (1, None, 1), 'concrete_layers_02': (.6, .26, 1.2),
    'metal_plate': (.7, .2, 1), 'asphalt_04': (.4, .1, 1.2), 'concrete_tile_facade': (.5, .14, 1.3), 'concrete_wall_004': (.5, .3, 1.2), 'snow_02': (.5, .78, .45),
    'stone_wall_05': (.35, .3, 1.1), 'marble_rock_02': (.15, .5, 1.1), 'marble_01': (.3, .55, 1.4), 'blue_metal_plate': (0, .5, .75), 'metal_plate_02': (.5, .2, 1),
}
# file: id, colour cast, contrast
SKIES = {
    'sky_foundry': ('belfast_sunset_puresky', (1.5, .9, .47), 1.35),
    'sky_city': ('rooftop_night', (.95, .8, 1.5), 1.15),
    'sky_ice': ('table_mountain_1_puresky', (1, 1, 1), .85),
}

def linear(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def srgb(a): return np.where(a <= .0031308, a * 12.92, 1.055 * np.clip(a, 1e-9, None) ** (1 / 2.4) - .055)
def picture(a): return Image.fromarray((srgb(np.clip(a, 0, 1)) * 255 + .5).astype('uint8'))

def fetch(id, pick, name):
    path = SRC + name
    if not os.path.exists(path):
        files = json.loads(subprocess.run(['curl', '-sf', 'https://api.polyhaven.com/files/' + id], capture_output=True, check=True).stdout)
        for key in pick: files = files[key]
        subprocess.run(['curl', '-sf', files['url'], '-o', path], check=True)
    return path

def radiance(path):  # reads a run-length coded .hdr picture
    data = open(path, 'rb').read()
    start = data.index(b'\n\n') + 2; end = data.index(b'\n', start)
    _, h, _, w = data[start:end].split(); h, w = int(h), int(w)
    data = data[end + 1:]; raw = np.frombuffer(data, 'uint8'); out = np.zeros((h, w, 4), 'uint8'); k = 0
    for y in range(h):
        k += 4
        for c in range(4):
            x = 0
            while x < w:
                n = data[k]
                if n > 128: out[y, x:x + n - 128, c] = data[k + 1]; x += n - 128; k += 2
                else: out[y, x:x + n, c] = raw[k + 1:k + 1 + n]; x += n; k += n + 1
    return out[..., :3] * np.exp2(out[..., 3:].astype(float) - 136)

for id, (keep, want, contrast) in SURFACES.items():
    path = {n: fetch(id, [key, '1k', 'jpg'], f'{id}_{n}.jpg') for key, n in (('Diffuse', 'd'), ('nor_gl', 'n'), ('arm', 'a'))}
    a = linear(np.asarray(Image.open(path['d']).convert('RGB'), float) / 255)
    grey = (a @ LUMA)[..., None]; a = grey + (a - grey) * keep
    mean = a.mean((0, 1)); a = mean * (np.clip(a, 1e-5, None) / mean) ** contrast
    if want: a *= want / (a.mean((0, 1)) @ LUMA)
    print(id, 'average', np.clip(a, 0, 1).mean((0, 1)).round(3))  # goes into scenery.js
    picture(a).save(f'{OUT}{id}_d.webp', quality=87, method=6)
    Image.open(path['n']).convert('RGB').save(f'{OUT}{id}_n.webp', quality=93, method=6)
    Image.open(path['a']).convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{OUT}{id}_a.webp', quality=90, method=6)

# skies: only what is above the horizon, stored at a quarter of their brightness so that 4 times white still fits
for name, (id, cast, contrast) in SKIES.items():
    a = radiance(fetch(id, ['hdri', '4k', 'hdr'], id + '.hdr'))[:1024]
    a = np.clip(a / np.median(a), 1e-4, None)
    a = a * (a @ LUMA)[..., None] ** (contrast - 1) * np.array(cast)
    picture(a / 4).save(f'{OUT}{name}.webp', quality=86, method=6)
