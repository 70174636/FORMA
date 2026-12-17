import * as THREE from 'three';

// Draw a faceted knot once, without keeping a second WebGL context alive.
function drawMark(){
    const canvas=document.createElement('canvas');
    canvas.width=640;canvas.height=480;
    const ctx=canvas.getContext('2d');
    const mesh=new THREE.TorusKnotGeometry(1,.36,132,16,2,3);
    mesh.rotateX(.5); mesh.rotateZ(-.45);
    const p=mesh.attributes.position, idx=mesh.index.array, faces=[];
    const light=new THREE.Vector3(-.4,.8,.6).normalize();
    for(let i=0;i<idx.length;i+=3){
        const points=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(p,idx[i+j]));
        const normal=THREE.Triangle.getNormal(...points,new THREE.Vector3());
        if(normal.z<=0)continue;
        faces.push({points,z:points.reduce((sum,v)=>sum+v.z,0),shade:normal.dot(light)});
    }
    const box=new THREE.Box3().setFromBufferAttribute(p);
    const center=box.getCenter(new THREE.Vector3()), size=box.getSize(new THREE.Vector3());
    const scale=Math.min(620/size.x,460/size.y);
    ctx.translate(320,240);
    for(const {points,shade,z} of faces.sort((a,b)=>a.z-b.z)){
        ctx.beginPath();
        for(const v of points)ctx.lineTo((v.x-center.x)*scale,(center.y-v.y)*scale);
        ctx.closePath();
        ctx.fillStyle='hsl('+(243+points[0].x*30-15*shade)+' 94% '+(48+25*shade+z*2)+'%)';
        ctx.fill();ctx.strokeStyle='rgba(197,220,255,.28)';ctx.lineWidth=.85;ctx.stroke();
    }
    mesh.dispose();
    const mark=new Image();mark.src=canvas.toDataURL();mark.alt='';
    document.querySelector('.welcome-icon').replaceChildren(mark);
}

export function setupStudio({viewport,renderer,camera,scene,controls,gridHelper,transformControls,selection,modelObjects,importImage}){
    const el=id=>document.getElementById(id);
    const spin=el('spin'),clean=el('clean'),angle=el('angle'),save=el('snapshot');
    const gizmo=transformControls.getHelper();
    function showHelpers(){
        if(selection())selection().visible=!clean.checked;
        gizmo.visible=!!transformControls.object&&!clean.checked;
        transformControls.enabled=!clean.checked;
        gridHelper.visible=el('showGrid').checked;
    }
    clean.onchange=showHelpers;
    el('showGrid').onchange=showHelpers;
    function stop(){
        spin.checked=false;controls.autoRotate=false;
    }
    spin.onchange=()=>{
        controls.autoRotate=spin.checked;
        controls.autoRotateSpeed=1.4;
        angle.value='free';
    };
    controls.addEventListener('start',()=>{stop();angle.value='free'});
    el('resetViewBtn').addEventListener('click',stop);
    const directions={Front:[0,0,1],Right:[1,0,0],Top:[0,1,.0001],Isometric:[1,1,1]};
    angle.onchange=()=>{
        stop();
        const dir=directions[angle.value];
        if(!dir){el('resetViewBtn').click();return}
        const box=new THREE.Box3();
        for(const obj of modelObjects)if(obj.visible)box.expandByObject(obj);
        if(box.isEmpty())return;
        const sphere=box.getBoundingSphere(new THREE.Sphere());
        const half=Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*Math.min(camera.aspect,1));
        const distance=1.1*sphere.radius/Math.sin(half);
        controls.maxDistance=Math.max(controls.maxDistance,distance*3);
        controls.target.copy(sphere.center);
        camera.position.fromArray(dir).setLength(distance).add(sphere.center);
        controls.update();
    };
    for(const button of document.querySelectorAll('[data-bg]')){
        button.style.backgroundColor=button.dataset.bg;
        button.title=button.ariaLabel;
        button.onclick=()=>{
            scene.background.set(button.dataset.bg);
            for(const swatch of button.parentElement.querySelectorAll('button'))
                swatch.setAttribute('aria-pressed',String(button===swatch));
        };
    }
    save.onclick=()=>{
        if(!modelObjects.some(o=>o.visible))return;
        try{
            gridHelper.visible=gizmo.visible=false;
            if(selection())selection().visible=false;
            renderer.render(scene,camera);
            renderer.domElement.toBlob(blob=>{
                if(!blob)return;
                const a=document.createElement('a');
                a.href=URL.createObjectURL(blob);
                a.download='FORMA-'+Date.now()+'.png';
                a.click();
                setTimeout(()=>URL.revokeObjectURL(a.href),30000);
            },'image/png');
        }finally{showHelpers()}
    };
    function sync(){
        const empty=!modelObjects.some(o=>o.visible)||!el('imagePreview').classList.contains('hidden');
        save.disabled=angle.disabled=clean.disabled=spin.disabled=empty;
        if(empty){stop();angle.value='free'}
        showHelpers();
    }
    const observer=new MutationObserver(sync);
    observer.observe(el('objectList'),{childList:true});
    observer.observe(el('imagePreview'),{attributes:true,attributeFilter:['class']});
    sync();
    window.addEventListener('dragover',event=>event.preventDefault());
    window.addEventListener('drop',event=>event.preventDefault());
    viewport.ondragover=event=>{
        if(event.dataTransfer.types.includes('Files')&&!el('importBtn').disabled)viewport.classList.add('dropping');
    };
    viewport.ondragleave=event=>{
        if(!viewport.contains(event.relatedTarget))viewport.classList.remove('dropping');
    };
    viewport.ondrop=event=>{
        viewport.classList.remove('dropping');
        if(el('importBtn').disabled)return;
        const files=event.dataTransfer.files;
        if(files.length!==1||!/[.](jpe?g|png|webp)$/i.test(files[0].name))
            return alert('Drop one JPG, PNG or WebP image.');
        const path=window.formaAPI.droppedPath(files[0]);
        if(path)importImage(path);
        else alert('Save the image to your computer before dropping it here.');
    };
    for(const button of document.querySelectorAll('[data-start]'))button.onclick=()=>{
        if(el('importBtn').disabled)return;
        const action=button.dataset.start;
        if(action==='open')return el('loadProjectBtn').click();
        if(action==='settings'){
            document.body.classList.toggle('settings-open');
            return;
        }
        el('addMesh').value=action;
        el('addMesh').dispatchEvent(new Event('change'));
    };
    drawMark();
}
