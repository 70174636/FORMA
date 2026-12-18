import * as THREE from 'three';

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
        local({pixels,width,height}){
            const bytes=new Uint8Array(width*height);
            for(let i=0;i<bytes.length;i++)bytes[i]=pixels[4*i+3];
            return {bytes};
        },
        relief({pixels,width,height},fast,textured){
            const scale=Math.min(1,(fast?104:220)/Math.max(width,height));
            const nx=Math.max(2,Math.round(width*scale)),ny=Math.max(2,Math.round(height*scale));
            const pos=[],uv=[],faces=[],valid=[];
            const size=Math.max(width,height);
            for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
                const u=x/(nx-1),v=y/(ny-1);
                const k=4*(Math.round(v*(height-1))*width+Math.round(u*(width-1)));
                const l=(.2126*pixels[k]+.7152*pixels[k+1]+.0722*pixels[k+2])/255;
                pos.push(l*.24,(u-.5)*2*width/size,(.5-v)*2*height/size);
                uv.push(u,1-v);valid.push(pixels[k+3]>127);
                if(!x||!y)continue;
                const d=y*nx+x,b=d-nx,c=d-1,a=b-1;
                if(valid[a]&&valid[c]&&valid[b])faces.push(a,c,b);
                if(valid[b]&&valid[c]&&valid[d])faces.push(b,c,d);
            }
            if(!faces.length)throw Error('Restore more of the photo to build a relief.');
            const geo=new THREE.BufferGeometry();
            geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
            geo.setIndex(faces);geo.computeVertexNormals();
            let map=null;
            if(textured){
                const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
                canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels),width,height),0,0);
                map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
            }
            return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide}));
        }
    };
    id('offline').parentElement.hidden=true;
    id('engineStatus').textContent='FORMA Web';
    id('localStatus').textContent='Photo relief · Brightness controls depth';
    id('generateBtn').textContent=id('buildSubject').textContent='Build relief';
    document.querySelector('.left-sidebar h3').textContent='Photo relief';
    document.querySelector('.intro p').textContent='Turn a photo into a raised surface or build a 3D scene from shapes. Your images stay in this browser.';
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
