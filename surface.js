import * as THREE from 'three';

export function createCutout() {
    const preview=document.getElementById('subject');
    const display=preview.getContext('2d');
    const photo=document.createElement('canvas');
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    const brush=document.getElementById('brush');
    const undo=document.getElementById('undoMask');
    const tools=document.getElementById('maskTools');
    let rgba,alpha,base,history=[],mode='erase',last=null,ready=false;
    const remember=()=>{history.push(alpha.slice());if(history.length>8)history.shift();};
    function draw(){
        const image=ctx.createImageData(canvas.width,canvas.height);
        image.data.set(rgba);
        for(let i=0;i<alpha.length;i++)image.data[i*4+3]=Math.round(30+.88*alpha[i]);
        ctx.putImageData(image,0,0);
        display.globalCompositeOperation='copy';
        display.drawImage(photo,0,0);
        display.globalCompositeOperation='destination-in';
        display.drawImage(canvas,0,0,preview.width,preview.height);
        display.globalCompositeOperation='source-over';
        undo.disabled=!history.length;
    }
    function paint(e){
        const rect=preview.getBoundingClientRect(),w=canvas.width,h=canvas.height;
        const x=(e.clientX-rect.left)*w/rect.width,y=(e.clientY-rect.top)*h/rect.height;
        const radius=brush.value*w/(2*rect.width);
        const [x0,y0]=last||[x,y];
        const steps=Math.ceil(Math.hypot(x-x0,y-y0)/Math.max(1,radius/3))||1;
        for(let step=1;step<=steps;step++){
            const cx=x0+(x-x0)*step/steps,cy=y0+(y-y0)*step/steps;
            for(let j=Math.max(0,Math.floor(cy-radius));j<=Math.min(h-1,cy+radius);j++)
                for(let i=Math.max(0,Math.floor(cx-radius));i<=Math.min(w-1,cx+radius);i++)
                    if((i-cx)**2+(j-cy)**2<=radius**2)alpha[j*w+i]=mode==='erase'?0:rgba[(j*w+i)*4+3];
        }
        last=[x,y]; draw();
    }
    preview.onpointerdown=e=>{
        if(!ready||tools.disabled||e.button!==0)return;
        preview.setPointerCapture(e.pointerId); remember(); last=null;paint(e);
    };
    preview.onpointermove=e=>{if(last&&preview.hasPointerCapture(e.pointerId)&&!tools.disabled)paint(e);};
    preview.onlostpointercapture=()=>{last=null};
    for(const b of tools.querySelectorAll('[data-brush]'))b.onclick=()=>{
        mode=b.dataset.brush;
        for(const el of tools.querySelectorAll('[data-brush]'))el.setAttribute('aria-pressed',el===b);
    };
    undo.onclick=()=>{if(history.length){alpha=history.pop();draw()}};
    document.getElementById('resetMask').onclick=()=>{remember();alpha=base.slice();draw()};
    document.getElementById('keepAll').onclick=()=>{
        remember();for(let i=0;i<alpha.length;i++)alpha[i]=rgba[i*4+3];draw();
    };
    return {
        reviewRequired:false,
        async prepare(image,fast){
            ready=false;history=[];last=null;
            // Keep photo detail independent of the engine's 1024px mask limit.
            const ratio=Math.min(1,4096/Math.max(image.naturalWidth,image.naturalHeight),
                Math.sqrt(8388608/(image.naturalWidth*image.naturalHeight)));
            photo.width=preview.width=Math.max(1,Math.round(image.naturalWidth*ratio));
            photo.height=preview.height=Math.max(1,Math.round(image.naturalHeight*ratio));
            const source=photo.getContext('2d');
            source.imageSmoothingQuality='high';
            source.drawImage(image,0,0,photo.width,photo.height);
            display.drawImage(photo,0,0);
            const scale=Math.min(1,1024/Math.max(image.naturalWidth,image.naturalHeight));
            const width=canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
            const height=canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
            ctx.imageSmoothingQuality='high';
            ctx.drawImage(image,0,0,width,height);
            rgba=new Uint8Array(ctx.getImageData(0,0,width,height).data.buffer);
            const result=await window.formaAPI.local({pixels:rgba,width,height,fast,maskOnly:true});
            if(result.bytes.length!==width*height)throw Error('Subject detection failed.');
            alpha=new Uint8ClampedArray(result.bytes);
            for(let i=0;i<alpha.length;i++)alpha[i]=Math.min(rgba[4*i+3],Math.max(0,(alpha[i]-70)*3));
            const selected=alpha.reduce((count,v)=>count+(v>=128),0);
            this.reviewRequired=!!window.formaAPI.volume && ((result.fallback&&!window.formaAPI.timed)||selected>alpha.length*.96||selected<alpha.length*.01);
            base=alpha.slice();ready=true;draw();
            return alpha.some(x=>x>=128);
        },
        snapshot(){
            if(!ready)throw Error('Choose your photo again.');
            const pixels=rgba.slice();
            for(let i=0;i<alpha.length;i++)pixels[4*i+3]=alpha[i];
            return {pixels,width:canvas.width,height:canvas.height};
        },
        clear(){ready=false;last=null;history=[];rgba=alpha=base=null;canvas.width=canvas.height=photo.width=photo.height=preview.width=preview.height=1}
    };
}

// Match the camera to the cutout using the upper and lower silhouette in each strip.
function matchView(geo,source,left,right,top,bottom){
    const {pixels,width}=source, p=geo.attributes.position;
    geo.computeBoundingBox();
    const center=geo.boundingBox.getCenter(new THREE.Vector3());
    const size=geo.boundingBox.getSize(new THREE.Vector3());
    const span=Math.max(size.x,size.y,size.z);
    const strips=Math.min(48,right-left+1);
    const column=u=>Math.min(strips-1,Math.max(0,Math.floor(u*strips)));
    const upper=new Float32Array(strips).fill(1),lower=new Float32Array(strips);
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        if(pixels[4*(x+y*width)+3]<128)continue;
        const k=column((x-left)/(right-left)),v=(bottom-y)/(bottom-top);
        upper[k]=Math.min(upper[k],v);lower[k]=Math.max(lower[k],v);
    }
    const u=new Float32Array(p.count),v=new Float32Array(p.count);
    const depth=new Float32Array(p.count);
    function project(tilt,distance){
        const cos=1/Math.hypot(1,tilt),sin=tilt*cos;
        let l=Infinity,r=-Infinity,t=-Infinity,b=Infinity;
        for(let i=0;i<p.count;i++){
            const x=p.getX(i)-center.x,y=p.getY(i)-center.y,z=p.getZ(i)-center.z;
            depth[i]=x*cos+z*sin;
            const scale=distance/(distance-depth[i]);
            u[i]=y*scale;v[i]=(z*cos-x*sin)*scale;
            l=Math.min(l,u[i]);r=Math.max(r,u[i]);t=Math.max(t,v[i]);b=Math.min(b,v[i]);
        }
        const low=new Float32Array(strips).fill(1),high=new Float32Array(strips);
        for(let i=0;i<p.count;i++){
            u[i]=(u[i]-l)/(r-l||1);v[i]=(v[i]-b)/(t-b||1);
            const k=column(u[i]);
            low[k]=Math.min(low[k],v[i]);high[k]=Math.max(high[k],v[i]);
        }
        let score=.2*Math.abs(Math.log(((r-l)/(t-b)) / ((right-left)/(bottom-top))));
        for(let k=0;k<strips;k++)score+=(Math.abs(low[k]-upper[k])+Math.abs(high[k]-lower[k]))/strips;
        return {score,tilt,distance,extent:[Math.max(-l,r),Math.max(-b,t)]};
    }
    let best=project(.12,span*4);
    for(const d of [2.5,4,7,12])for(let a=-4;a<=12;a++){
        const view=project(a*.04,span*d);
        if(view.score<best.score)best=view;
    }
    const view=project(best.tilt,best.distance);
    geo.userData.photoView=view;
    // Depth test prevents a foreground detail from repeating on surfaces behind it.
    const zbuf=new Float32Array(width*source.height).fill(-Infinity);
    const coords=Array.from(u,(value,i)=>{
        const x=left+value*(right-left),y=bottom-v[i]*(bottom-top);
        const offset=Math.round(y)*width+Math.round(x);
        zbuf[offset]=Math.max(zbuf[offset],depth[i]);
        return {x,y,offset};
    });
    const normal=geo.attributes.normal;
    return coords.map(({x,y,offset},i)=>{
        let nearest=depth[i];
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
            const index=offset+dy*width+dx;
            if(Math.round(x)+dx>=0&&Math.round(x)+dx<width&&zbuf[index]>nearest)nearest=zbuf[index];
        }
        const front=normal.getX(i)+view.tilt*normal.getZ(i);
        return {x,y,front,ok:pixels[4*offset+3]>150&&nearest-depth[i]<.045*span};
    });
}

// Bake the visible side into UV coordinates. Rear faces keep the inferred colours.
export function photoSurface(geo,source){
    const {pixels,width,height}=source;
    let left=width,right=0,top=height,bottom=0;
    for(let i=0;i<width*height;i++)if(pixels[i*4+3]>127){
        const x=i%width,y=Math.floor(i/width);
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    const p=geo.attributes.position,normal=geo.attributes.normal,c=geo.attributes.color;
    const info=matchView(geo,source,left,right,top,bottom);
    const map=document.createElement('canvas');
    map.width=width+12;map.height=height;
    const ctx=map.getContext('2d');
    const data=ctx.createImageData(width,height);
    data.data.set(pixels);
    for(let i=0;i<width*height;i++){
        if(pixels[4*i+3]<128)data.data.fill(255,4*i,4*i+3);
        data.data[4*i+3]=255;
    }
    ctx.fillStyle='white';ctx.fillRect(0,0,map.width,map.height);ctx.putImageData(data,0,0);
    const pos=[],norm=[],colors=[],uv=[],indices=[],seen=new Map(),input=geo.index.array;
    for(let k=0;k<input.length;k+=3){
        const a=info[input[k]],b=info[input[k+1]],d=info[input[k+2]];
        const photo=a.ok&&b.ok&&d.ok&&(a.front+b.front+d.front)>.55;
        for(let j=k;j<k+3;j++){
            const i=input[j],id=2*i+Number(photo);
            if(!seen.has(id)){
                seen.set(id,pos.length/3);
                pos.push(p.getX(i),p.getY(i),p.getZ(i));
                norm.push(normal.getX(i),normal.getY(i),normal.getZ(i));
                if(photo){
                    const {x,y}=info[i];
                    uv.push((x+.5)/map.width,1-(y+.5)/height);
                    colors.push(1,1,1);
                }else{
                    uv.push((width+6)/map.width,.5);
                    colors.push(c.getX(i),c.getY(i),c.getZ(i));
                }
            }
            indices.push(seen.get(id));
        }
    }
    for(const [key,arr,n] of [['position',pos,3],['normal',norm,3],['color',colors,3],['uv',uv,2]])
        geo.setAttribute(key,new THREE.Float32BufferAttribute(arr,n));
    geo.setIndex(indices);
    const texture=new THREE.CanvasTexture(map);
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=4;
    texture.generateMipmaps=false;
    texture.minFilter=THREE.LinearFilter;
    return texture;
}
