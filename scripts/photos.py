#!/usr/bin/env python3
# makes the photos page from the originals in photos/, one folder per semester:  photos/y2-s1/  photos/y1-s2/  ...
# drop pictures in (iPhone HEIC is fine), then run:  npm run photos
#
# the originals stay on this computer. the copies that ship are smaller webp files with the location, date and camera
# info stripped out. photos are in the order they were taken. alt text in photos.json is kept when this is rerun
import hashlib, io, json, re, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageCms, ImageOps

FROM, LIST, OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'photos'), Path('src/_data/photos.json'), Path('media/photos')
KINDS = {'.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.tif', '.tiff', '.avif'}
SRGB = ImageCms.createProfile('sRGB')
old = {p['src']: p for s in (json.loads(LIST.read_text()) if LIST.exists() else []) for p in s['photos']}


def shrink(file, folder):
    data = file.read_bytes()
    name = hashlib.sha256(data).hexdigest()[:10]
    if file.suffix.lower() in {'.heic', '.heif', '.avif'}:
        with tempfile.TemporaryDirectory() as t:
            subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '95', str(file), '--out', t + '/a.jpg'], check=True, capture_output=True)
            data = Path(t, 'a.jpg').read_bytes()
    im = Image.open(io.BytesIO(data))
    exif = im.getexif()
    taken = str(exif.get_ifd(0x8769).get(36867) or exif.get(306) or time.strftime('%Y:%m:%d %H:%M:%S', time.localtime(file.stat().st_mtime)))
    if taken < '2025':
        taken = '9999'  # a camera with its clock set wrong. these go last
    profile = im.info.get('icc_profile')
    im = ImageOps.exif_transpose(im)
    if im.mode != 'RGB':
        flat = Image.new('RGB', im.size, 'white')
        flat.paste(im.convert('RGB'), mask=im.convert('RGBA').getchannel('A'))
        im = flat
    elif profile:
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(profile)), SRGB)
    paths = []
    for tag, box in (('', (1800, 1800)), ('-s', (640, 1600))):
        copy = im.copy()
        copy.thumbnail(box, Image.LANCZOS)
        copy.info = {}
        out = folder / f'{name}{tag}.webp'
        copy.save(out, 'WEBP', quality=80, method=5)
        paths.append((out, copy.size))
    src = '/' + paths[0][0].as_posix()
    w, h = paths[0][1]
    return taken, file.name.lower(), {'src': src, 'small': '/' + paths[1][0].as_posix(), 'w': w, 'h': h, 'alt': old.get(src, {}).get('alt', '')}


semesters = []
for d in sorted((d for d in FROM.glob('*') if d.is_dir()), reverse=True):
    m = re.fullmatch(r'y(\d)-s([12])', d.name.lower())
    if not m:
        print('skipped folder (name it like y2-s1):', d.name)
        continue
    y, s = map(int, m.groups())
    folder = OUT / d.name.lower()
    folder.mkdir(parents=True, exist_ok=True)
    skip = d / 'skip.txt'  # file names to leave off the site, one per line
    skip = {'skip.txt', *(skip.read_text().splitlines() if skip.exists() else [])}
    files = [f for f in sorted(d.iterdir()) if not f.name.startswith('.') and f.name not in skip]
    for f in files:
        if f.suffix.lower() not in KINDS:
            print('skipped, not a photo:', f.name)
    with ThreadPoolExecutor(4) as pool:
        done = sorted(pool.map(lambda f: shrink(f, folder), [f for f in files if f.suffix.lower() in KINDS]), key=lambda r: r[:2])
    photos = list({p['src']: p for _, _, p in done}.values())  # the same picture twice only counts once
    keep = {Path(p[k]).name for p in photos for k in ('src', 'small')}
    for f in folder.glob('*.webp'):
        if f.name not in keep:
            f.unlink()
    if photos:
        when = f'fall {2024 + y}' if s == 1 else f'spring {2025 + y}'
        semesters.append({'id': d.name.lower(), 'name': f'[Y{y}] [S{s}]', 'when': when, 'photos': photos})
    print(d.name, len(photos), 'photos,', sum(p.stat().st_size for p in folder.glob('*.webp')) // 1024, 'KB')

LIST.write_text(json.dumps(semesters, indent=2, ensure_ascii=False) + '\n')
