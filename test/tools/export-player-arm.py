#!/usr/bin/env python3
"""Export models/player-arm.glb (right arm + sleeve + hand, bone_25..43) from models/zombie-rigged.glb.
Keeps the full skeleton (tiny) so finger poses can be driven by bone name; compacts geometry; keeps only used textures."""
import struct, json, re, sys
import numpy as np
src = sys.argv[1] if len(sys.argv) > 1 else 'models/zombie-rigged.glb'
dst = sys.argv[2] if len(sys.argv) > 2 else 'models/player-arm.glb'
d = open(src, 'rb').read()
jl = struct.unpack('<I', d[12:16])[0]
j = json.loads(d[20:20+jl])
bo = 20 + jl + 8
bin_ = d[bo:]
def bv(i):
    v = j['bufferViews'][i]; return bin_[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
def acc(i, dt, n):
    return np.frombuffer(bv(j['accessors'][i]['bufferView']), dtype=dt).reshape(-1, n) if n > 1 else np.frombuffer(bv(j['accessors'][i]['bufferView']), dtype=dt)
prim = j['meshes'][0]['primitives'][0]; A = prim['attributes']
pos = acc(A['POSITION'], '<f4', 3); nor = acc(A['NORMAL'], '<f4', 3); uv = acc(A['TEXCOORD_0'], '<f4', 2)
ji = acc(A['JOINTS_0'], 'u1', 4); jw = acc(A['WEIGHTS_0'], '<f4', 4); idx = acc(prim['indices'], '<u2', 1)
joints = j['skins'][0]['joints']
keep_joint = np.array([bool(re.fullmatch(r'bone_(\d+)', j['nodes'][n]['name'])) and 25 <= int(j['nodes'][n]['name'][5:]) <= 43 for n in joints])
wsum = (keep_joint[ji] * jw).sum(axis=1)
vkeep = wsum > 0.30
tri = idx.reshape(-1, 3)
tri = tri[vkeep[tri].all(axis=1)]
used = np.unique(tri)
remap = -np.ones(len(pos), dtype=np.int64); remap[used] = np.arange(len(used))
tri = remap[tri].astype('<u2')
chunks = []; views = []; accs = []
def add(arr, target, ctype, typ, minmax=False):
    b = arr.tobytes()
    while len(b) % 4: b += b'\0'
    off = sum(len(c) for c in chunks); chunks.append(b)
    views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(b), **({'target': target} if target else {})})
    a = {'bufferView': len(views)-1, 'componentType': ctype, 'count': int(len(arr)), 'type': typ}
    if minmax: a['min'] = arr.min(axis=0).tolist(); a['max'] = arr.max(axis=0).tolist()
    accs.append(a); return len(accs)-1
na = {
 'POSITION': add(pos[used], 34962, 5126, 'VEC3', True), 'NORMAL': add(nor[used], 34962, 5126, 'VEC3'),
 'TEXCOORD_0': add(uv[used], 34962, 5126, 'VEC2'), 'JOINTS_0': add(ji[used], 34962, 5121, 'VEC4'),
 'WEIGHTS_0': add(jw[used], 34962, 5126, 'VEC4')}
ni = add(tri.reshape(-1), 34963, 5123, 'SCALAR')
ibm_acc = j['accessors'][j['skins'][0]['inverseBindMatrices']]
ibm = np.frombuffer(bv(ibm_acc['bufferView']), dtype='<f4')
ibm_i = add(ibm.reshape(-1, 16), None, 5126, 'MAT4')
# textures: keep only those referenced by the material
mat = j['materials'][0]; texs = set()
def walk(o):
    if isinstance(o, dict):
        if 'index' in o and isinstance(o['index'], int): texs.add(o['index'])
        for v in o.values(): walk(v)
walk(mat)
imgs = []; tmap = {}; newtex = []; newimg = []
for t in sorted(texs):
    im = j['textures'][t]['source']
    if im not in tmap:
        raw = bv(j['images'][im]['bufferView'])
        b = raw
        while len(b) % 4: b += b'\0'
        off = sum(len(c) for c in chunks); chunks.append(b)
        views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(raw)})
        newimg.append({'bufferView': len(views)-1, 'mimeType': j['images'][im]['mimeType']}); tmap[im] = len(newimg)-1
    newtex.append({**j['textures'][t], 'source': tmap[im]}); 
tindex = {t: i for i, t in enumerate(sorted(texs))}
def fix(o):
    if isinstance(o, dict):
        if 'index' in o and isinstance(o['index'], int): o['index'] = tindex[o['index']]
        for v in o.values(): fix(v)
import copy
mat = copy.deepcopy(mat); fix(mat)
out = {'asset': {'version': '2.0', 'generator': 'geo-zombie tools/export-player-arm.py'}, 'scene': 0,
 'scenes': j['scenes'], 'nodes': j['nodes'], 'materials': [mat],
 'meshes': [{'name': 'player_arm', 'primitives': [{'attributes': na, 'indices': ni, 'material': 0}]}],
 'skins': [{**j['skins'][0], 'inverseBindMatrices': ibm_i}], 'accessors': accs, 'bufferViews': views,
 'buffers': [{'byteLength': sum(len(c) for c in chunks)}], 'textures': newtex, 'images': newimg}
if 'samplers' in j: out['samplers'] = j['samplers']
bin_out = b''.join(chunks)
js = json.dumps(out, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
glb = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(js) + 8 + len(bin_out)) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(bin_out)) + b'BIN\0' + bin_out
open(dst, 'wb').write(glb)
print(dst, len(glb), 'verts', len(used), 'tris', len(tri))
