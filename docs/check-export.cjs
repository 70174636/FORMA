// Check the committed reference export without installing Electron or AI weights.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const bytes = fs.readFileSync(path.join(__dirname, 'knot.glb'));
assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
assert.equal(bytes.readUInt32LE(4), 2);
assert.equal(bytes.readUInt32LE(8), bytes.length);
const end = 20 + bytes.readUInt32LE(12);
assert.equal(bytes.toString('ascii', 16, 20), 'JSON');
const doc = JSON.parse(bytes.toString('utf8', 20, end));
assert.equal(doc.meshes.length, 1);
assert.equal(doc.images.length, 1);
assert.equal(bytes.readUInt32LE(end + 4), 0x004e4942);
const bin = bytes.subarray(end + 8);
assert.equal(bin.length, bytes.readUInt32LE(end));
const mesh = doc.meshes[0].primitives[0];
assert.equal(mesh.mode ?? 4, 4);
const positions = doc.accessors[mesh.attributes.POSITION];
const indices = doc.accessors[mesh.indices];
assert.equal(positions.type, 'VEC3');
assert.equal(positions.componentType, 5126);
assert.equal(indices.count, 137072 * 3);
assert.equal(doc.accessors[mesh.attributes.TEXCOORD_0].count, positions.count);
const offset = a => (doc.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
const step = doc.bufferViews[positions.bufferView].byteStride ?? 12;
const lo = [Infinity,Infinity,Infinity], hi = lo.map(v => -v);
for (let i=0; i<positions.count; i++) {
    for (let axis=0; axis<3; axis++) {
        const v = bin.readFloatLE(offset(positions) + i*step + axis*4);
        assert(Number.isFinite(v));
        lo[axis] = Math.min(lo[axis],v);
        hi[axis] = Math.max(hi[axis],v);
    }
}
assert(hi.every((v,i)=>v>lo[i]), 'Expected extent on all three axes');
const width = {5123:2,5125:4}[indices.componentType];
assert(width);
for (let i=0; i<indices.count; i++) {
    assert(bin.readUIntLE(offset(indices)+i*width,width)<positions.count);
}
const image=doc.bufferViews[doc.images[0].bufferView];
assert(image.byteLength>0 && (image.byteOffset??0)+image.byteLength<=bin.length);
console.log('PASS | '+positions.count+' vertices | '+indices.count/3+' triangles | 1 embedded image');
