import { buildVolume } from './reconstruct.js';
import { loadAssets, openPack } from './engine/assets.mjs';
import { segment } from './engine/subject.mjs';

if(!window.formaAPI){
    const id=name=>document.getElementById(name);
    function choose(accept){
        return new Promise(resolve=>{
            const input=document.createElement('input');
            input.type='file';input.accept=accept;
            input.onchange=()=>resolve(input.files[0]);
            input.oncancel=()=>resolve(null);
            input.click();
        });
    }
    let photo;
    function remember(file){
        photo=file;
        return file?.name;
    }
    window.formaAPI={
        appName:'FORMA',onStage(){},
        droppedPath:remember,
        selectImage:async()=>remember(await choose('image/jpeg,image/png,image/webp')),
        getImageData:()=>new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result);
            reader.onerror=()=>reject(reader.error);
            reader.readAsDataURL(photo);
        }),
        saveProject(project){
            const link=document.createElement('a');
            link.href=URL.createObjectURL(new Blob([JSON.stringify(project)],{type:'application/json'}));
            link.download='Studio.forma';link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),30000);
            return {success:true,filePath:link.download};
        },
        async loadProject(){
            const file=await choose('.forma');
            if(!file)return {canceled:true};
            return {success:true,projectData:JSON.parse(await file.text())};
        },
        local:segment,
        volume:buildVolume
    };
    const endpoint='http://127.0.0.1:41738';
    const ai=location.origin===endpoint;
    if(ai){
        delete window.formaAPI.volume;
        window.formaAPI.local=async({pixels,width,height,fast,maskOnly})=>{
            const mode=maskOnly?(fast?'mask':'maskHQ'):(fast?'fast':'original');
            id('progress').textContent=maskOnly?'Selecting subject on this PC…':'TripoSR is building the 3D mesh. This can take several minutes…';
            let response;
            try{
                response=await fetch(endpoint+'/ai/'+mode+'/'+width+'/'+height,{
                    method:'POST',headers:{'Content-Type':'application/octet-stream'},body:pixels
                });
            }catch{
                const message='Start FORMA AI on this PC or open '+endpoint;
                id('localStatus').textContent=message;
                throw Error(message);
            }
            if(!response.ok)throw Error('Check the FORMA AI window on this PC and try again.');
            return {bytes:new Uint8Array(await response.arrayBuffer()),engine:mode};
        };
    }
    id('offline').parentElement.hidden=true;
    id('qualityNote').textContent='Fine mesh · Mirrored back';
    id('clean').checked=true;
    id('engineStatus').textContent='FORMA Web';
    id('localStatus').textContent='AI cutout · Estimated depth';
    id('generateBtn').textContent=id('buildSubject').textContent='Generate 3D';
    document.querySelector('.left-sidebar h3').textContent='Image to 3D';
    document.querySelector('.intro p').textContent='Isolate an object and build a rounded 3D mesh from its outline. Images stay in your browser.';
    document.querySelector('.intro small').innerHTML='<a href="./FORMA-demo.webm" target="_blank" rel="noopener">Watch desktop AI demo ↗</a>';
    document.querySelector('.intro a').style.color='#a9ccff';
    if(ai){
        id('qualityNote').textContent='Full precision · Fine mesh';
        id('engineStatus').textContent='TripoSR · This PC';
        id('localStatus').textContent='Local AI · Quality';
        document.querySelector('.intro p').textContent='TripoSR · Build a 3D mesh on this PC. Keep the FORMA AI engine running while you work.';

    }
    if(!ai){
        let modelFile;
        const pack=document.createElement('input');
        pack.type='file';pack.accept='.forma-ai';pack.id='aiPack';pack.hidden=true;
        const pick=document.createElement('button');
        pick.textContent='Load AI pack';
        pick.style.cssText='margin-top:10px;color:#abe0ff;border:1px solid #475e94;background:#172344;padding:8px 14px;border-radius:8px';
        document.querySelector('.intro small').after(document.createElement('br'),pick,pack);
        pick.onclick=()=>pack.click();
        pack.onchange=async()=>{
            if(!pack.files.length)return;
            pick.disabled=true;
            pick.textContent='Checking AI pack…';
            try{
                modelFile=await openPack(pack.files[0]);
                pick.textContent='✓ AI pack ready · Import image';
                id('qualityNote').textContent='TripoSR · Local AI pack';
                id('localStatus').textContent='AI pack ready';
            }catch(e){pick.textContent='Load AI pack';alert(e.message)}
            finally{pack.value='';pick.disabled=false}
        };
        const setup=document.createElement('dialog');
        setup.style.cssText='margin:auto;background:#141d35;color:#eef3ff;border:1px solid #495b82;border-radius:18px;max-width:min(440px,90vw);padding:24px;line-height:1.5';
        setup.innerHTML=`<h2>TripoSR · Quality</h2>
            <p style="margin:14px 0">Download the 1.68 GB model from Hugging Face once per browser, or choose an existing <b>image_to_triplanes.onnx</b> file. Your photo stays on this device.</p>
            <p style="margin-bottom:16px">Allow several minutes on a desktop computer. For a quick outline preview, cancel and choose Fast.</p>
            <form method="dialog" style="display:flex;gap:8px;flex-wrap:wrap">
                <button value="get">Download 1.68 GB</button><button type="button" id="pickModel">Choose file</button><button value="cancel">Cancel</button>
                <input hidden type="file" accept=".onnx" id="modelInput">
            </form>`;
        document.body.append(setup);
        id('pickModel').onclick=()=>id('modelInput').click();
        id('modelInput').onchange=()=>{if(id('modelInput').files.length)setup.close('file')};
        const report=message=>{id('localStatus').textContent=id('progress').textContent=message};
        const requestFile=async()=>{
            setup.returnValue='cancel';
            await new Promise(resolve=>{setup.onclose=resolve;setup.showModal()});
            if(setup.returnValue==='get')return null;
            if(setup.returnValue==='file'){
                const f=id('modelInput').files[0];
                id('modelInput').value='';
                if(f&&f.size===1678054860)return modelFile=f;
                if(f)throw Error('Choose the original 1.68 GB image_to_triplanes.onnx file.');
            }
            throw Error('Setup cancelled. Choose Fast for an outline preview.');
        };
        window.formaAPI.local=async job=>{
            const controller=new AbortController();
            const signal=controller.signal;
            const cancel=id('removeImageBtn');
            const abort=()=>controller.abort();
            cancel.disabled=false;
            cancel.addEventListener('click',abort);
            let worker,timer;
            try{
                if(job.maskOnly){
                    let clear=0;
                    for(let i=3;i<job.pixels.length;i+=4)if(job.pixels[i]<32)clear++;
                    if(clear>.03*job.width*job.height)return segment(job);
                }
                const assets=await loadAssets(job.maskOnly,signal,report);
                signal.throwIfAborted();
                report(job.maskOnly?'Finding subject…':'Preparing TripoSR…');
                worker=new Worker(new URL('./engine/tripo.mjs',import.meta.url),{type:'module'});
                const result=await new Promise((resolve,reject)=>{
                    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
                    if(job.maskOnly)timer=setTimeout(()=>reject(Error('Subject detection timed out.')),30000);
                    worker.onerror=e=>reject(Error(e.message||'TripoSR stopped. Close other tabs and retry.'));
                    worker.onmessage=async({data})=>{
                        if(data.setup){
                            try{worker.postMessage({file:await requestFile()})}catch(e){reject(e)}
                        }else if(data.error){
                            modelFile=null;
                            reject(Error(data.error));
                        }else if(data.bytes)resolve({...data,engine:'original'});
                        else report(data.message);
                    };
                    worker.postMessage({...job,...assets,file:job.maskOnly?null:modelFile});
                });
                if(job.maskOnly)report(result.fallback?'Basic cutout · Review selection':'Subject detected');
                return result;
            }catch(error){
                if(signal.aborted){report('Cancelled');throw signal.reason}
                report(error.message);
                if(job.maskOnly)return segment(job);
                throw error;
            }finally{
                clearTimeout(timer);
                worker?.terminate();
                cancel.removeEventListener('click',abort);
                cancel.disabled=true;
            }
        };
        window.formaAPI.webAI=true;
        id('qualityNote').textContent='TripoSR · 1.68 GB first use';
        id('localStatus').textContent='Quality · TripoSR in browser';
        document.querySelector('.intro p').textContent='Create a 3D model with TripoSR in your browser. Quality uses a 1.68 GB model on first use. Choose Fast for an outline preview.';
    }
    const style=document.createElement('style');
    style.textContent=`
    @media(max-width:950px){
        .topbar,.top-actions,.viewport-header{flex-wrap:wrap;height:auto;padding:7px;gap:4px}
        .top-actions{flex:1 1 100%}.top-actions button,#addMesh{font-size:11px;padding:6px}
        .main-layout{flex-wrap:wrap;overflow:auto;align-content:flex-start}
        .viewport{order:-1;flex:0 0 100%;height:62vh;min-width:0}
        .left-sidebar,.right-sidebar{width:50%;overflow:visible;height:auto;min-width:0}
        body:has(#welcomeContent:not(.hidden)) .viewport{height:100%}
        body.settings-open:has(#welcomeContent:not(.hidden)) .left-sidebar{width:100%;order:-2}
        .statusbar{display:none}
        .welcome-content{grid-template-columns:1fr;grid-template-rows:auto auto auto;justify-items:center;text-align:center;padding:20px}
        .welcome-icon{grid-area:1/1}.welcome-icon img{height:21vh;width:auto}
        .intro{grid-area:2/1}.intro h1{font-size:35px;margin:10px 0}
        .intro p{font-size:13px;margin-bottom:12px}.start-actions{justify-content:center}
        .launchpad{width:100%;gap:6px}.launchpad button{padding:10px}.launchpad b{font-size:11px}.launchpad span{display:none}
        .viewport-tools{flex-wrap:wrap}.image-preview{overflow:auto}
    }
    @media(max-width:540px){.left-sidebar,.right-sidebar{width:100%}.top-actions{flex-wrap:wrap}}
    `;
    document.head.append(style);
}
