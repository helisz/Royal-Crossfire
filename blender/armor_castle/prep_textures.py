"""Extract the source 2K knight armor textures and derive a subtle detail
normal map from the base-colour luminance (the authored normal map is flat).
Outputs:
  game/    base 1024, normal 512, orm 512   (mobile / default)
  game_hd/ base 2048, normal 1024, orm 1024 (desktop / high-end)
Run: python3 blender/armor_castle/prep_textures.py
"""
import io
import json
import os
import struct
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "armor_source.glb")
GAME = os.path.join(HERE, "game")
HD = os.path.join(HERE, "game_hd")
os.makedirs(GAME, exist_ok=True)
os.makedirs(HD, exist_ok=True)


def read_glb_images(path):
    d = open(path, "rb").read()
    off = 12
    cl, _ = struct.unpack("<II", d[off:off + 8]); off += 8
    j = json.loads(d[off:off + cl]); off += cl
    bl, _ = struct.unpack("<II", d[off:off + 8]); off += 8
    b = d[off:off + bl]
    imgs = []
    for im in j["images"]:
        bv = j["bufferViews"][im["bufferView"]]
        raw = b[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
        imgs.append(Image.open(io.BytesIO(raw)).convert("RGB"))
    return imgs, j["materials"][0]


def synth_normal(base: Image.Image, size: int, strength: float = 2.6) -> Image.Image:
    """Bump-from-luminance normal map: adds plate seams, cloth folds and wear relief."""
    im = base.resize((size, size), Image.LANCZOS)
    gray = np.asarray(im, dtype=np.float32) @ np.array([0.299, 0.587, 0.114], dtype=np.float32) / 255.0
    gimg = Image.fromarray((gray * 255).clip(0, 255).astype(np.uint8))
    # Remove broad lighting, keep mid/high frequency surface detail.
    lo = np.asarray(gimg.filter(ImageFilter.GaussianBlur(radius=size * 0.035)), dtype=np.float32) / 255.0
    hi = np.asarray(gimg.filter(ImageFilter.GaussianBlur(radius=size * 0.004)), dtype=np.float32) / 255.0
    height = (hi - lo) * 1.6 + (hi - np.asarray(gimg, dtype=np.float32) / 255.0) * 0.35
    # Light smoothing to avoid noisy 1px gradients.
    h_img = Image.fromarray(((height - height.min()) / max(1e-5, height.max() - height.min()) * 255).astype(np.uint8))
    height = np.asarray(h_img.filter(ImageFilter.GaussianBlur(radius=0.8)), dtype=np.float32) / 255.0
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    nx = -dx * strength * size / 256.0
    ny = dy * strength * size / 256.0   # OpenGL (+Y up)
    nz = np.ones_like(nx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / ln, ny / ln, nz / ln], axis=-1)
    # Blend mostly toward flat normal so the derived relief stays subtle.
    flat = np.array([0.0, 0.0, 1.0], dtype=np.float32)
    n = flat[None, None, :] * 0.35 + n * 0.65
    n /= np.sqrt((n * n).sum(-1, keepdims=True))
    rgb = ((n * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8)
    return Image.fromarray(rgb, "RGB")


def main():
    imgs, mat = read_glb_images(SRC)
    texs = json.loads("[]")
    # Image order is base, ORM, normal (verify by channel statistics if needed).
    stats = [np.asarray(im.resize((16, 16)), dtype=np.float32).reshape(-1, 3).mean(0) for im in imgs]
    base_idx = max(range(len(imgs)), key=lambda i: float(stats[i].max() - stats[i].min()) * 0 + abs(stats[i][0] - stats[i][2]) * 0.0)
    # Explicit mapping from material textures.
    d = open(SRC, "rb").read(); off = 12
    cl, _ = struct.unpack("<II", d[off:off + 8]); off += 8
    j = json.loads(d[off:off + cl])
    textures = j["textures"]
    def src_index(tex_ref):
        t = textures[tex_ref["index"]]
        return t.get("source", t.get("extensions", {}).get("EXT_texture_webp", {}).get("source"))
    base = imgs[src_index(mat["pbrMetallicRoughness"]["baseColorTexture"])]
    orm = imgs[src_index(mat["pbrMetallicRoughness"]["metallicRoughnessTexture"])]
    for folder, base_sz, detail_sz in ((GAME, 1024, 512), (HD, 2048, 1024)):
        base.resize((base_sz, base_sz), Image.LANCZOS).save(os.path.join(folder, "armor_base.png"))
        orm.resize((detail_sz, detail_sz), Image.LANCZOS).save(os.path.join(folder, "armor_orm.png"))
        synth_normal(base, detail_sz).save(os.path.join(folder, "armor_normal.png"))
        print(folder, "base", base_sz, "normal/orm", detail_sz, "ok")


if __name__ == "__main__":
    main()
