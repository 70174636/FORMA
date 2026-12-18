import { segment, buildVolume } from './reconstruct.js';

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
        volume:(source,fast,textured)=>buildVolume(source,fast,textured,id('shapeProfile').value,Number(id('thickness').value)/100)
    };
    id('offline').parentElement.hidden=true;
    id('qualityNote').insertAdjacentHTML('afterend',`
        <label for="shapeProfile">3D shape</label>
        <select id="shapeProfile" style="width:100%;margin:6px 0 10px">
            <option value="auto">Auto · from outline</option>
            <option value="natural">Natural</option>
            <option value="round">Round · balls, fruit</option>
            <option value="box">Boxy · bags, boxes</option>
            <option value="thin">Thin · logos, signs</option>
        </select>
        <label for="thickness">Thickness · <output id="depthValue">100%</output></label>
        <input type="range" id="thickness" min="25" max="200" step="5" value="100" style="width:100%">
        <p class="hint">Set before import or edit the last cutout and generate again.</p>`);
    id('thickness').oninput=e=>id('depthValue').textContent=e.target.value+'%';
    id('qualityNote').textContent='Fine mesh · Mirrored back';
    id('clean').checked=true;
    id('engineStatus').textContent='FORMA Web';
    id('localStatus').textContent='AI cutout · Estimated depth';
    id('generateBtn').textContent=id('buildSubject').textContent='Generate 3D';
    document.querySelector('.left-sidebar h3').textContent='Image to 3D';
    document.querySelector('.intro p').textContent='Isolate an object and build a rounded 3D mesh from its outline. Images stay in your browser.';
    document.querySelector('.intro small').innerHTML='<a href="./FORMA-demo.webm" target="_blank" rel="noopener">Watch desktop AI demo ↗</a>';
    document.querySelector('.intro a').style.color='#a9ccff';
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
