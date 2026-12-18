import * as THREE from 'three';

// Keep the animated welcome model independent of the user's editable scene.
function drawMark(){
    const home=document.getElementById('welcomeContent');
    const host=home.querySelector('.welcome-icon');
    const view=new THREE.WebGLRenderer({alpha:true,antialias:true});
    const canvas=view.domElement;
    const style=document.createElement('style');
    style.textContent=`
        .welcome-icon{min-width:0;mask-image:none;background:none}
        .welcome-icon::before{content:"";position:absolute;inset:0;pointer-events:none;
            background:radial-gradient(#838fcc44 .9px,transparent 1px) center/18px 18px;
            mask-image:radial-gradient(ellipse,#000 55%,transparent 73%)}
        .welcome-icon canvas{position:relative;width:100%;height:auto;aspect-ratio:1.23;
            max-height:51vh;cursor:grab;touch-action:pan-y;filter:drop-shadow(0 10px 22px #585aff44)}
        .welcome-icon canvas:active{cursor:grabbing}
        .welcome-icon .motion-btn{position:relative;padding:7px 16px;border-radius:20px;
            background:#131c36;color:#d0ddff;border:1px solid #445483;font-size:13px}
        @media(max-width:950px){.welcome-icon canvas{height:23vh;width:100%}.welcome-icon{width:100%}}
    `;
    document.head.append(style);
    const button=document.createElement('button');
    button.className='motion-btn';button.type='button';
    canvas.tabIndex=0;canvas.setAttribute('aria-label','3D knot. Drag or use arrow keys to rotate.');
    host.replaceChildren(canvas,button);
    const scene=new THREE.Scene();
    const camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,20);
    camera.position.z=6;
    const geometry=new THREE.TorusKnotGeometry(1,.36,144,18);
    const p=geometry.attributes.position,colors=[];
    for(let i=0;i<p.count;i++){
        const hue=.66+.085*p.getX(i)+.025*p.getZ(i);
        new THREE.Color().setHSL(hue,.96,.56).toArray(colors,i*3);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    const knot=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
        vertexColors:true,roughness:.36,flatShading:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1
    }));
    knot.add(new THREE.LineSegments(new THREE.WireframeGeometry(geometry),
        new THREE.LineBasicMaterial({color:0xc8edff,transparent:true,opacity:.18})));
    knot.rotation.set(.5,0,-.45);
    const key=new THREE.DirectionalLight(0xe1f6ff,2.35);
    key.position.set(-3,4,4);
    const rim=new THREE.DirectionalLight(0xc38cff,2.5);
    rim.position.set(2,1,-3);
    scene.add(knot,key,rim,new THREE.HemisphereLight(0xffffff,0x8882ff,1.65));
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let play=!reduced.matches,frame=0,prev=0,drag=null;
    const draw=()=>view.render(scene,camera);
    function tick(now){
        frame=requestAnimationFrame(tick);
        if(prev&&now-prev<30)return;
        const dt=prev?Math.min(75,now-prev)/1000:0;
        prev=now;
        knot.rotation.y+=dt*.54;
        knot.rotation.z+=dt*.11;
        knot.position.y=.064*Math.sin(2*knot.rotation.y);
        draw();
    }
    function sync(){
        cancelAnimationFrame(frame);prev=0;
        button.textContent=play?'Ⅱ  Pause rotation':'▶  Play rotation';
        if(document.hidden||home.classList.contains('hidden')||document.body.classList.contains('show-intro'))return;
        draw();
        if(play&&!drag)frame=requestAnimationFrame(tick);
    }
    new ResizeObserver(()=>{
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h)return;
        view.setPixelRatio(Math.min(devicePixelRatio,1.75));
        view.setSize(w,h,false);
        const half=1.86/Math.min(w,h);
        camera.left=-w*half;camera.right=w*half;camera.top=h*half;camera.bottom=-h*half;
        camera.updateProjectionMatrix();sync();
    }).observe(canvas);
    button.onclick=()=>{play=!play;sync()};
    canvas.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];sync();
    };
    canvas.onpointermove=e=>{
        if(!drag||!canvas.hasPointerCapture(e.pointerId))return;
        knot.rotation.y+=(e.clientX-drag[0])*.012;
        knot.rotation.x+=(e.clientY-drag[1])*.012;
        drag=[e.clientX,e.clientY];draw();
    };
    canvas.onlostpointercapture=()=>{drag=null;sync()};
    canvas.onkeydown=e=>{
        if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
        e.preventDefault();play=false;
        knot.rotation[e.key==='ArrowLeft'||e.key==='ArrowRight'?'y':'x']+=
            e.key==='ArrowLeft'||e.key==='ArrowUp'?-.16:.16;
        sync();
    };
    const observer=new MutationObserver(sync);
    for(const target of [home,document.body])observer.observe(target,{attributes:true,attributeFilter:['class']});
    document.addEventListener('visibilitychange',sync);
    reduced.addEventListener('change',()=>{play=!reduced.matches;sync()});
    sync();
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
