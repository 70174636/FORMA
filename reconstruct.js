import * as THREE from 'three';

// U²-Net small (Xuebin Qin et al.), processed locally with ONNX Runtime Web.
let ready;
async function loadModel(){
    const ort=await import('./engine/ort.wasm.min.mjs');
    ort.env.wasm.numThreads=1;
    ort.env.wasm.wasmPaths=new URL('./engine/',import.meta.url).href;
    const response=await fetch(new URL('./engine/u2netp.onnx',import.meta.url));
    if(!response.ok)throw Error('Model unavailable');
    const session=await ort.InferenceSession.create(await response.arrayBuffer(),{executionProviders:['wasm']});
    return {ort,session};
}
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(x,lo));
export async function segment({pixels,width:w,height:h}){
    const bytes=new Uint8Array(w*h);
    let clear=0;
    for(let i=0;i<bytes.length;i++){
        bytes[i]=pixels[i*4+3];
        if(bytes[i]<32)clear++;
    }
    if(clear>.03*w*h)return {bytes};
    const size=320,n=size*size;
    const input=new Float32Array(3*n);
    const mean=[.485,.456,.406],std=[.229,.224,.225];
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const i=4*(Math.floor((y+.5)*h/size)*w+Math.floor((x+.5)*w/size));
        for(let c=0;c<3;c++)input[c*n+y*size+x]=(pixels[i+c]/255-mean[c])/std[c];
    }
    try{
        const {ort,session}=await (ready??=loadModel());
        const tensor=new ort.Tensor('float32',input,[1,3,size,size]);
        const out=session.outputNames[0];
        const result=await session.run({[session.inputNames[0]]:tensor},[out]);
        const mask=result[out].data;
        let min=Infinity,max=-Infinity;
        for(const v of mask){min=Math.min(min,v);max=Math.max(max,v)}
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const u=clamp((x+.5)*size/w-.5,0,318.999),v=clamp((y+.5)*size/h-.5,0,318.999);
            const k=Math.floor(v)*size+Math.floor(u),a=u%1,b=v%1;
            const value=(1-b)*((1-a)*mask[k]+a*mask[k+1])+b*((1-a)*mask[k+size]+a*mask[k+size+1]);
            bytes[x+y*w]=Math.round(255*clamp(((value-min)/(max-min||1)-.23)/.57,0,1));
        }
        tensor.dispose();result[out].dispose();
    }catch(error){
        console.warn('AI unavailable, using border colors',error);
        ready=null;
        // Color-distance fallback for photos taken against a uniform backdrop.
        const colors=[];
        for(let k=0;k<32;k++){
            const x=Math.floor(w*(k+.5)/32),y=Math.floor(h*(k+.5)/32);
            for(const j of [x,x+w*(h-1),y*w,y*w+w-1])colors.push(j*4);
        }
        for(let i=0;i<w*h;i++){
            let count=0;
            for(const j of colors){
                const diff=Math.abs(pixels[4*i]-pixels[j])+Math.abs(pixels[4*i+1]-pixels[j+1])+Math.abs(pixels[4*i+2]-pixels[j+2]);
                if(diff<85&&++count===4)break;
            }
            bytes[i]=count>=4?0:255;
        }
        return {bytes,fallback:true};
    }
    return {bytes};
}

export function buildVolume({pixels,width:w,height:h,photo},fast,textured,profile='natural',thickness=1){
    let left=w,top=h,right=-1,bottom=-1;
    for(let i=0;i<w*h;i++)if(pixels[i*4+3]>=128){
        const x=i%w,y=Math.floor(i/w);
        left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
    }
    const width=right-left+1,height=bottom-top+1,span=Math.max(width,height);
    if(width<3||height<3)throw Error('Restore more of the object first.');
    const scale=Math.min(1,(fast?128:288)/span);
    const nx=Math.max(4,Math.round(width*scale)),ny=Math.max(4,Math.round(height*scale));
    const stride=nx+2,n=stride*(ny+2);
    const dist=new Float32Array(n),luma=new Float32Array(n),source=new Int32Array(n);
    for(let y=1;y<=ny;y++)for(let x=1;x<=nx;x++){
        const k=y*stride+x;
        const i=(top+Math.floor((y-.5)*height/ny))*w+left+Math.floor((x-.5)*width/nx);
        if(pixels[4*i+3]<128)continue;
        source[k]=i;
        luma[k]=(.21*pixels[4*i]+.72*pixels[4*i+1]+.07*pixels[4*i+2])/255;
        dist[k]=10000;
    }
    // Two-pass chamfer distance gives rounded edges and thinner narrow parts.
    for(const dir of [1,-1])for(let j=1;j<n-1;j++){
        const k=dir>0?j:n-1-j;
        if(!dist[k])continue;
        const up=k-dir*stride;
        dist[k]=Math.min(dist[k],1+dist[k-dir],1+dist[up],1.414+dist[up-1],1.414+dist[up+1]);
    }
    const depth=new Float32Array(n),pos=[],uv=[],faces=[],indices=new Int32Array(n).fill(-1);
    // Size the cross-section from the body, so a long handle or strap
    // cannot determine the thickness of the entire object.
    let core=1;
    for(const d of dist)core=Math.max(core,d);
    const unit=2/Math.max(nx,ny);
    if(profile==='auto'){
        let count=0,disagreement=0;
        for(let y=1;y<=ny;y++)for(let x=1;x<=nx;x++){
            const inside=dist[y*stride+x]>0;
            const ellipse=((2*x-1)/nx-1)**2+((2*y-1)/ny-1)**2<=1;
            if(inside)count++;
            if(inside!==ellipse)disagreement++;
        }
        profile=count>.93*nx*ny?'box':disagreement<.07*nx*ny?'round':'natural';
    }
    const [radius,halfDepth]={
        natural:[core*.88,core*.52],round:[core,core],
        box:[core*.14,core*.38],thin:[core*.08,core*.08]
    }[profile];
    for(let k=0;k<n;k++)if(dist[k]){
        const t=Math.min(1,(dist[k]-.65)/radius);
        // Dark fabrics should have the same volume as light fabrics.
        const detail=profile==='natural'?1+.045*(luma[k]-.5):1;
        depth[k]=unit*halfDepth*thickness*Math.sqrt(t*(2-t))*detail;
    }
    const neighbors=[-1,1,-stride,stride];
    for(let pass=0;pass<6;pass++){
        const prev=depth.slice();
        for(let k=0;k<n;k++)if(dist[k]>1){
            depth[k]=(2*prev[k]+neighbors.reduce((s,d)=>s+prev[k+d],0))/6;
        }
    }
    // Pair front/back vertices, then close every exposed triangle edge.
    const boundaries=new Map();
    function vertex(k){
        if(indices[k]!==-1)return indices[k];
        const x=k%stride,y=Math.floor(k/stride),z=depth[k];
        // Pull rim texture samples inward to keep background colors off side walls.
        let sample=k;
        for(let step=0;step<3&&dist[sample]<3.5;step++){
            const prev=sample;
            for(const offset of [-1,1,-stride,stride,stride+1,stride-1,-stride-1,-stride+1]){
                if(dist[prev+offset]>dist[sample])sample=prev+offset;
            }
            if(sample===prev)break;
        }
        const i=source[sample];
        const v=indices[k]=pos.length/3;
        for(const d of [z,-z]){
            pos.push(d,((x-.5)/nx-.5)*2*width/span,(.5-(y-.5)/ny)*2*height/span);
            uv.push((i%w+.5)/w,1-(Math.floor(i/w)+.5)/h);
        }
        return v;
    }
    function triangle(i,j,k){
        const a=vertex(i),b=vertex(j),c=vertex(k);
        faces.push(a,b,c,c+1,b+1,a+1);
        for(const [s,t] of [[a,b],[b,c],[c,a]]){
            const key=Math.min(s,t)*(2*n)+Math.max(s,t);
            if(!boundaries.delete(key))boundaries.set(key,[s,t]);
        }
    }
    for(let y=1;y<ny;y++)for(let x=1;x<nx;x++){
        const a=y*stride+x,b=a+1,c=a+stride,d=c+1;
        if(dist[b]&&dist[c]){
            if(dist[a])triangle(a,c,b);
            if(dist[d])triangle(b,c,d);
        }else if(dist[a]&&dist[d]){
            if(dist[b])triangle(a,d,b);
            if(dist[c])triangle(a,c,d);
        }
    }
    for(const [a,b] of boundaries.values())faces.push(b,a,a+1,b,a+1,b+1);
    if(!faces.length)throw Error('No subject selected. Use Restore to select the object.');
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(faces);geo.computeVertexNormals();
    let map=null;
    if(textured){
        // Snapshot independently: clearing the cutout resets the photo canvas.
        const canvas=document.createElement('canvas');
        canvas.width=photo?.width||w;canvas.height=photo?.height||h;
        const ctx=canvas.getContext('2d');
        if(photo)ctx.drawImage(photo,0,0);
        else ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels),w,h),0,0);
        map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
        map.minFilter=THREE.LinearMipmapLinearFilter;
    }
    return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map,roughness:.86,side:THREE.DoubleSide}));
}
