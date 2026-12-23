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
    let photo,photoURL;
    function remember(file){
        photo=file;
        return file?.name;
    }
    window.formaAPI={
        appName:'FORMA',onStage(){},
        droppedPath:remember,
        selectImage:async()=>remember(await choose('image/jpeg,image/png,image/webp')),
        getImageData:async()=>{
            if(photoURL)URL.revokeObjectURL(photoURL);
            photoURL=URL.createObjectURL(photo);
            return photoURL;
        },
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
    const paired=location.origin==='https://forma-studio-3d.vercel.app'&&location.hash==='#desktop';
    const ai=location.origin===endpoint||paired;
    if(ai){
        delete window.formaAPI.volume;
        window.formaAPI.local=async({pixels,width,height,fast,maskOnly,signal})=>{
            const mode=maskOnly?(fast?'mask':'maskHQ'):(fast?(paired?'balanced':'fast'):'original');
            id('progress').textContent=maskOnly?'Processing Image':'Generating 3D Model';
            let response;
            try{
                response=await fetch(endpoint+'/ai/'+mode+'/'+width+'/'+height,{
                    method:'POST',signal,headers:{'Content-Type':'application/octet-stream'},body:pixels
                });
            }catch{
                signal.throwIfAborted();
                const message=paired?'Run Start-FORMA-Web.cmd and allow local network access.':'Start FORMA AI on this PC or open '+endpoint;
                id('localStatus').textContent=message;
                throw Error(message);
            }
            if(response.status===409)throw Error('Windows engine busy. Please retry shortly.');
            if(!response.ok)throw Error('Check the FORMA AI window on this PC and try again.');
            return {bytes:new Uint8Array(await response.arrayBuffer()),engine:mode,cached:response.headers.get('X-Forma-Cache')==='hit'};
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
    if(paired){
        window.formaAPI.paired=true;
        id('engineStatus').textContent='FORMA Web · Windows engine';
        id('localStatus').textContent='TripoSR · This PC';
        id('qualityNote').textContent='Full precision · Fine mesh';
        document.querySelector('.intro p').textContent='Keep Start-FORMA-Web.cmd open. This tab uses the Windows AI engine on this computer.';
    }
    if(!ai){
        let modelFile,desktopPack;
        const pack=document.createElement('input');
        pack.type='file';pack.accept='.forma-ai';pack.id='aiPack';pack.hidden=true;
        const pick=document.createElement('button');
        pick.textContent='Use desktop AI pack';
        pick.style.cssText='margin-top:10px;color:#abe0ff;border:1px solid #475e94;background:#172344;padding:8px 14px;border-radius:8px';
        id('qualityNote').after(pick,pack);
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
            if(!window.showOpenFilePicker||location.hash==='#gpu')return;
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
        const report=message=>{id('localStatus').textContent=id('progress').textContent=message};
        async function ensureModels(job,signal){
            await restore;
            signal.throwIfAborted();
            if(window.formaAPI.timed){
                // Never start a large transfer in the time-limited mode.
                if(!job.maskOnly&&!modelFile)modelFile=await stored('encoder');
                if(!job.maskOnly&&!modelFile)return false;
                return true;
            }
            if(job.maskOnly){
                if(!job.fast&&!classic&&!lite&&!highFile){
                    highFile=await stored('cutout')||await download('cutout',signal,report);
                }
            }else if(!modelFile){
                modelFile=await stored('encoder')||await download('encoder',signal,report);
            }
        }
        const recent=new Map();
        window.formaAPI.local=async job=>{
            const controller=new AbortController();
            const signal=controller.signal;
            const cancel=id('removeImageBtn');
            const abort=()=>controller.abort();
            cancel.disabled=false;
            cancel.addEventListener('click',abort);
            let worker,timer,key;
            const timed=window.formaAPI.timed;
            let expired=false;
            if(timed){
                const remaining=window.formaAPI.deadline-performance.now();
                const budget=job.maskOnly?Math.min(40000,remaining):remaining;
                if(budget<=0){
                    cancel.removeEventListener('click',abort);
                    cancel.disabled=true;
                    return job.maskOnly?segment(job):{preview:true};
                }
                timer=setTimeout(()=>{expired=true;abort()},budget);
            }
            try{

                signal.throwIfAborted();
                {
                    await restore;
                    const hash=await crypto.subtle.digest('SHA-256',job.pixels);
                    key=[job.width,job.height,job.fast,!!desktopPack,classic,...new Uint8Array(hash)].join(',');
                    signal.throwIfAborted();
                    const entry=recent.get(!!job.maskOnly);
                    if(entry?.key===key)return {...entry.result,cached:true};
                }
                if(job.maskOnly){
                    let clear=0;
                    for(let i=3;i<job.pixels.length;i+=4)if(job.pixels[i]<32)clear++;
                    if(clear>.03*job.width*job.height)return segment(job);
                }
                const available=await ensureModels(job,signal);
                signal.throwIfAborted();
                if(available===false)return {preview:true};
                const assets=await loadAssets(job.maskOnly,signal,report);
                signal.throwIfAborted();
                report(job.maskOnly?'Finding subject…':'Preparing TripoSR…');
                worker=new Worker(new URL('./engine/tripo.mjs',import.meta.url),{type:'module'});
                const result=await new Promise((resolve,reject)=>{
                    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
                    if(!timed&&!job.maskOnly)timer=setTimeout(()=>reject(Error('Browser generation timed out. Try the Windows engine.')),600000);
                    if(job.maskOnly&&!timed)timer=setTimeout(()=>reject(Error('Subject detection timed out.')),highFile?120000:30000);
                    worker.onerror=e=>reject(Error(e.message||'TripoSR stopped. Close other tabs and retry.'));
                    worker.onmessage=async({data})=>{
                        if(data.error){
                            if(data.error.includes('verification failed')&&!desktopPack)highFile=null;
                            if(data.error.includes('does not match'))modelFile=null;
                            reject(Error(data.error));
                        }else if(data.bytes)resolve({...data,engine:job.fast?'fast':'original'});
                        else report(timed&&!job.maskOnly?data.message+' · Auto':data.message);
                    };
                    const high=job.maskOnly&&!job.fast?highFile:null;
                    const compact=!job.maskOnly&&job.fast&&desktopPack?desktopPack.slice(1872661528):null;
                    worker.postMessage({...job,...assets,high,compact,file:job.maskOnly?null:modelFile});
                });
                if(!result.fallback)recent.set(!!job.maskOnly,{key,result});
                if(job.maskOnly)report(result.fallback?'Basic cutout · Review selection':'Subject detected');
                return result;
            }catch(error){
                if(timed&&(expired||!signal.aborted)){
                    if(job.maskOnly){
                        report('Selecting the foreground from background colors…');
                        return segment(job);
                    }
                    return {preview:true};
                }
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
        window.formaAPI.timed=!lite;
        id('qualityNote').textContent='TripoSR · Desktop quality';
        id('localStatus').textContent='Quality · TripoSR in browser';
        document.querySelector('.intro p').textContent='Browser Quality downloads 1.86 GB on first use. Choose a desktop pack in Import settings to reuse your models.';
    }
    const api=window.formaAPI;
    api.browser=true;
    const gpu=!ai&&location.origin==='https://forma-studio-3d.vercel.app'&&location.hash==='#gpu';
    if(gpu){
        api.timed=false;
        api.gpu=true;
        id('aiPack').previousElementSibling.hidden=true;
        id('engineStatus').textContent='Cloud GPU';
        document.querySelector('.intro p').textContent='Cloud mode sends your photo to the FORMA GPU service for reconstruction.';
        id('localStatus').textContent='GPU · Connection checked on import';
        id('qualityNote').textContent='TripoSR · GPU Quality';
        id('quick').hidden=true;
        id('quality').disabled=true;
    }
    if(!ai&&location.origin==='https://forma-studio-3d.vercel.app'){
        const link=document.createElement('a');
        link.textContent=gpu?'Use browser instead':'Use cloud GPU (uploads photo)';
        link.href=gpu?'/studio/':'/studio/#gpu';
        link.onclick=e=>{e.preventDefault();location.replace(link.href);location.reload()};
        link.style.cssText='display:block;color:#a7c7ff;margin:12px 0';
        document.querySelector('.intro small').after(link);
        if(!gpu){
            const pc=document.createElement('a');
            pc.textContent='Use Windows engine · requires Start-FORMA-Web.cmd';
            pc.href='/studio/#desktop';
            pc.style.cssText=link.style.cssText;
            pc.onclick=e=>{e.preventDefault();location.replace(pc.href);location.reload()};
            link.after(pc);
        }
    }
    const baseLocal=api.local;
    let pending=false, browserFallback=false;
    api.local=async job=>{
        if(pending)throw Error('Generation is already running.');
        pending=true;
        const cancel=id('removeImageBtn'),ctrl=new AbortController();
        const stop=()=>ctrl.abort(),started=performance.now();
        const announce=message=>{id('progress').textContent=id('localStatus').textContent=message};
        let timer;
        try{
            if(browserFallback)return await baseLocal({...job,fast:false});
            if(!gpu&&!ai)return await baseLocal(job);
            cancel.disabled=false;
            cancel.addEventListener('click',stop);
            timer=setTimeout(()=>ctrl.abort(new DOMException('Generation timed out. Please retry.','TimeoutError')),gpu?480000:490000);
            const result=gpu?await (await import('./engine/jobs.mjs')).gpuJob(job,ctrl.signal,announce):
                await baseLocal({...job,signal:ctrl.signal});
            ctrl.signal.throwIfAborted();
            return result;
        }catch(e){
            if(gpu&&!ctrl.signal.aborted&&api.webAI&&e.name!=='AbortError'){
                clearTimeout(timer);
                cancel.removeEventListener('click',stop);
                if(!confirm('Cloud reconstruction failed: '+e.message+'\n\nContinue with TripoSR on this device? First use can download up to 1.86 GB and take several minutes. No installation required. Cancel to stop.')){
                    throw new DOMException('Cancelled','AbortError');
                }
                browserFallback=true;
                api.gpu=false;
                id('engineStatus').textContent='Browser AI';
                id('qualityNote').textContent='TripoSR · Browser Quality';
                document.querySelector('.intro p').textContent='Using browser AI for this session. Reload to retry the cloud GPU.';
                announce('Starting browser reconstruction');
                return await baseLocal({...job,fast:false});
            }
            const reason=ctrl.signal.aborted?ctrl.signal.reason:e;
            announce(reason.name==='AbortError'?'Cancelled':reason.message);
            throw reason;
        }finally{
            clearTimeout(timer);cancel.removeEventListener('click',stop);pending=false;
            cancel.disabled=false;
            console.info('FORMA timing',job.maskOnly?'cutout':'inference',Math.round(performance.now()-started),'ms');
        }
    };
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
