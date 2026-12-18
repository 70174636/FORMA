// Only store a browser permission handle, never a second copy of a user's pack.
export async function packHandle(value){
    const db=await new Promise((resolve,reject)=>{
        const open=indexedDB.open('forma-models',1);
        open.onupgradeneeded=()=>open.result.createObjectStore('preferences');
        open.onsuccess=()=>resolve(open.result);
        open.onerror=()=>reject(open.error);
    });
    try{
        return await new Promise((resolve,reject)=>{
            const tx=db.transaction('preferences',value?'readwrite':'readonly');
            const store=tx.objectStore('preferences');
            const op=value?store.put(value,'desktop'):store.get('desktop');
            tx.oncomplete=()=>resolve(op.result);
            tx.onabort=()=>reject(tx.error);
        });
    }finally{db.close()}
}

const base='https://huggingface.co/';
const models={
    cutout:['isnet-60920e99.onnx',178648008,'jellybox/isnet-general-use/resolve/bc3706ce4ee38a3db2c3c58082a92582fcdfcfdc/isnet-general-use_1024.onnx'],
    encoder:['tripo-9e030d7d.onnx',1678054860,'yapaymizeka/image-to-3d/resolve/0b02d8e92e2bb973bd2a852b1a7332ad23a4fe4a/image_to_triplanes.onnx']
};
export async function stored(name){
    const [key,size]=models[name];
    try{
        const dir=await navigator.storage.getDirectory();
        const file=await (await dir.getFileHandle(key)).getFile();
        if(file.size===size)return file;
    }catch{}
}
export async function download(name,signal,report){
    const [key,size,url]=models[name];
    const label=name==='cutout'?'IS-Net':'TripoSR';
    report('Preparing '+label+' · '+Math.ceil(size/1e6)+' MB');
    if(!navigator.storage?.getDirectory)throw Error('Open Studio in a regular Chrome or Edge tab with storage enabled.');
    const dir=await navigator.storage.getDirectory();
    const entry=await dir.getFileHandle(key,{create:true});
    // Preserve partial bytes on cancellation or network stalls, then request the remaining range.
    for(let attempt=0;attempt<3;attempt++){
        signal.throwIfAborted();
        const existing=await entry.getFile();
        let offset=existing.size<size?existing.size:0;
        if(existing.size===size)return existing;
        const ctrl=new AbortController();
        const stop=()=>ctrl.abort();
        signal.addEventListener('abort',stop,{once:true});
        let timer,writer,reader;
        const reset=()=>{clearTimeout(timer);timer=setTimeout(stop,30000)};
        try{
            report((attempt?'Retrying ':offset?'Resuming ':'Loading ')+label+' · '+Math.floor(offset/1e6)+' / '+Math.ceil(size/1e6)+' MB');
            reset();
            const response=await fetch(base+url,{signal:ctrl.signal,headers:offset?{Range:'bytes='+offset+'-'}:{},cache:'no-store'});
            if(response.status===200)offset=0;
            else if(response.status!==206||!offset)throw Error('Unexpected download response');
            const length=Number(response.headers.get('content-length'));
            if(length&&offset+length!==size)throw Error('Unexpected AI file size');
            writer=await entry.createWritable({keepExistingData:offset>0});
            if(offset)await writer.seek(offset);
            reader=response.body.getReader();
            let last=-1;
            for(;;){
                const {done,value}=await reader.read();
                if(done)break;
                reset();
                if(offset+value.length>size)throw Error('Unexpected AI data');
                await writer.write(value);
                offset+=value.length;
                const mb=Math.floor(offset/1e6);
                if(mb!==last){
                    last=mb;
                    report(label+' · '+mb+' / '+Math.floor(size/1e6)+' MB · '+Math.floor(100*offset/size)+'%');
                }
            }
            if(offset!==size)throw Error('Incomplete AI download');
            await writer.close();
            writer=null;
            return await entry.getFile();
        }catch(error){
            stop();
            if(reader)await reader.cancel().catch(()=>{});
            if(writer)await writer.close().catch(()=>{});
            signal.throwIfAborted();
            if(error.name==='QuotaExceededError')throw Error('Free at least 2 GB of browser storage and try again.');
            if(attempt===2)throw Error(label+' download paused. Check your connection and retry.');
            await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
        }finally{
            clearTimeout(timer);
            signal.removeEventListener('abort',stop);
        }
    }
}
