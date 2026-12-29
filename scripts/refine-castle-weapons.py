"""One-time geometry pass on the six baked castle GLBs (source commit 4c016db).

Run from repository root with NumPy. Component numbers refer to connected
islands in first-vertex order after welding UV seams for selection only.
Retain authored UVs, node pivots, handedness and all moving parts.
"""
from pathlib import Path
import runpy
import numpy as np

glb = runpy.run_path("scripts/finalize-glb-textures.py")

# Vertex count guard, redundant pipework/dials to remove, barrel and housing
# rings to plane into chamfered octagons (grouped by local Y in millimetres).
PARTS = {
    "pistol": (6572, [*range(30, 34), *range(36, 41), *range(43, 48)], {0: [0, 1, 3, 4, 8]}),
    "smg": (24822, [*range(24, 39), *range(59, 71), 81, *range(83, 94)], {0: [1, 3, 4, 15, 16, 17, 18, 98, 99, 100, 101]}),
    "lmg": (9773, [*range(52, 57), *range(62, 71)], {0: [1, 4, 5, 6, 7]}),
    "shotgun": (6638, [*range(38, 43), *range(47, 56)], {8: [1, 2, 7], -39: [4, 5, 6, 8]}),
    "sniper": (9471, [*range(28, 33), *range(35, 44)], {0: [6, 7, 8, 9]}),
    "rifle": (10504, [*range(36, 45), *range(47, 52)], {0: [1, 3, 4]}),
}


def islands(xyz, triangles):
    parent = {}

    def root(x):
        while x in parent:
            x = parent[x]
        return x

    _, ids = np.unique(np.round(xyz, 5), axis=0, return_inverse=True)
    ids = ids.flatten()
    for a, b, c in ids[triangles]:
        for v in (b, c):
            if root(v) != root(a):
                parent[root(v)] = root(a)
    groups = {}
    for i, key in enumerate(ids):
        groups.setdefault(root(key), []).append(i)
    return list(groups.values())


def refine(path, count, remove, rings):
    doc, buf = glb["read_glb"](path)
    views = doc["bufferViews"]
    chunks = [buf[v["byteOffset"]:v["byteOffset"] + v["byteLength"]] for v in views]

    def read(i):
        a = doc["accessors"][i]
        dtype = {5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        return np.frombuffer(chunks[a["bufferView"]], dtype).reshape(a["count"], -1).copy()

    def write(i, data):
        a = doc["accessors"][i]
        a["count"] = len(data)
        if "min" in a:
            a.update(min=data.min(axis=0).tolist(), max=data.max(axis=0).tolist())
        chunks[a["bufferView"]] = data.tobytes()

    node = next(n for n in doc["nodes"] if n["name"] == path.stem)
    p = doc["meshes"][node["mesh"]]["primitives"][0]
    attrs = p["attributes"]
    xyz = read(attrs["POSITION"])
    if len(xyz) != count:
        raise ValueError(f"Unexpected source geometry in {path}")
    triangles = read(p["indices"]).reshape(-1, 3)
    groups = islands(xyz, triangles)
    keep = np.ones(count, dtype=bool)
    for i in remove:
        keep[groups[i]] = False
    for height, components in rings.items():
        for i in components:
            vertices = groups[i]
            center = [0, height / 1000]
            xy = xyz[vertices, :2] - center
            # Preserve radius at cardinal axes and cut four diagonal flats.
            radius = np.linalg.norm(xy, axis=1)
            factor = np.maximum(1, np.abs(xy).sum(axis=1) / np.maximum(1.21 * radius, 1e-8))
            xyz[vertices, :2] = center + xy / factor[:, None]
    filtered = triangles[keep[triangles].all(axis=1)]
    remap = np.cumsum(keep) - 1
    write(p["indices"], remap[filtered].astype(triangles.dtype).reshape(-1, 1))
    for name, i in attrs.items():
        write(i, (xyz if name == "POSITION" else read(i))[keep])
    # Covers previously occluded portions of the atlas on steel side plates.
    # A white vertex leaves the atlas entirely intact.
    plates = {
        "pistol": [22, 23, 24, 25], "lmg": [47, 57],
        "smg": [40, 44, 48, 50], "rifle": [34, 45],
        "shotgun": [35, 43], "sniper": [26, 33],
    }
    colors = np.full((count, 4), 255, dtype=np.uint8)
    for k in plates[path.stem.split("_")[0]]:
        vertices = groups[k]
        y = xyz[vertices, 1]
        tone = 16 + 13 * (y-y.min()) / max(1e-5, np.ptp(y))
        colors[vertices, :3] = tone[:, None] * [0.85, 1, 1.12]
    if path.stem == "rifle_castle":
        # Shorten the sight pedestal at its front, keeping peep and ADS fixed.
        base = groups[28]
        xyz[base, 2] = .166 + (xyz[base, 2] - .166) * .37
        write(attrs["POSITION"], xyz[keep])
        for k in (35, 46):
            colors[groups[k], :3] = [4, 5, 6]
    attrs["COLOR_0"] = len(doc["accessors"])
    doc["accessors"].append(dict(bufferView=len(views), componentType=5121,
                                 count=int(keep.sum()), type="VEC4", normalized=True))
    views.append(dict(buffer=0, target=34962))
    chunks.append(colors[keep].tobytes())
    packed = bytearray()
    for v, blob in zip(views, chunks):
        packed.extend(bytes(-len(packed) % 4))
        v.update(byteOffset=len(packed), byteLength=len(blob))
        packed.extend(blob)
    glb["write_glb"](path, doc, bytes(packed))
    print(path.stem, len(triangles), "->", len(filtered))


if __name__ == "__main__":
    for name, settings in PARTS.items():
        refine(Path(f"src/assets/models/weapons/{name}_castle.glb"), *settings)
