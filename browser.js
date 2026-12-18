import {packHandle,stored,download} from './engine/desktop.mjs';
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
        let modelFile,desktopPack;
        const pack=document.createElement('input');
        pack.type='file';pack.accept='.forma-ai';pack.id='aiPack';pack.hidden=true;
        const pick=document.createElement('button');
        pick.textContent='Load AI pack';
        pick.style.cssText='margin-top:10px;color:#abe0ff;border:1px solid #475e94;background:#172344;padding:8px 14px;border-radius:8px';
        document.querySelector('.intro small').after(document.createElement('br'),pick,pack);
        const lite=location.hostname==='forma-lite.example';
        let highFile,remembered,classic=false;
        async function usePack(file){
            modelFile=await openPack(file);
            desktopPack=file.size===2309658710?file:null;
            classic=!desktopPack;
            highFile=desktopPack?.slice(1694013520,1872661528);
            pick.textContent=desktopPack?'Desktop AI ready · Change pack':'Standard AI ready · Change pack';
            id('qualityNote').textContent=desktopPack?'IS-Net · TripoSR':'U²-Net · TripoSR';
            id('localStatus').textContent='AI pack ready';
        }
        const restore=(async()=>{
            if(!window.showOpenFilePicker)return;
            try{
                remembered=await packHandle();
                if(!remembered||modelFile)return;
                if(await remembered.queryPermission()==='granted')await usePack(await remembered.getFile());
                else pick.textContent='Reconnect AI pack';
            }catch{remembered=null}
        })();
        pick.onclick=async()=>{
            if(!window.showOpenFilePicker||lite){pack.click();return}
            try{
                if(remembered&&!modelFile&&await remembered.requestPermission()==='granted'){
                    await usePack(await remembered.getFile());return;
                }
                const [handle]=await showOpenFilePicker({types:[{description:'FORMA AI pack',accept:{'application/octet-stream':['.forma-ai']}}]});
                await usePack(await handle.getFile());
                remembered=handle;
                await packHandle(handle).catch(()=>{});
            }catch(e){
                if(e.name!=='AbortError'){remembered=null;pick.textContent='Load AI pack';pack.click()}
            }
        };
        pack.onchange=async()=>{
            if(!pack.files.length)return;
            pick.disabled=true;
            try{await usePack(pack.files[0])}catch(e){alert(e.message)}
            finally{pack.value='';pick.disabled=false}
        };
        const setup=document.createElement('dialog');
        setup.style.cssText='margin:auto;background:#141d35;color:#eef3ff;border:1px solid #495b82;border-radius:18px;max-width:min(440px,90vw);padding:24px;line-height:1.5';
        setup.innerHTML='<h2>Set up 3D reconstruction</h2><p id="modelSize" style="margin:14px 0"></p>'+
            '<p style="margin-bottom:16px">Use FORMA-Desktop.forma-ai for the Windows models. Your photos stay on this device.</p>'+
            '<form method="dialog" style="display:flex;gap:8px;flex-wrap:wrap">'+
            '<button value="get">Download models</button><button type="button" id="pickModel">Choose file</button><button value="cancel">Cancel</button>'+
            '<input hidden type="file" accept=".onnx,.forma-ai" id="modelInput"></form>';
        document.body.append(setup);
        id('pickModel').onclick=()=>id('modelInput').click();
        id('modelInput').onchange=()=>{if(id('modelInput').files.length)setup.close('file')};
        const report=message=>{id('localStatus').textContent=id('progress').textContent=message};
        async function ensureModels(job,signal){
            await restore;
            if(lite&&job.fast)return;
            if(!modelFile)modelFile=await stored('encoder');
            const needHigh=!job.fast&&!classic&&!lite;
            if(needHigh&&!highFile)highFile=await stored('cutout');
            if(modelFile&&(!needHigh||highFile))return;
            signal.throwIfAborted();
            const mb=(modelFile?0:1678)+(needHigh&&!highFile?179:0);
            id('modelSize').textContent='Download '+mb+' MB from Hugging Face once in this browser, or choose a local AI pack or encoder.';
            setup.returnValue='cancel';
            await new Promise(resolve=>{setup.onclose=resolve;setup.showModal()});
            if(setup.returnValue==='file'){
                const f=id('modelInput').files[0];id('modelInput').value='';
                if(f?.size===1678054860){modelFile=f;classic=!highFile;return}
                if(f){await usePack(f);return}
            }
            if(setup.returnValue!=='get')throw new DOMException('Cancelled','AbortError');
            if(needHigh&&!highFile)highFile=await download('cutout',signal,report);
            if(!modelFile)modelFile=await download('encoder',signal,report);
        }
        let recent;
        window.formaAPI.local=async job=>{
            const controller=new AbortController();
            const signal=controller.signal;
            const cancel=id('removeImageBtn');
            const abort=()=>controller.abort();
            cancel.disabled=false;
            cancel.addEventListener('click',abort);
            let worker,timer,key;
            try{
                await ensureModels(job,signal);
                signal.throwIfAborted();
                if(!job.maskOnly){
                    const hash=await crypto.subtle.digest('SHA-256',job.pixels);
                    key=[job.width,job.height,job.fast,!!desktopPack,...new Uint8Array(hash)].join(',');
                    if(recent?.key===key)return {...recent.result,cached:true};
                }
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
                    if(job.maskOnly)timer=setTimeout(()=>reject(Error('Subject detection timed out.')),highFile?120000:30000);
                    worker.onerror=e=>reject(Error(e.message||'TripoSR stopped. Close other tabs and retry.'));
                    worker.onmessage=async({data})=>{
                        if(data.error){
                            if(data.error.includes('verification failed')&&!desktopPack)highFile=null;
                            reject(Error(data.error));
                        }else if(data.bytes)resolve({...data,engine:job.fast?'fast':'original'});
                        else report(data.message);
                    };
                    const high=job.maskOnly&&!job.fast?highFile:null;
                    const compact=!job.maskOnly&&job.fast&&desktopPack?desktopPack.slice(1872661528):null;
                    worker.postMessage({...job,...assets,high,compact,file:job.maskOnly?null:modelFile});
                });
                if(!job.maskOnly)recent={key,result};
                if(job.maskOnly)report(result.fallback?'Basic cutout · Review selection':'Subject detected');
                return result;
            }catch(error){
                if(signal.aborted||error.name==='AbortError'){report('Cancelled');throw signal.reason||error}
                report(error.message);
                if(job.maskOnly&&(lite||modelFile)&&!highFile)return segment(job);
                throw error;
            }finally{
                clearTimeout(timer);
                worker?.terminate();
                cancel.removeEventListener('click',abort);
                cancel.disabled=true;
            }
        };
        window.formaAPI.webAI=true;
        id('qualityNote').textContent='TripoSR · Desktop quality';
        id('localStatus').textContent='Quality · TripoSR in browser';
        document.querySelector('.intro p').textContent='Import one photo to build a 3D model. Choose your desktop AI pack or download the models once in this browser.';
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
