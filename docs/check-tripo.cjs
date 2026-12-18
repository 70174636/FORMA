// Check the browser layer manifest against a local encoder without running inference.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const layers = require('../engine/layers.json');
const filename = process.argv[2] || path.join(process.env.LOCALAPPDATA || '.', 'FORMA-Models', 'image_to_triplanes.onnx');
const fd = fs.openSync(filename, 'r');
const buffer = Buffer.alloc(1024 * 1024);
try {
    const size = fs.fstatSync(fd).size;
    assert.equal(size, 1678054860);
    assert.equal(layers.length, 10);
    for (const [i, layer] of layers.entries()) {
        const digest = crypto.createHash('sha256').update(Buffer.from(layer.head, 'base64'));
        for (let [start, end] of layer.spans) {
            assert(start >= 0 && start < end && end <= size);
            while (start < end) {
                const n = fs.readSync(fd, buffer, 0, Math.min(end - start, buffer.length), start);
                assert(n > 0);
                digest.update(buffer.subarray(0, n));
                start += n;
            }
        }
        digest.update(Buffer.from(layer.tail, 'base64'));
        assert.equal(digest.digest('hex'), layer.hash, 'Encoder mismatch in group ' + (i + 1));
    }
} finally {
    fs.closeSync(fd);
}
const decoder = fs.readFileSync(path.join(__dirname, '../engine/mlp.onnx'));
assert.equal(crypto.createHash('sha256').update(decoder).digest('hex'),
    '49412ff9c66aebdd472e967f7c47b045ba3124ee5ec58520e9ed35010e163f76');
console.log('PASS | 10 TripoSR encoder groups and decoder verified');
