const labels={queued:'Waiting for GPU',processing:'Processing Image',generating:'Generating 3D Model',encoding:'Encoding 3D Model'};
const offline='GPU backend offline or unreachable. Check Kaggle and the tunnel, or use the browser engine.';
async function request(url,options,deadline){
    const {signal}=options;
    try{
        const r=await fetch(url,{...options,redirect:'error',cache:'no-store',credentials:'omit',
            signal:AbortSignal.any([signal,AbortSignal.timeout(deadline)])});
        if(r.status===429)throw Error('GPU busy. Wait for the current job to finish, then retry.');
        if(r.status===403)throw Error('GPU access expired or misconfigured. Check the signing secret.');
        if(!r.ok||r.headers.get('Content-Type')?.includes('text/html'))throw Error(offline);
        return r;
    }catch(e){
        signal.throwIfAborted();
        if(e.name==='TimeoutError')throw Error('GPU request timed out. Check your connection.');
        if(e instanceof TypeError)throw Error(offline);
        throw e;
    }
}
export async function gpuJob({pixels,width,height,maskOnly},signal,status){
    status('Processing Image');
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels),width,height),0,0);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!png)throw Error('Could not encode the image.');
    const kind=maskOnly?'mask':'mesh';
    const digest=await crypto.subtle.digest('SHA-256',await new Blob([kind,png]).arrayBuffer());
    const sha256=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
    status('Checking GPU connection');
    const broker=wake=>request('/api/compute/',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({sha256,wake})},16000);
    let auth=await broker(true);
    if(auth.status===202){
        const start=performance.now();
        while(auth.status===202){
            const elapsed=Math.floor((performance.now()-start)/1000);
            if(elapsed>=360)throw Error('GPU startup timed out.');
            status('GPU requested · Waiting for connection · '+elapsed+' s');
            await new Promise(resolve=>setTimeout(resolve,10000));
            signal.throwIfAborted();
            try{auth=await broker(false)}
            catch(e){if(e.message!==offline)throw e}
        }
    }
    const {id,url,ticket}=await auth.json();
    const job=url+'/jobs/'+id;
    const headers={Authorization:'Bearer '+ticket,'ngrok-skip-browser-warning':'1'};
    try{
        status('Uploading Image');
        let response=await request(job+'?kind='+kind,{method:'POST',headers,body:png,signal},45000);
        let delay=550;
        for(;;){
            const {state}=await response.json();
            if(state==='complete')break;
            if(!Object.hasOwn(labels,state))throw Error('GPU processing failed. Check the image and retry.');
            status(labels[state]);
            await new Promise(resolve=>setTimeout(resolve,delay));
            signal.throwIfAborted();
            delay=Math.min(2400,delay*1.4);
            response=await request(job,{headers,signal},15000);
        }
        status(maskOnly?'Loading cutout':'Loading 3D Model');
        const file=await request(job+'/result',{headers,signal},180000);
        let data;
        try{
            data=await file.arrayBuffer();
        }catch(error){
            signal.throwIfAborted();
            throw Error(error.name==='TimeoutError'?'GPU download timed out. Check your connection and retry.':'GPU download interrupted. Check your connection and retry.');
        }
        if(maskOnly&&data.byteLength!==width*height)throw Error('Invalid GPU mask.');
        if(!maskOnly&&(data.byteLength<20||new DataView(data).getUint32(0,true)!==0x46546c67))throw Error('Invalid GPU model.');
        return maskOnly?{bytes:new Uint8Array(data)}:{glb:data,engine:'gpu'};
    }finally{
        fetch(job,{method:'DELETE',headers,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(8000)}).catch(()=>{});
    }
}

