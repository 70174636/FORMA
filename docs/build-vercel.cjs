// Run from the repo root. Explicit public asset list excludes models, secrets and notebook outputs.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'..'),out=path.join(root,'dist'),studio=path.join(out,'studio');
fs.mkdirSync(path.join(out,'api'),{recursive:true});
fs.mkdirSync(studio,{recursive:true});
for(const f of ['index.html','browser.js','renderer.js','modeling.js','reconstruct.js','studio.css','studio.js','style.css','surface.js','mesh.glb','demo-input.png','modeling-demo.forma','result.png','FORMA-demo.webm','engine','vendor']){
    fs.cpSync(path.join(root,f),path.join(studio,f),{recursive:true});
}
fs.copyFileSync(path.join(root,'api','compute.js'),path.join(out,'api','compute.js'));
const runtime=fs.readFileSync(path.join(studio,'engine','ort-wasm-simd-threaded.wasm'));
fs.writeFileSync(path.join(studio,'engine','runtime.gz'),zlib.gzipSync(runtime));
const landing=fs.readFileSync(path.join(root,'web','index.html'),'utf8').replaceAll('../','./studio/');
fs.writeFileSync(path.join(out,'index.html'),landing);
fs.writeFileSync(path.join(out,'vercel.json'),JSON.stringify({
    framework:null,trailingSlash:true,headers:[{source:'/studio/(.*)',headers:[
        {key:'Cross-Origin-Opener-Policy',value:'same-origin'},
        {key:'Cross-Origin-Embedder-Policy',value:'require-corp'}]}]
},null,2));
