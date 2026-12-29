"""Build both runtime variants with bpy 4.5, preserving the painted GLB palettes."""
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
io = runpy.run_path(str(ROOT / 'scripts/finalize-glb-textures.py'))


def restore_palette(path, mesh):
    old, pixels = io['read_glb'](path)
    doc, binary = io['read_glb'](mesh)
    out = bytearray(binary)
    assert not doc.get('images')
    for key in ['images', 'textures', 'samplers', 'extensionsUsed', 'extensionsRequired']:
        if key in old:
            doc[key] = old[key]
    palette = {m['name']: m for m in old['materials']}
    doc['materials'] = [palette.get(m['name'], m) for m in doc['materials']]
    for img in doc['images']:
        view = old['bufferViews'][img['bufferView']]
        pos, count = view.get('byteOffset', 0), view['byteLength']
        out.extend(bytes(-len(out) % 4))
        img['bufferView'] = len(doc['bufferViews'])
        doc['bufferViews'].append(dict(buffer=0, byteOffset=len(out), byteLength=count))
        out.extend(pixels[pos:pos+count])
    assert all('COLOR_0' in p['attributes'] for m in doc['meshes'] for p in m['primitives'])
    io['write_glb'](path, doc, out)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as work:
        jobs = []
        for variant in ['desktop', 'mobile']:
            mesh = Path(work) / (variant + '.glb')
            target = ROOT / 'public/maps' / ('de_castle' + ('_mobile' if variant == 'mobile' else '') + '.glb')
            env = dict(os.environ, DE_CASTLE_GEO=variant, DE_CASTLE_TEXDIR=work,
                       DE_CASTLE_BLEND=str(mesh.with_suffix('.blend')), DE_GLB_OUT=str(mesh))
            code = 'import build_castle, export_glb'
            jobs.append((subprocess.Popen([sys.executable, '-c', code], cwd=HERE, env=env), target, mesh))
        for job, target, mesh in jobs:
            if job.wait():
                raise RuntimeError(target)
            restore_palette(target, mesh)
        subprocess.run([sys.executable, HERE / 'gen_castle_ts.py'], check=True)
