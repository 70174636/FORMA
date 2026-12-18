import * as ort from './ort.wasm.min.mjs';
import {surfaceNets} from './nets.mjs';
import {segment} from './subject.mjs';
ort.env.wasm.numThreads=self.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||1):1;
const tensor=(data,dims)=>new ort.Tensor('float32',data,dims);
const stage=message=>postMessage({message});
const options={executionProviders:['wasm'],graphOptimizationLevel:'basic',enableMemPattern:false,enableCpuMemArena:false};
const size=1678054860;
const binary=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
async function encode(image,file,layers){
    if(!file)throw Error('Choose the desktop pack or download the encoder first.');
    if(file.size!==size)throw Error('Expected the 1.68 GB image_to_triplanes.onnx file.');
    const values={image:tensor(image,[1,3,512,512])};
    // Layer boundaries keep each ONNX graph small enough for 32-bit WebAssembly.
    for(const [i,{head,spans,tail,hash}] of layers.entries()){
        stage('TripoSR · '+(i+1)+' / '+layers.length);
        const blob=new Blob([binary(head),...spans.map(([a,b])=>file.slice(a,b)),binary(tail)]);
        const bytes=new Uint8Array(await blob.arrayBuffer());
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==hash){
            if(file.name==='tripo-9e030d7d.onnx'){
                const dir=await navigator.storage.getDirectory();
                await dir.removeEntry(file.name);
            }
            throw Error('TripoSR file does not match this version. Retry generation to reload it.');
        }
        const model=await ort.InferenceSession.create(bytes,options);
        try{
            const inputs=Object.fromEntries(model.inputNames.map(k=>[k,values[k]]));
            const outputs=await model.run(inputs);
            for(const name of Object.keys(outputs))values[name]?.dispose();
            Object.assign(values,outputs);
        }finally{await model.release()}
    }
    for(const [name,t] of Object.entries(values))if(name!=='triplanes')t.dispose();
    return values.triplanes;
}
async function verified(blob,expected){
    const bytes=new Uint8Array(await blob.arrayBuffer());
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')!==expected)
        throw Error('AI model verification failed. Choose a compatible desktop pack.');
    return bytes;
}
self.onmessage=async({data:job})=>{
    try{
        ort.env.wasm.wasmBinary=job.wasm;
        if(job.maskOnly){
            if(job.high){
                stage('IS-Net · Selecting subject at 1024 px…');
                try{
                    job.weights=await verified(job.high,'60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a');
                }catch(error){
                    if(job.high.name==='isnet-60920e99.onnx'){
                        const dir=await navigator.storage.getDirectory();
                        await dir.removeEntry(job.high.name);
                        throw Error('IS-Net verification failed. Retry detection to reload it.');
                    }
                    throw error;
                }
            }
            const result=await segment({...job,ort});
            postMessage(result,[result.bytes.buffer]);
            return;
        }
        const bytes=await build(job);
        postMessage({bytes},[bytes.buffer]);
    }catch(e){postMessage({error:String(e.message||e)})}
};

function prepare(pixels,w,h) {
    let x0=w,x1=-1,y0=h,y1=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        if(pixels[4*(y*w+x)+3]<128)continue;
        x0=Math.min(x,x0); x1=Math.max(x,x1); y0=Math.min(y,y0); y1=Math.max(y,y1);
    }
    if(x1-x0<4||y1-y0<4)throw Error('No subject. Restore part of the image first.');
    const side=Math.max(x1-x0+1,y1-y0+1)/.85;
    const out=new Float32Array(3*512*512).fill(.5);
    for(let y=0;y<512;y++)for(let x=0;x<512;x++){
        const u=(x0+x1)/2+(x-255.5)*side/512, v=(y0+y1)/2+(y-255.5)*side/512;
        const ix=Math.floor(u),iy=Math.floor(v);
        for(let j=0;j<2;j++)for(let i=0;i<2;i++){
            if(ix+i<0||ix+i>=w||iy+j<0||iy+j>=h)continue;
            const src=4*((iy+j)*w+ix+i);
            const a=pixels[src+3]/255*(1-Math.abs(u-ix-i))*(1-Math.abs(v-iy-j));
            for(let c=0;c<3;c++)out[c*512*512+y*512+x]+=(pixels[src+c]/255-.5)*a;
        }
    }
    return out;
}


async function build({pixels,width,height,file,layers,weights,fast,compact}){
    const image=prepare(pixels,width,height);
    let triplanes;
    if(compact){
        stage('Fast · Estimating 3D shape…');
        const bytes=await verified(compact,'7c0b92f5c32cb88db488756e008cd91d23965f60460ccd03a5d268c421255c83');
        const encoder=await ort.InferenceSession.create(bytes,{...options,graphOptimizationLevel:'all'});
        try{({triplanes}=await encoder.run({image:tensor(image,[1,3,512,512])}))}
        finally{await encoder.release()}
    }else triplanes=await encode(image,file,layers);
    stage('Preparing mesh decoder…');
    const decoder=await ort.InferenceSession.create(weights,options);
    const [batch,np,channels,H,W]=triplanes.dims;
    if(batch!==1||np!==3||channels!==40||H!==W) throw Error('Unexpected triplane shape '+triplanes.dims);
    const planes=triplanes.data;

    const N=fast?112:178, grid=new Float32Array(N*N*N);
    const chunk=8192, features=new Float32Array(chunk*120);
    // Bilinear grid_sample with align_corners=false, in XY, XZ, YZ order.
    function sample(u,v,p,index) {
        const x=Math.floor(u),y=Math.floor(v),a=u-x,b=v-y;
        const k=x+y*W;
        for(let c=0;c<40;c++){
            const t=k+(p*40+c)*W*H;
            features[index++]=(planes[t]*(1-a)+planes[t+1]*a)*(1-b)
                +(planes[t+W]*(1-a)+planes[t+W+1]*a)*b;
        }
    }
    const map=x=>Math.max(0,Math.min(W-1.001,x*W/(N-1)-0.5));
    async function decode(points,colors,subset) {
        const count=points?points.length:subset?subset.length:grid.length;
        for(let base=0;base<count;base+=chunk){
            const size=Math.min(count-base,chunk);
            for(let j=0;j<size;j++){
                const i=subset?subset[base+j]:base+j;
                const x=map(points?points[i][0]:i%N);
                const y=map(points?points[i][1]:Math.floor(i/N)%N);
                const z=map(points?points[i][2]:Math.floor(i/(N*N)));
                sample(x,y,0,120*j); sample(x,z,1,120*j+40); sample(y,z,2,120*j+80);
            }
            const output=await decoder.run({features:tensor(features.subarray(0,size*120),[size,120])});
            if(points){
                const rgb=output.colors.data;
                for(let j=0;j<rgb.length;j++) colors[base*3+j]=Math.round(255/(1+Math.exp(-rgb[j])));
            }else{
                const density=output.density.data;
                for(let j=0;j<size;j++) grid[subset?subset[base+j]:base+j]=1+Math.log(25)-density[j];
            }
        }
    }
    stage('Building mesh');
    {
        // Probe every third grid point. Evaluate all samples near the surface
        // at the original spacing, including a margin for thin parts.
        const at=(x,y,z)=>x+N*(y+N*z);
        const coarse=[];
        for(let z=0;z<N;z+=3) for(let y=0;y<N;y+=3) for(let x=0;x<N;x+=3)
            coarse.push(at(x,y,z));
        await decode(null,null,coarse);
        const fine=[];
        const marked=new Uint8Array(grid.length);
        for(const i of coarse) marked[i]=1;
        const offsets=[0,3,3*N,3*N+3,3*N*N,3*N*N+3,3*N*N+3*N,3*N*N+3*N+3];
        for(let z=0;z<N-1;z+=3) for(let y=0;y<N-1;y+=3) for(let x=0;x<N-1;x+=3){
            const start=at(x,y,z);
            let min=Infinity,max=-Infinity;
            for(const d of offsets){
                min=Math.min(min,grid[start+d]);
                max=Math.max(max,grid[start+d]);
            }
            const near=min<2 && max>-2;
            for(let dz=0;dz<=3;dz++) for(let dy=0;dy<=3;dy++) for(let dx=0;dx<=3;dx++){
                const k=start+at(dx,dy,dz);
                if(marked[k])continue;
                if(near){marked[k]=1;fine.push(k);}
                else grid[k]=min;
            }
        }
        if(fine.length) await decode(null,null,fine);
    }
    const {positions,cells}=surfaceNets([N,N,N],(x,y,z)=>grid[x+N*(y+N*z)]);
    if(!cells.length || positions.length>300000) throw Error('Try a clearer photo of one object.');
    stage('Colouring mesh');
    const colors=new Uint8Array(positions.length*3);
    await decode(positions,colors);
    await decoder.release();
    const vertices=new Float32Array(positions.length*3);
    positions.forEach((p,i)=>p.forEach((v,c)=>vertices[3*i+c]=(v/(N-1)-0.5)*1.74));
    const indices=new Uint32Array(cells.length*3);
    cells.forEach((face,i)=>indices.set(face,3*i));

    const bytes=new Uint8Array(8+vertices.byteLength+indices.byteLength+colors.length);
    new Uint32Array(bytes.buffer,0,2).set([positions.length,indices.length]);
    bytes.set(new Uint8Array(vertices.buffer),8);
    bytes.set(new Uint8Array(indices.buffer),8+vertices.byteLength);
    bytes.set(colors,8+vertices.byteLength+indices.byteLength);
    return bytes;
}
