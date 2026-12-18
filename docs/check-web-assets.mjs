import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';

const file=name=>readFile(new URL('../engine/'+name,import.meta.url));
const runtime=await file('ort-wasm-simd-threaded.wasm');
const model=await file('u2netp.onnx');
const decoder=await file('mlp.onnx');
globalThis.location={hostname:'test.vercel.app'};
const calls=[];
globalThis.fetch=async url=>{
    const name=url.pathname.split('/').at(-1);
    calls.push(name);
    if(calls.length===1)throw Error('Simulated interrupted transfer');
    return new Response(name==='runtime.gz'?gzipSync(runtime):await file(name));
};
const {loadAssets}=await import('../engine/assets.mjs');
const progress=[];
const load=mask=>loadAssets(mask,new AbortController().signal,s=>progress.push(s));
const subject=await load(true);
assert(progress.some(s=>s.includes('Retrying')));
assert.deepEqual(Buffer.from(subject.wasm),runtime);
assert.deepEqual(Buffer.from(subject.weights),model);
const mesh=await load(false);
assert.equal(mesh.wasm,subject.wasm);
assert.deepEqual(Buffer.from(mesh.weights),decoder);
assert.equal(mesh.layers.length,10);
assert.equal(calls.length,5);

const local=await import('../engine/assets.mjs?pack');
const pack=new Blob([runtime,model,decoder,new Uint8Array([1,2,3])]);
// Use a small stand-in for the encoder. Only the three supporting files are read here.
const selected=await local.openPack({size:1694013520,slice:pack.slice.bind(pack)});
assert.deepEqual([...new Uint8Array(await selected.arrayBuffer())],[1,2,3]);
assert.deepEqual(Buffer.from((await local.loadAssets(true,new AbortController().signal,()=>{})).weights),model);
assert.equal(calls.length,5);
await assert.rejects(local.openPack(new Blob()),/complete/);
console.log('PASS | compressed runtime, download retry, reuse and local pack');
