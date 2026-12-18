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
    const dir=await navigator.storage.getDirectory();
    const entry=await dir.getFileHandle(key,{create:true});
    const label=name==='cutout'?'IS-Net':'TripoSR';
    report('Downloading '+label+'…');
    const response=await fetch(base+url,{signal});
    if(!response.ok)throw Error(label+' download failed. Retry or load the desktop pack.');
    let written=0,last=-1;
    const progress=new TransformStream({transform(chunk,ctrl){
        written+=chunk.byteLength;
        if(written>size)throw Error('Unexpected model file');
        const percent=Math.floor(100*written/size);
        if(percent!==last)report('Downloading '+label+' · '+(last=percent)+'%');
        ctrl.enqueue(chunk);
    },flush(){if(written!==size)throw Error('Incomplete model download. Please retry.')}});
    await response.body.pipeThrough(progress).pipeTo(await entry.createWritable(),{signal});
    return entry.getFile();
}
