# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow", "numpy", "scipy"]
# ///
"""Several poses of an existing character in one paid image, cut down to game sprites.

  uv run --env-file .env tools/art/poses.py gen striker-run /tmp/striker-run.png
  uv run tools/art/poses.py cut striker-run /tmp/striker-run.png /tmp/out --scale 0.22

`gen` sends the current sprites as the reference, so the character stays the same. Every run is one paid image and never retries.
`cut` writes the sprites, prints their lines for data/sprites.js and makes compare.png: old sprites on top, new ones below.
Tune --scale until both rows have the same head size.
"""
import argparse, base64, io, json, os, re, urllib.error, urllib.request, uuid
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ASSETS = Path(__file__).parents[2] / "public/assets"

LEGS = """The legs are the point of this sheet. Near leg = the one closest to the viewer. Clearly different legs in every figure:
1 contact: near leg stretched far forward, heel landing; far leg stretched far back.
2 down: weight on the bent near leg, body at its lowest; far foot lifted behind.
3 passing: near leg straight under the body; far knee swinging past it, foot tucked up.
4 flight: near leg pushes off behind; far knee high in front, both feet off the ground, body at its highest.
5 contact: far leg stretched far forward, heel landing; near leg stretched far back.
6 down: weight on the bent far leg, body at its lowest; near foot lifted behind.
7 passing: far leg straight under the body; near knee swinging past it, foot tucked up.
8 flight: far leg pushes off behind; near knee high in front, both feet off the ground, body at its highest."""
JUMP = """One vertical jump, in this order:
1 take-off: deep crouch, both feet on the ground, about to spring up.
2 rising: body stretched long, legs trailing straight below, hair and cloth pressed down by the speed.
3 near the top: knees starting to pull up, body upright.
4 apex: knees tucked high, weightless, hair and cloth floating.
5 falling: legs reaching down for the ground, slightly apart, hair and cloth blown upwards.
6 landing: deep crouch, both feet planted, one hand low for balance, cloth settling."""
MOB = """In this order:
1 to 4, a heavy prowling walk cycle: (1) near leg forward, far leg back; (2) near leg straight under the body, far knee passing; (3) far leg forward, near leg back; (4) far leg straight under the body, near knee passing. The weapon is carried low and hardly moves.
5 hit: recoiling from a blow to the chest, head and torso thrown back to the left, front foot lifted, weapon still in hand.
6 the relaxed idle stance of the first reference figure, copied unchanged."""
FOE = """In this order:
1 relaxed idle stance, both feet on the ground, weapon held low.
2 to 5, a heavy prowling walk cycle: (2) near leg forward, far leg back; (3) near leg straight under the body, far knee passing; (4) far leg forward, near leg back; (5) far leg straight under the body, near knee passing. The weapon hardly moves.
6 wind-up: {windup}
7 attack: {attack}
8 hit: recoiling from a blow to the chest, head and torso thrown back to the left, front foot lifted, weapon still in hand."""

WHO = {
    "swordsman": "short black hair, bare muscular arms, red scarf, black sleeveless leather coat with tails, black trousers and boots, one huge plain steel greatsword",
    "striker": "white hair in a high ponytail, white sleeveless fighting top with navy-blue trim and sash, short navy-and-white skirt over shorts, blue-and-gold arm guards, golden-brown armoured boots, no weapon",
    "ranger": "short pale-blond hair, long dark-crimson coat with tails over a dark outfit, black trousers and boots, a silver revolver in each hand",
    "mage": "wide pointed violet witch hat, very long white hair, dark-violet robe dress and cape, black boots, one long staff-broom with straw bristles at one end and a pale-cyan crescent moon at the other",
    "goblin": "stocky green-skinned goblin, dark-red cloth cap, leather armour with a bone shoulder pad, red loincloth, one broad notched steel machete",
    "skeleton": "undead knight, grey horned helmet over a skull face, heavy grey plate armour, dark-red tattered cape and cloth, one steel battle axe and one round steel shield",
}
# More looks for a common enemy: which enemy it is, and what is new about it. Same size and kind of weapon, because the hitboxes stay the same
SWING = ("the weapon raised high behind the head, body coiled back.", "a deep lunge to the right, the weapon at full reach in front at chest height.")
SHOOT = ("the bow raised level, an ice arrow drawn all the way back.", "the arrow has just left: bow arm stretched out to the right, bowstring hand open behind the head, no arrow.")
THRUST = ("the spear drawn far back, level, its tip pointing right.", "a deep lunge to the right, the spear thrust out level at full reach at chest height.")
SKINS = {
    "goblin_ash": ("goblin", "a scrawny ash-grey goblin scavenger with a ragged mustard-yellow hood and torn scarf, orange eyes, long ears sticking out of the hood, patched brown leather vest, bandaged forearms, one broad rusty cleaver", SWING),
    "goblin_bone": ("goblin", "a dark teal-skinned goblin war-dancer wearing a horned beast skull as a helmet, white bone-stripe war paint, a fur collar, purple loincloth, bone bracelets, one jagged curved bone sword", SWING),
    "skeleton_rust": ("skeleton", "an undead executioner in rusted bronze plate armour, a closed bucket helmet with a narrow glowing green eye slit and no horns, ragged moss-green hood and cape, one long-handled heavy executioner's axe held in both hands, no shield", SWING),
    "skeleton_ember": ("skeleton", "a charred black skeleton warrior with ember-orange glowing cracks in its bones, bare skull with a broken iron crown, spiked black iron pauldrons, torn dark-blue cloth, one single-bladed battle axe and one tall narrow iron shield", SWING),
    "wraith_antler": ("wraith", "a floating spectral huntress with a pale deer skull mask with antlers, ragged moon-white cloak over dark violet robes that dissolve into mist instead of legs, violet glowing eyes, one long recurve bow of pale violet ice", SHOOT),
    "frost_knight_wolf": ("frost_knight", "a frozen northern warrior with a white wolf pelt over head and shoulders, dark teal scale armour crusted with ice, long ice-white beard, bronze belt and bracers, one long spear with a broad jagged ice blade", THRUST),
}
HOLD = {
    "swordsman-run": "He leans forward and drags the greatsword low behind him on the left with one hand, blade pointing back and down, at nearly the same angle in all figures. The other arm swings with the stride. Scarf and coat tails stream behind and flutter a little differently each time.",
    "striker-run": "A fast sprint, leaning forward, fists clenched, both arms pumping opposite to the legs. The ponytail and sash stream behind and flutter a little differently each time.",
    "ranger-run": "A light-footed sprint, leaning forward. The front revolver points ahead at chest height, the other is held low behind; both hardly move. The coat tails stream behind and flutter a little differently each time.",
    "mage-run": "She rides the staff-broom through the air like in the second reference figure, seated, bristles behind her on the left, crescent moon in front on the right. The staff-broom keeps the same angle and length in every figure.",
    "swordsman-jump": "The greatsword rests over his shoulder behind his head, held with both hands as in the second reference figure, at nearly the same angle throughout.",
    "striker-jump": "Fists up in a fighting guard throughout.",
    "ranger-jump": "Both revolvers stay in hand, the front one pointing ahead to the right.",
    "mage-jump": "She holds the staff-broom diagonally beside her, bristles low on the left, crescent moon high on the right, at nearly the same angle throughout. She does not ride it.",
}
FLIGHT = """An 8-step looping flight cycle: the body rises gently over figures 1 to 4 and sinks again over 5 to 8, knees swaying slightly.
Hair, cape, hat tip and bristles ripple in a wave that travels backwards and joins up again from 8 to 1. Everything else stays still."""


def job(name):
    who, kind = name.rsplit("-", 1)
    if kind == "foe":
        base, _, (windup, attack) = SKINS[who]
        return base, ["idle", "atk"], 4, 8, FOE.format(windup=windup, attack=attack), ("magenta", (255, 0, 255)), ["idle", "walk0", "walk1", "walk2", "walk3", "windup", "atk", "hurt"]
    refs = {"run": ["idle0", "run0", "run1"], "jump": ["idle0", "jump", "atk1"], "mob": ["idle", "atk"]}[kind]
    cols, count = (4, 8) if kind == "run" else (3, 6)
    poses = FLIGHT if name == "mage-run" else {"run": LEGS, "jump": JUMP, "mob": MOB}[kind]
    # The key colour must not occur on the character
    key = ("magenta", (255, 0, 255)) if who in ("swordsman", "striker", "goblin", "skeleton") else ("green", (0, 255, 0))
    out = [f"{ {'run': 'run', 'jump': 'jump'}[kind]}{i}" for i in range(count)] if kind != "mob" else ["walk0", "walk1", "walk2", "walk3", "hurt", None]
    return who, refs, cols, count, poses, key, out


def prompt(name):
    who, _, cols, count, poses, key, _ = job(name)
    if name.endswith("-foe"):
        intro = f"""Sprite sheet for a 2D side-scrolling action game: {count} poses of ONE new enemy: {SKINS[name[:-4]][1]}. Thin very dark outline.
It is the same kind of enemy as in the reference, with the same height, build and head size, but clearly somebody else: do not copy the reference's face, headgear, clothes or colours. It looks identical in all {count} figures.
Pose 7 is the widest: draw all figures small enough that it fits its cell, weapon included."""
    else:
        intro = f"""Sprite sheet for a 2D side-scrolling action game: {count} poses of the EXACT same character as in the reference.
Keep the identity unchanged in every figure: {WHO[who]}, thin very dark outline. Same face, body proportions, clothes and colours as the reference."""
    return f"""{intro}
Layout: a grid of {cols} columns and 2 rows, exactly {count} full-body figures, read left to right, top row first. Every figure faces right, has the same scale and head size, and is centred in its cell with wide empty gaps. Nothing overlaps, touches or crosses into another cell.
{HOLD.get(name, "")}
{poses}
Same art style and pixel size as the reference: crisp hi-bit pixel art, large visible square pixels, limited palette, dark outlines, no blur, no smooth gradients. Light from the upper left.
The background is one flat solid {key[0]} everywhere, with no shadow, ground line, dust, glow, text, numbers or frame. No {key[0]} on the character."""


def reference(name):
    who, refs, *_, key, _ = job(name)
    im = Image.new("RGB", (1536, 864), key[1])
    for k, n in enumerate(refs):
        s = Image.open(ASSETS / who / f"{n}.png").convert("RGBA")
        z = min(6, (1536 // len(refs) - 20) // s.width)
        s = s.resize((s.width * z, s.height * z), Image.NEAREST)
        w = 1536 // len(refs)
        im.paste(s, (k * w + (w - s.width) // 2, 700 - s.height), s)
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


def gen(name, out):
    base, token = os.environ.get("AI_BASE_URL", "").strip().rstrip("/"), os.environ.get("AI_API_KEY")
    if not base or not token:
        raise SystemExit("缺少 AI_BASE_URL 或 AI_API_KEY，请加上 --env-file .env")
    mark = uuid.uuid4().hex
    fields = {"model": os.environ.get("AI_IMAGE_MODEL") or "gpt-image-2.6-sunburst", "prompt": prompt(name), "size": "1536x864", "quality": "high"}
    body = b"".join(f'--{mark}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items())
    body += f'--{mark}\r\nContent-Disposition: form-data; name="image"; filename="reference.png"\r\nContent-Type: image/png\r\n\r\n'.encode()
    body += reference(name) + f"\r\n--{mark}--\r\n".encode()
    req = urllib.request.Request(f"{base}/images/edits", body, {
        "Authorization": f"Bearer {token}", "Content-Type": f"multipart/form-data; boundary={mark}", "User-Agent": "sprite-tool"})
    try:
        with urllib.request.urlopen(req, timeout=300) as res:
            data = json.load(res)
    except urllib.error.HTTPError as err:
        raise SystemExit(f"出图失败 {err.code}：{err.read()[:500].decode(errors='replace')}")
    if not (data.get("data") or [{}])[0].get("b64_json"):
        raise SystemExit(f"接口没有返回图片：{str(data)[:500]}")
    Path(out).write_bytes(base64.b64decode(data["data"][0]["b64_json"]))
    print(out)


def foot_x(who, name):
    """How far the middle of a sprite's pixels lies ahead of its foot anchor in data/sprites.js."""
    text = (ASSETS.parent / "js/data/sprites.js").read_text()
    group = re.search(rf"^  {who}: \{{\n(.*?)^  \}},", text, re.M | re.S)[1]
    ax = float(re.search(rf"^    {name}: .*\bax: ([\d.]+)", group, re.M)[1])
    return np.where(np.array(Image.open(ASSETS / who / f"{name}.png").convert("RGBA"))[..., 3] > 0)[1].mean() - ax


def cut(name, src, out, scale):
    who, refs, cols, count, _, key, names = job(name)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    # Colours and outline come from the sprites of the character that are already in the game
    old = [np.array(Image.open(ASSETS / who / f"{n}.png").convert("RGBA")) for n in dict.fromkeys(["idle0" if who in WHO and who not in ("goblin", "skeleton") else "idle", *refs])]
    pal = np.unique(np.concatenate([o[o[..., 3] == 255][:, :3] for o in old]), axis=0).astype(float)
    foe = name.endswith("-foe")
    edge = Counter()
    for o in old:
        m = o[..., 3] > 0
        edge.update(map(tuple, o[m & ~ndimage.binary_erosion(np.pad(m, 1))[1:-1, 1:-1]][:, :3].tolist()))
    line = edge.most_common(1)[0][0]

    im = Image.open(src)
    a = np.array(im.convert("RGBA")).astype(float)
    if im.mode != "RGBA" or a[..., 3].min() > 0:  # not cut out by the service: key the background
        a[..., 3] = np.where(np.abs(a[..., :3] - key[1]).sum(-1) < 160, 0, 255)
    if foe:  # somebody new: its own colours, as many as the other enemies have
        solid = a[ndimage.binary_erosion(a[..., 3] > 200, iterations=3)][:, :3].astype(np.uint8)
        # MAXCOVERAGE keeps small bright details such as glowing eyes, which MEDIANCUT averages away
        few = Image.fromarray(solid[None]).quantize(64, Image.Quantize.MAXCOVERAGE, kmeans=3)
        pal = np.array(few.getpalette()[:192], float).reshape(-1, 3)
    H, W = a.shape[:2]
    # A weapon may reach a little over the edge of its cell, so look a bit further to both sides
    cw, ch, side, sprites = W / cols, H / 2, round(W / cols / 6), []
    a = np.pad(a, ((0, 0), (side, side), (0, 0)))
    for n in range(count):
        r, c = divmod(n, cols)
        cell = a[round(r * ch):round((r + 1) * ch), round(c * cw):round((c + 1) * cw) + 2 * side]
        lab, k = ndimage.label(ndimage.binary_opening(cell[..., 3] > 200, iterations=2))
        if not k:
            raise SystemExit(f"第 {n + 1} 格是空的")
        m = lab == np.argmax(ndimage.sum(lab > 0, lab, range(1, k + 1))) + 1
        if m[0].any() or m[:, 0].any() or m[:, -1].any() or m[-1].any():
            print(f"注意：第 {n + 1} 格的图碰到了格子边缘")
        size = (round(cell.shape[1] * scale), round(cell.shape[0] * scale))
        shrink = lambda z: np.array(Image.fromarray(z.astype(np.float32)).resize(size, Image.BOX))
        cover = shrink(m)
        rgb = np.stack([shrink(cell[..., i] * m) / np.maximum(cover, 1e-6) for i in range(3)], -1)
        q = pal[(((rgb[:, :, None] - pal[None, None]) ** 2) * [0.9, 1.2, 0.7]).sum(-1).argmin(-1)]
        f = np.pad(np.dstack([q, (cover > 0.5) * 255]).astype(np.uint8), ((2, 2), (2, 2), (0, 0)))
        m = f[..., 3] > 0
        f[ndimage.binary_dilation(m) & ~m] = (*line, 255)
        ys, xs = np.where(f[..., 3] > 0)
        sprites.append((f[ys.min():ys.max() + 1, xs.min():xs.max() + 1], xs.min(), ys.max(), xs.mean()))

    # The feet stand where they stood in the most similar old sprite, and all figures keep their place in the cell
    pair, like = {"run": (0, "run0"), "jump": (2, "jump"), "mob": (5, "idle"), "foe": (0, "idle")}[name.rsplit("-", 1)[1]]
    foot = sprites[pair][3] - foot_x(who, like)
    feet = [foot] * count
    if foe:  # drawn less evenly than a known character: line up the walk by head and chest, the rest by the legs
        def legs(f):
            return np.where(f[int(len(f) * 0.7):, :, 3] > 0)[1].mean()
        def top(f):
            out = np.zeros((30, 400))
            out[:, 100:100 + f.shape[1]] = f[:30, :, 3] > 0
            return out
        idle = sprites[0][0]
        for n, (f, x0, _, _) in enumerate(sprites):
            shift = max(range(-40, 41), key=lambda d: (np.roll(top(f), d, 1) * top(idle)).sum()) if names[n].startswith("walk") else 0
            feet[n] = x0 + (legs(idle) - shift if shift or names[n].startswith("walk") else legs(f))
    ground = [max(s[2] for s in sprites[r * cols:(r + 1) * cols]) for r in range(2)]
    lifts = [int(ground[n // cols] - s[2]) for n, s in enumerate(sprites)]
    if name == "mage-run":
        lifts = [4] * count  # render.js does the hovering
    elif name.endswith("-jump"):  # the game moves the body up and down: only pulled-up knees count here
        for a, b in ((1, 2), (3, 4)):
            low = min(lifts[a], lifts[b])
            lifts[a], lifts[b] = lifts[a] - low, lifts[b] - low
    sheet = Image.new("RGB", (124 * count, 250), (74, 74, 86))
    for k, o in enumerate(old):
        sheet.paste(Image.fromarray(o), (k * 124 + 8, 114 - o.shape[0]), Image.fromarray(o))
    for n, (s, x0, _, _) in enumerate(sprites):
        sprite, ax = Image.fromarray(s), feet[n] - x0
        sheet.paste(sprite, (round(n * 124 + 50 - ax), 244 - lifts[n] - s.shape[0]), sprite)
        if names[n]:
            sprite.save(out / f"{names[n]}.png", optimize=True)
            print(f"    {names[n]}: {{ w: {s.shape[1]}, h: {s.shape[0]}, ax: {round(ax * 2) / 2:.1f}, ay: {s.shape[0] - 1 + lifts[n]:.1f} }},")
    sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).save(out / "compare.png")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("gen"); g.add_argument("name"); g.add_argument("out")
    c = sub.add_parser("cut"); c.add_argument("name"); c.add_argument("src"); c.add_argument("out"); c.add_argument("--scale", type=float, default=0.22)
    o = p.parse_args()
    gen(o.name, o.out) if o.cmd == "gen" else cut(o.name, o.src, o.out, o.scale)
