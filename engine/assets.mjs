// Keep the shared runtime in the page so segmentation and reconstruction
// can use separate disposable workers without downloading it twice.
const saved=new Map();
const sizes={'ort-wasm-simd-threaded.wasm':11210254,'u2netp.onnx':4574861,'mlp.onnx':173545,'layers.json':5075};
const hashes={
    'ort-wasm-simd-threaded.wasm':'71AEF04959C5C1B6DE461B6538E2058E306610034A85AAD2742D0C7FD4533FE4',
    'u2netp.onnx':'309C8469258DDA742793DCE0EBEA8E6DD393174F89934733ECC8B14C76F4DDD8',
    'mlp.onnx':'49412FF9C66AEBDD472E967F7C47B045BA3124EE5EC58520E9ED35010E163F76'
};
export async function openPack(file){
    if(![1694013520,2309658710].includes(file.size))throw Error('Choose a complete FORMA AI pack.');
    let offset=0;
    const checked=new Map();
    for(const [name,expected] of Object.entries(hashes)){
        const bytes=new Uint8Array(await file.slice(offset,offset+sizes[name]).arrayBuffer());
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()!==expected)
            throw Error('AI pack verification failed. Recreate the pack.');
        checked.set(name,bytes);
        offset+=sizes[name];
    }
    for(const [name,data] of checked)saved.set(name,data);
    return file.slice(offset,1694013520);
}
const gzip=location.hostname.endsWith('.vercel.app')&&typeof DecompressionStream==='function';
const compressed=name=>gzip&&name.endsWith('.wasm');
const length=name=>compressed(name)?2899936:sizes[name];
export async function loadAssets(mask,signal,report){
    const names=['ort-wasm-simd-threaded.wasm',...(mask?['u2netp.onnx']:['mlp.onnx','layers.json'])];
    const total=names.reduce((s,n)=>s+length(n),0);
    const have={};
    let last=-1;
    function update(name,n){
        have[name]=n;
        const got=Object.values(have).reduce((a,b)=>a+b,0);
        const pct=Math.floor(100*got/total);
        if(pct===last)return;
        last=pct;
        report('Loading AI · '+(got/1e6).toFixed(1)+' / '+(total/1e6).toFixed(1)+' MB');
    }
    const group=new AbortController();
    signal.addEventListener('abort',()=>group.abort(),{once:true});
    async function get(name){
        if(saved.has(name)){update(name,length(name));return saved.get(name)}
        for(let attempt=0;attempt<2;attempt++){
            const controller=new AbortController();
            const stop=()=>controller.abort();
            group.signal.addEventListener('abort',stop,{once:true});
            let timer;
            const reset=()=>{clearTimeout(timer);timer=setTimeout(stop,18000)};
            try{
                update(name,0);reset();
                const url=new URL('./'+(compressed(name)?'runtime.gz':name)+'?v=tripo1',import.meta.url);
                const response=await fetch(url,{signal:controller.signal,cache:attempt?'reload':'force-cache'});
                if(!response.ok)throw Error('HTTP '+response.status);
                const reader=response.body.getReader();
                const bytes=new Uint8Array(length(name));
                let offset=0;
                for(;;){
                    const {value,done}=await reader.read();
                    if(done)break;
                    bytes.set(value,offset);
                    offset+=value.length;reset();update(name,offset);
                }
                if(offset!==bytes.length)throw Error('Incomplete AI file');
                const data=compressed(name)?new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):bytes;
                if(data.length!==sizes[name])throw Error('Incomplete runtime');
                saved.set(name,data);
                return data;
            }catch(error){
                if(group.signal.aborted)throw error;
                if(attempt)throw Error('AI download stalled. Check the connection and retry.');
                report('Retrying AI download…');
            }finally{
                clearTimeout(timer);group.signal.removeEventListener('abort',stop);
            }
        }
    }
    try{
        const [wasm,weights,manifest]=await Promise.all(names.map(get));
        return {wasm,weights,layers:manifest&&JSON.parse(new TextDecoder().decode(manifest))};
    }finally{group.abort()}
}
