#!/usr/bin/env python3
# makes the photos page from the originals in photos/, one folder per semester:  photos/y2-s1/  photos/y1-s2/  ...
# drop pictures in (iPhone HEIC is fine), put the album's password in password.txt in there, then run:  npm run photos
#
# the site and its code are public, so the photos are encrypted here and the browser unlocks them with the password.
# the originals, the passwords and the descriptions never leave this computer (photos/ isn't in git). the copies that
# ship are smaller, with the location, date and camera info stripped out, in the order they were taken.
# needs:  pip3 install pillow cryptography
import base64, hashlib, hmac, io, json, os, re, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageCms, ImageOps
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

FROM, LIST, OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'photos'), Path('src/_data/photos.json'), Path('media/photos')
KINDS = {'.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.tif', '.tiff', '.avif'}
SRGB = ImageCms.createProfile('sRGB')
ALTS, ROUNDS = FROM / 'descriptions.json', 600_000
alts = json.loads(ALTS.read_text()) if ALTS.exists() else {}
salts = {s['id']: s['salt'] for s in (json.loads(LIST.read_text()) if LIST.exists() else []) if 'salt' in s}


def lock(key, data):
    # the nonce comes from the contents, so a photo that didn't change makes the same file again
    nonce = hmac.new(key, b'nonce' + data, 'sha256').digest()[:12]
    return nonce + AESGCM(key).encrypt(nonce, data, None)


def mosaic(im):
    # the album cover anyone can see: 12 blocks across, too few to recognize anybody
    im = ImageOps.fit(im, (12, 12), Image.BOX)
    out = io.BytesIO()
    im.save(out, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()


def shrink(file, folder, key):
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
    secret = hmac.new(key, name.encode(), 'sha256').hexdigest()[:12]
    for tag, box in (('', (1800, 1800)), ('-s', (640, 1600))):
        copy = im.copy()
        copy.thumbnail(box, Image.LANCZOS)
        copy.info = {}
        out = io.BytesIO()
        copy.save(out, 'WEBP', quality=80, method=5)
        (folder / f'{secret}{tag}.bin').write_bytes(lock(key, out.getvalue()))
    if not alts.get(name):
        print('no description yet:', file.name, name)
    return taken, file.name.lower(), {'file': secret, 'w': im.width, 'h': im.height, 'alt': alts.get(name, '')}, mosaic(im)


semesters = []
for d in sorted((d for d in FROM.glob('*') if d.is_dir()), reverse=True):
    m = re.fullmatch(r'y(\d)-s([12])', d.name.lower())
    if not m:
        print('skipped folder (name it like y2-s1):', d.name)
        continue
    y, s = map(int, m.groups())
    word = d / 'password.txt'
    word = word.read_text().strip().lower() if word.exists() else ''
    if not word:
        sys.exit(f'{d.name} needs a password: put one in {d}/password.txt')
    id = d.name.lower()
    salt = bytes.fromhex(salts[id]) if id in salts else os.urandom(16)
    key = hashlib.pbkdf2_hmac('sha256', word.encode(), salt, ROUNDS)
    folder = OUT / id
    folder.mkdir(parents=True, exist_ok=True)
    skip = d / 'skip.txt'  # file names to leave off the site, one per line
    skip = {'skip.txt', 'password.txt', *(skip.read_text().splitlines() if skip.exists() else [])}
    files = [f for f in sorted(d.iterdir()) if not f.name.startswith('.') and f.name not in skip]
    for f in files:
        if f.suffix.lower() not in KINDS:
            print('skipped, not a photo:', f.name)
    with ThreadPoolExecutor(4) as pool:
        done = sorted(pool.map(lambda f: shrink(f, folder, key), [f for f in files if f.suffix.lower() in KINDS]), key=lambda r: r[:2])
    photos = list({p['file']: p for _, _, p, _ in done}.values())  # the same picture twice only counts once
    keep = {'list.bin'} | {p['file'] + tag for p in photos for tag in ('.bin', '-s.bin')}
    (folder / 'list.bin').write_bytes(lock(key, json.dumps(photos).encode()))
    for f in folder.iterdir():
        if f.name not in keep:
            f.unlink()
    if photos:
        when = f'fall {2024 + y}' if s == 1 else f'spring {2025 + y}'
        semesters.append({'id': id, 'name': f'[Y{y}] [S{s}]', 'when': when, 'count': len(photos), 'salt': salt.hex(), 'rounds': ROUNDS, 'cover': [c for *_, c in done[:3]]})
    print(d.name, len(photos), 'photos,', sum(p.stat().st_size for p in folder.iterdir()) // 1024, 'KB')

LIST.write_text(json.dumps(semesters, indent=2, ensure_ascii=False) + '\n')
