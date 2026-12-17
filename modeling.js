import * as THREE from 'three';

export const primitives={
    Box:()=>new THREE.BoxGeometry(2,2,2),
    Sphere:()=>new THREE.SphereGeometry(1,32,32),
    Cylinder:()=>new THREE.CylinderGeometry(1,1,2,48),
    Cone:()=>new THREE.ConeGeometry(1,2,48),
    Torus:()=>new THREE.TorusGeometry(.8,.25,24,64),
    Plane:()=>new THREE.PlaneGeometry(3,3).rotateX(-Math.PI/2)
};

export function setupModeling({scene,modelObjects,transformControls:tools,selectObject,frameModels,duplicateObject,selected,refresh,busy}){
    const el=id=>document.getElementById(id);
    const menu=el('addMesh'), fields=el('meshFields');
    const blocked=()=>busy()||!el('imagePreview').classList.contains('hidden');
    menu.onchange=()=>{
        const type=menu.value,name=menu.selectedOptions[0].text;
        menu.value='';menu.blur();
        if(blocked()||!Object.hasOwn(primitives,type))return;
        const mesh=new THREE.Mesh(primitives[type](),new THREE.MeshStandardMaterial({
            color:0xbcbcbc,roughness:.55,side:type==='Plane'?THREE.DoubleSide:THREE.FrontSide
        }));
        const box=new THREE.Box3();
        for(const o of modelObjects)if(o.visible)box.expandByObject(o);
        const bounds=new THREE.Box3().setFromObject(mesh);
        mesh.position.y=-bounds.min.y;
        if(!box.isEmpty())mesh.position.x=box.max.x-bounds.min.x+.35;
        let label=name,n=1;
        while(modelObjects.some(o=>o.userData.name===label))label=name+'.'+String(n++).padStart(3,'0');
        mesh.userData={name:label,geometryName:type,yUp:true,locked:false};
        modelObjects.push(mesh);scene.add(mesh);selectObject(mesh);frameModels(modelObjects);
    };
    const modes=['moveBtn','rotateBtn','scaleBtn'];
    const old=el('moveBtn').parentElement;
    el('toolModes').append(...modes.map(el),el('transformStatus'));
    old.remove();
    const inputs=[];
    for(const [key,title] of [['position','Location'],['rotation','Rotation °'],['scale','Scale']]){
        const row=document.createElement('div');
        row.textContent=title;
        for(const axis of 'xyz'){
            const input=document.createElement('input');
            input.type='number';input.step=key==='rotation'?1:.1;
            input.setAttribute('aria-label',title+' '+axis.toUpperCase());
            input.placeholder=axis.toUpperCase();
            input.onchange=()=>{
                const obj=selected(),v=input.valueAsNumber;
                if(obj&&!obj.userData.locked&&Number.isFinite(v)&&Math.abs(v)<=100000&&(key!=='scale'||Math.abs(v)>=.001)){
                    obj[key][axis]=key==='rotation'?THREE.MathUtils.degToRad(v):v;
                    obj.updateMatrixWorld();refresh();
                }
                sync();
            };
            input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
            inputs.push({key,axis,input});row.append(input);
        }
        el('vectors').append(row);
    }
    el('snap').onchange=()=>{
        const on=el('snap').checked;
        tools.setTranslationSnap(on?.25:null);
        tools.setRotationSnap(on?Math.PI/12:null);
        tools.setScaleSnap(on?.1:null);
    };
    const mats=obj=>[].concat(obj.material);
    for(const id of ['baseColor','roughness','metalness']){
        el(id).oninput=()=>{
            const obj=selected();
            if(!obj||obj.userData.locked)return;
            for(const m of mats(obj)){
                if(id==='baseColor')m.color.set(el(id).value);
                else m[id]=el(id).valueAsNumber;
            }
        };
    }
    function sync(){
        const obj=selected();
        menu.disabled=blocked();
        fields.disabled=!obj||obj.userData.locked||blocked();
        for(const {key,axis,input} of inputs){
            const v=obj?.[key][axis];
            input.value=obj?Number((key==='rotation'?THREE.MathUtils.radToDeg(v):v).toFixed(4)):'';
        }
        const m=obj&&mats(obj)[0];
        el('baseColor').value=m?'#'+m.color.getHexString():'#888888';
        el('roughness').value=m?.roughness??.5;
        el('metalness').value=m?.metalness??0;
        modes.forEach((id,i)=>el(id).setAttribute('aria-pressed',String(!!obj&&tools.mode===['translate','rotate','scale'][i])));
    }
    const observer=new MutationObserver(sync);
    observer.observe(el('objectList'),{childList:true});
    observer.observe(el('imagePreview'),{attributes:true,attributeFilter:['class']});
    observer.observe(el('importBtn'),{attributes:true,attributeFilter:['disabled']});
    tools.addEventListener('objectChange',sync);
    tools.addEventListener('mode-changed',sync);
    el('orientation').addEventListener('click',sync);
    document.addEventListener('keydown',e=>{
        if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||blocked()||e.target.matches('input,select,textarea')||
            document.querySelector('dialog[open],#renameModal:not(.hidden)'))return;
        const key=e.key.toLowerCase(),obj=selected();
        if(e.shiftKey&&key==='a'){e.preventDefault();menu.focus();menu.showPicker();return}
        if(!obj)return;
        if(e.shiftKey&&key==='d'){duplicateObject(obj);return}
        if(key==='f'){frameModels([obj]);return}
        const id={g:'moveBtn',r:'rotateBtn',s:'scaleBtn'}[key];
        if(id&&!obj.userData.locked){
            if(el('clean').checked)el('clean').click();
            el(id).click();
        }
    });
    sync();
}
