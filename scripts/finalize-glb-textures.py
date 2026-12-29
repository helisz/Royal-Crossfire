#!/usr/bin/env python3
"""Strip unused normal/ORM maps and normalise base-colour image names in our GLBs.

Runs after scripts/repaint-textures.py. The game's toon materials only use
base-colour + occasional emissive maps; keeping stale PBR normal/ORM maps
wasted 45–62% of texture bytes and made Blender PBR previews diverge from the
in-game look. This script removes those maps, prunes orphaned textures/images/
samplers/bufferViews, re-packs the binary buffer and renames base images to
T_<Asset>_BaseColor. Geometry/accessors/skins/animations are preserved.
"""
from __future__ import annotations

import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and version == 2
    offset = 12
    chunks = []
    while offset < length:
        clen, ctype = struct.unpack_from("<I4s", data, offset)
        offset += 8
        chunks.append((ctype, data[offset : offset + clen]))
        offset += clen
    return json.loads(chunks[0][1].decode("utf-8")), chunks[1][1]


def write_glb(path: Path, j: dict, binary: bytes) -> None:
    while len(binary) % 4:
        binary += b"\x00"
    if j.get("buffers"):
        j["buffers"][0]["byteLength"] = len(binary)
    jb = json.dumps(j, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    while len(jb) % 4:
        jb += b" "
    total = 12 + 8 + len(jb) + 8 + len(binary)
    out = bytearray(struct.pack("<4sII", b"glTF", 2, total))
    out += struct.pack("<I4s", len(jb), b"JSON") + jb
    out += struct.pack("<I4s", len(binary), b"BIN\x00") + binary
    path.write_bytes(bytes(out))


def base_name(path: Path, old_name: str) -> str:
    if path.name == 'smg_castle.glb' or old_name in ('bake_base', 'SMG_Castle_BaseColor'):
        return 'T_Rattler_BaseColor'
    stem = old_name
    for suffix in ("_base", "_BaseColor", "_Basecolor"):
        if stem.endswith(suffix):
            stem = stem[: -len(suffix)]
            break
    raw = stem.replace("fp_arms_knight_", "fp_arms_").replace("-", "_")
    parts = [p for p in raw.split("_") if p]
    pascal = "".join(p[:1].upper() + p[1:] for p in parts)
    if "de_castle" in path.name or path.parent.name == "maps":
        asset = "DeCastle"
        if pascal.lower().startswith("decastle"):
            pascal = pascal[8:] or "Atlas"
    else:
        asset = pascal or "Atlas"
        pascal = ""
    return f"T_{asset}_{pascal}_BaseColor" if pascal else f"T_{asset}_BaseColor"


def collect_texture_indices(obj, out: set[int]) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.endswith("Texture") and isinstance(v, dict) and isinstance(v.get("index"), int):
                out.add(v["index"])
            collect_texture_indices(v, out)
    elif isinstance(obj, list):
        for v in obj:
            collect_texture_indices(v, out)


def remap_texture_indices(obj, mapping: dict[int, int]) -> None:
    if isinstance(obj, dict):
        for k, v in list(obj.items()):
            if k.endswith("Texture") and isinstance(v, dict) and isinstance(v.get("index"), int):
                if v["index"] in mapping:
                    v["index"] = mapping[v["index"]]
            remap_texture_indices(v, mapping)
    elif isinstance(obj, list):
        for v in obj:
            remap_texture_indices(v, mapping)


def remap_buffer_views(obj, mapping: dict[int, int], skip_top: bool = False) -> None:
    if isinstance(obj, dict):
        for k, v in list(obj.items()):
            if skip_top and k == "bufferViews":
                continue
            if k == "bufferView" and isinstance(v, int):
                if v in mapping:
                    obj[k] = mapping[v]
            else:
                remap_buffer_views(v, mapping, False)
    elif isinstance(obj, list):
        for v in obj:
            remap_buffer_views(v, mapping, False)


def finalize(path: Path) -> None:
    j, binary = read_glb(path)
    materials = j.get("materials", [])
    for mat in materials:
        pbr = mat.setdefault("pbrMetallicRoughness", {})
        pbr.pop("metallicRoughnessTexture", None)
        mat.pop("normalTexture", None)
        mat.pop("occlusionTexture", None)
        # Flat hand-painted shading: no metallic PBR response left in the asset.
        pbr.setdefault("metallicFactor", 0.0)
        pbr.setdefault("roughnessFactor", 0.82)
        pbr["metallicFactor"] = 0.0
        pbr["roughnessFactor"] = 0.82
        # Drop extension texture slots that reference normal/ORM data.
        for ext_key in ("KHR_materials_specular", "KHR_materials_clearcoat"):
            if ext_key in mat.get("extensions", {}):
                ext = mat["extensions"][ext_key]
                for k in list(ext.keys()):
                    if "Texture" in k:
                        del ext[k]
                if not ext:
                    del mat["extensions"][ext_key]
        if "extensions" in mat and not mat["extensions"]:
            del mat["extensions"]

    # Keep only texture indices referenced by surviving materials.
    used_tex: set[int] = set()
    for mat in materials:
        collect_texture_indices(mat, used_tex)

    old_textures = j.get("textures", [])
    new_textures = []
    tex_map: dict[int, int] = {}
    for old_idx, tex in enumerate(old_textures):
        if old_idx not in used_tex:
            continue
        tex = dict(tex)
        tex_map[old_idx] = len(new_textures)
        new_textures.append(tex)
    remap_texture_indices(materials, tex_map)

    # Keep only source images referenced by surviving textures.
    old_images = j.get("images", [])
    used_img_local = set()
    for tex in new_textures:
        src = tex.get("source")
        if isinstance(src, int):
            used_img_local.add(src)
        for ext in tex.get("extensions", {}).values():
            if isinstance(ext, dict) and isinstance(ext.get("source"), int):
                used_img_local.add(ext["source"])
    img_map: dict[int, int] = {}
    new_images = []
    used_image_views = set()
    for old_idx, im in enumerate(old_images):
        if old_idx not in used_img_local:
            continue
        im = dict(im)
        name = im.get("name", f"Image{old_idx}")
        if not name.startswith("T_"):
            im["name"] = base_name(path, name)
        img_map[old_idx] = len(new_images)
        new_images.append(im)
        if isinstance(im.get("bufferView"), int):
            used_image_views.add(im["bufferView"])
    for tex in new_textures:
        if isinstance(tex.get("source"), int):
            tex["source"] = img_map[tex["source"]]
        for ext in tex.get("extensions", {}).values():
            if isinstance(ext, dict) and isinstance(ext.get("source"), int) and ext["source"] in img_map:
                ext["source"] = img_map[ext["source"]]

    # Samplers used by surviving textures.
    old_samplers = j.get("samplers", [])
    used_samp = {tex["sampler"] for tex in new_textures if isinstance(tex.get("sampler"), int)}
    samp_map: dict[int, int] = {}
    new_samplers = []
    for old_idx, samp in enumerate(old_samplers):
        if old_idx in used_samp:
            samp_map[old_idx] = len(new_samplers)
            new_samplers.append(samp)
    for tex in new_textures:
        if isinstance(tex.get("sampler"), int):
            if tex["sampler"] in samp_map:
                tex["sampler"] = samp_map[tex["sampler"]]
            else:
                tex.pop("sampler", None)

    # Which bufferViews are still referenced (accessors + images + any extension slots)?
    needed_views = set(used_image_views)
    for acc in j.get("accessors", []):
        if isinstance(acc.get("bufferView"), int):
            needed_views.add(acc["bufferView"])
        spread = acc.get("sparse", {})
        for key in ("indices", "values"):
            if isinstance(spread.get(key, {}).get("bufferView"), int):
                needed_views.add(spread[key]["bufferView"])
    # generic scan for extension bufferView refs outside images/accessors/bufferViews
    def scan_views(obj, skip_keys=("bufferViews", "images", "accessors", "textures", "samplers")):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k in skip_keys:
                    continue
                if isinstance(v, dict) and isinstance(v.get("bufferView"), int):
                    needed_views.add(v["bufferView"])
                scan_views(v)
        elif isinstance(obj, list):
            for v in obj:
                scan_views(v)
    scan_views(j)
    # keep referenced image views
    for im in new_images:
        if isinstance(im.get("bufferView"), int):
            needed_views.add(im["bufferView"])

    old_views = j.get("bufferViews", [])
    view_map: dict[int, int] = {}
    new_views = []
    new_bin = bytearray()
    for old_idx, bv in enumerate(old_views):
        if old_idx not in needed_views:
            continue
        bv = dict(bv)
        while len(new_bin) % 4:
            new_bin.append(0)
        start = bv.get("byteOffset", 0)
        data = binary[start : start + bv["byteLength"]]
        bv["byteOffset"] = len(new_bin)
        new_bin += data
        view_map[old_idx] = len(new_views)
        new_views.append(bv)

    j["images"] = new_images
    j["textures"] = new_textures
    remap_buffer_views(j, view_map, skip_top=True)
    j["bufferViews"] = new_views
    if new_samplers:
        j["samplers"] = new_samplers
    else:
        j.pop("samplers", None)
    if "bufferViews" in j and not j["bufferViews"]:
        j.pop("bufferViews", None)
    if new_bin:
        j["buffers"] = [{"byteLength": len(new_bin)}]
    write_glb(path, j, bytes(new_bin))
    before = path.stat().st_size
    print(f"finalized {path.relative_to(ROOT)} images={len(new_images)} textures={len(new_textures)} views={len(new_views)} finalSize={before//1024}KB")


def main() -> None:
    targets = [
        ROOT / "public/maps/de_castle.glb",
        ROOT / "public/maps/de_castle_mobile.glb",
        ROOT / "src/assets/models/armor_castle.glb",
        ROOT / "src/assets/models/armor_castle_hi.glb",
    ]
    for w in ("pistol", "smg", "sniper", "shotgun", "lmg", "rifle"):
        targets.append(ROOT / f"src/assets/models/weapons/{w}_castle.glb")
    for path in targets:
        finalize(path)


if __name__ == "__main__":
    main()
