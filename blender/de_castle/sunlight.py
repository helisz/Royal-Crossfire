"""Bake direct visibility, skylight and contact occlusion in ground-plane UVs."""
import math
import os
from pathlib import Path
import struct
import zlib
import numpy as np
from mathutils import Vector


def bake(bvh, size=1024):
    # A single shared texture for both builds, X east, rows increasing south.
    sun = Vector((-13,-20,22)).normalized()
    sky = [Vector((math.cos(a), math.sin(a), .56 + (i%2)*.57)).normalized()
           for i in range(8) for a in [i*math.pi/4+.28]]
    data = np.ones((size,size,3), dtype=np.float32)
    for j in range(size):
        y = 34 - (j+.5)*(68/size)
        for i in range(size):
            x = (i+.5)*(68/size) - 34
            origin = Vector((x,y,.095))
            data[j,i,0] = float(bvh.ray_cast(origin,sun,50)[0] is None)
            blocked = close = 0
            for direction in sky:
                distance = bvh.ray_cast(origin,direction,10)[3]
                if distance is not None:
                    blocked += 1 - distance*.06
                    close += max(0,1-distance*.75)
            data[j,i,1] = 1-blocked/8
            data[j,i,2] = 1-close/8
    # Tent-filter the penumbra and diffuse bounce independently.
    for step in [1,1,2,4,8]:
        for dim in [0,1]:
            out = (np.roll(data,step,dim)+2*data+np.roll(data,-step,dim))*.25
            data[:,:,1] = out[:,:,1]
            if step<=2:
                data[:,:,2] = out[:,:,2]
            if step==1:
                data[:,:,0] = out[:,:,0]
    def chunk(key, payload):
        return struct.pack('>I',len(payload))+key+payload+struct.pack('>I',zlib.crc32(key+payload))
    rows = b''.join(b'\0'+r.tobytes() for r in np.rint(data*63).astype('uint8')*4)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0))
    png += chunk(b'IDAT',zlib.compress(rows,9))+chunk(b'IEND',b'')
    path = Path(__file__).resolve().parents[2]/'public/maps/de_castle_light.png'
    path.write_bytes(png)
    print('Baked castle light',len(png))
