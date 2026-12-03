# Builds the sample content list in the Engine³ repo: samples/index.json, with the files it points at.
# usage: python3 mksamples.py <repo folder> <folder of .cubenodes> <folder of visual thumbnails> <igloo-content checkout>
import json, os, shutil, subprocess, sys
from PIL import Image

repo, visdir, thumbdir, igloo = sys.argv[1:5]
out = os.path.join(repo, 'samples')
for sub in ('visuals', 'media', 'thumbs'):
    os.makedirs(os.path.join(out, sub), exist_ok=True)
APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app', 'samples', 'content')
PAGES = 'https://bfc-chrisgreen.github.io/igloo-content/Built-Games/'

def slug(s):
    return ''.join(c.lower() if c.isalnum() else '-' for c in s).strip('-')

def thumb_from(img, name):
    """a 480 x 270 card picture, the image covering it"""
    im = img.convert('RGB')
    w, h = im.size
    k = max(480 / w, 270 / h)
    im = im.resize((max(480, round(w * k)), max(270, round(h * k))), Image.LANCZOS)
    x, y = (im.width - 480) // 2, (im.height - 270) // 2
    im.crop((x, y, x + 480, y + 270)).save(os.path.join(out, 'thumbs', name), quality=84)
    return 'thumbs/' + name

def icon_thumb(png, name):
    """a square icon on a dark card"""
    card = Image.new('RGB', (480, 270), (14, 14, 16))
    ic = Image.open(png).convert('RGBA').resize((230, 230), Image.LANCZOS)
    card.paste(ic, (125, 20), ic)
    card.save(os.path.join(out, 'thumbs', name), quality=86)
    return 'thumbs/' + name

groups = [
    {'id': 'igloo', 'title': 'Igloo games', 'desc': 'The B&FC Igloo games. They fill the whole room and run on the cube as 360 pages.'},
    {'id': 'visuals', 'title': 'Visuals', 'desc': 'Node networks: moving art for the whole room or a box. Open one in the node editor to see how it is made.'},
    {'id': 'cube', 'title': 'Cube builds', 'desc': 'Made for the half-cube: each surface drawn from where you stand.'},
    {'id': 'media', 'title': 'Pictures, video and 3D', 'desc': '360 pictures, test patterns and 3D models for checking a setup.'},
]
items = []

# Igloo games, straight from their own site so they are always the newest build
games = json.load(open(os.path.join(igloo, 'web', 'games.json')))['games']
for g in games:
    f = os.path.join(igloo, 'Built-Games', g['id'] + '.html')
    icon = os.path.join(igloo, 'Built-Games', 'Icons', g['id'] + '.png')
    items.append({
        'id': 'igloo/' + g['id'], 'group': 'igloo', 'name': g['title'], 'kind': 'web360',
        'desc': g.get('about', '') + (' About ' + g['length'] + '.' if g.get('length') else ''),
        'folder': '360', 'save': g['title'].replace(':', ' -') + '.html', 'file': PAGES + g['id'] + '.html',
        'size': os.path.getsize(f) if os.path.exists(f) else 0,
        'thumb': icon_thumb(icon, 'igloo-' + g['id'] + '.jpg') if os.path.exists(icon) else None,
    })

# visuals: every node editor example, with a picture of it
for fn in sorted(os.listdir(visdir)):
    if not fn.endswith('.cubenodes'):
        continue
    name = fn[:-10]
    data = json.load(open(os.path.join(visdir, fn)))
    shutil.copy(os.path.join(visdir, fn), os.path.join(out, 'visuals', fn))
    t = os.path.join(thumbdir, name + '.jpg')
    th = None
    if os.path.exists(t):
        shutil.copy(t, os.path.join(out, 'visuals', name + '.jpg'))
        th = 'visuals/' + name + '.jpg'
    items.append({'id': 'visual/' + slug(name), 'group': 'visuals', 'name': name, 'kind': 'visual', 'desc': data.get('description', ''),
                  'folder': 'visuals', 'save': fn, 'file': 'visuals/' + fn, 'size': os.path.getsize(os.path.join(visdir, fn)), 'thumb': th})

# what ships with the app, so anything deleted can be fetched again
BUNDLED = [
    ('cube', 'Starfall Lake.html', 'cube', 'cube', 'A night lake under a sky of falling stars. Light the beacons, release lanterns and call shooting stars.'),
    ('360', 'Aurora over the sea.jpg', 'media', 'pano', 'A 360 picture of the northern lights over the sea.'),
    ('360', 'Test grid.jpg', 'media', 'pano', 'A 360 grid with labelled directions, for checking that a setup lines up.'),
    ('360', 'Rotating test grid.mp4', 'media', 'pano', 'The 360 test grid turning slowly, for checking video playback and smoothness.'),
    ('360', 'Panorama sample (360 x 60).jpg', 'media', 'pano', 'A wide panorama that covers a band of the room rather than all of it.'),
    ('flat', 'Test card.png', 'media', 'flat', 'A test card for checking each screen\'s position, size and colour.'),
    ('flat', 'Test video with sound.mp4', 'media', 'flat', 'A short video with sound, for checking playback and audio.'),
    ('3d', 'Toy car.glb', 'media', 'model', 'A detailed toy car model to spin and look at.'),
    ('3d', 'Server room.glb', 'media', 'model', 'A server room you can walk round.'),
]
for folder, fn, grp, kind, desc in BUNDLED:
    src = os.path.join(APP, folder, fn)
    if not os.path.exists(src):
        continue
    shutil.copy(src, os.path.join(out, 'media', fn))
    name = os.path.splitext(fn)[0]
    th = None
    ext = os.path.splitext(fn)[1].lower()
    if ext in ('.jpg', '.png'):
        th = thumb_from(Image.open(src), slug(name) + '.jpg')
    elif ext == '.mp4':
        tmp = '/tmp/frame.png'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', '1', '-i', src, '-frames:v', '1', tmp], check=False)
        if os.path.exists(tmp):
            th = thumb_from(Image.open(tmp), slug(name) + '.jpg'); os.remove(tmp)
    items.append({'id': 'media/' + slug(name), 'group': grp, 'name': name, 'kind': kind, 'desc': desc,
                  'folder': folder, 'save': fn, 'file': 'media/' + fn, 'size': os.path.getsize(src), 'thumb': th})

for it in items:
    if not it.get('thumb'):
        it.pop('thumb', None)
json.dump({'version': 1, 'groups': groups, 'items': items}, open(os.path.join(out, 'index.json'), 'w'), indent=1, ensure_ascii=False)
print(len(items), 'samples')
