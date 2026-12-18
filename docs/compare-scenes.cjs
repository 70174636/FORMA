// Compare two unedited single-object FORMA exports made from the same image.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const filenames = process.argv.slice(2);
assert.equal(filenames.length, 2, 'Pass desktop.forma and browser.forma');
const [desktop, browser] = filenames.map(filename => {
    const scene = JSON.parse(fs.readFileSync(filename, 'utf8'));
    assert.equal(scene.objects.length, 1);
    return scene.objects[0];
});
const a = desktop.geometryData.data;
const b = browser.geometryData.data;
assert(a.index.array.length > 0);
assert.deepEqual(a.index.array, b.index.array, 'Triangle connections differ');
for (const attribute of ['position', 'uv']) {
    const p = a.attributes[attribute].array;
    const q = b.attributes[attribute].array;
    assert.equal(p.length, q.length);
    const error = p.reduce((max, x, i) => Math.max(max, Math.abs(x - q[i])), 0);
    console.log(attribute, 'maximum absolute difference', error);
    assert(error < 0.0001, attribute + ' exceeds test tolerance');
}
assert(desktop.materialData[0].texture);
assert(desktop.materialData[0].texture === browser.materialData[0].texture, 'Textures differ');
console.log('PASS', a.index.array.length / 3, 'triangles with matching connections and photo texture');
