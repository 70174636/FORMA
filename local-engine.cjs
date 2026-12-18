// Separate process so the encoder's native allocations are returned to Windows after each job.
const ort = require('onnxruntime-node');
const { surfaceNets } = require('isosurface');
const path = require('path');
const dir = path.join(process.env.LOCALAPPDATA, 'FORMA-Models');
const tensor = (data, dims) => new ort.Tensor('float32', data, dims);
const sizes={'image_to_triplanes':1678054860,mlp:173545,u2netp:4574861};
function modelPath(name){
    const external=path.join(dir,name+'.onnx');
    if(!sizes[name]||fs.statSync(external,{throwIfNoEntry:false})?.size===sizes[name])return external;
    return path.join(__dirname,'engine',name+'.onnx');
}
const session = name => ort.InferenceSession.create(modelPath(name), {
    intraOpNumThreads: 4, interOpNumThreads: 1, executionMode: 'sequential',
    enableCpuMemArena: false, enableMemPattern: false, graphOptimizationLevel: name==='tripo-int8'?'all':'basic',
    extra: {session: {disable_prepacking: '1'}}
});
const stage = label => process.stderr.write(label + ' @'+Math.round(process.uptime()*1000)+'ms\n');

// Produces an editable alpha channel before reconstruction.
const fs=require('fs');
async function segment(pixels,w,h,quality){
    let transparent=0;
    for(let i=3;i<pixels.length;i+=4) if(pixels[i]<32) transparent++;
    const result=Buffer.alloc(w*h);
    if(transparent>w*h*0.03){
        for(let i=0;i<result.length;i++) result[i]=pixels[4*i+3];
        return result;
    }
    const high=quality && fs.existsSync(path.join(dir,'isnet-general-use.onnx'));
    const size=high?1024:320,area=size*size;
    const input=new Float32Array(area*3);
    const mean=high?[.5,.5,.5]:[.485,.456,.406],std=high?[1,1,1]:[.229,.224,.225];
    let peak=1;
    for(let i=0;i<pixels.length;i+=4)peak=Math.max(peak,pixels[i],pixels[i+1],pixels[i+2]);
    for(let y=0;y<size;y++) for(let x=0;x<size;x++){
        const src=4*(Math.floor((y+.5)*h/size)*w+Math.floor((x+.5)*w/size));
        for(let c=0;c<3;c++)input[c*area+y*size+x]=(pixels[src+c]/peak-mean[c])/std[c];
    }
    const cut=await session(high?'isnet-general-use':'u2netp');
    const out=cut.outputNames[0];
    const outputs=await cut.run({[cut.inputNames[0]]:tensor(input,[1,3,size,size])},[out]);
    const mask=outputs[out].data;
    await cut.release();
    let min=Infinity,max=-Infinity;
    for(const v of mask){min=Math.min(min,v);max=Math.max(max,v)}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const u=Math.min(size-1.001,Math.max(0,(x+.5)*size/w-.5));
        const v=Math.min(size-1.001,Math.max(0,(y+.5)*size/h-.5));
        const k=Math.floor(u)+size*Math.floor(v),a=u%1,b=v%1;
        const value=(1-b)*((1-a)*mask[k]+a*mask[k+1])+b*((1-a)*mask[k+size]+a*mask[k+size+1]);
        result[y*w+x]=Math.round(255*Math.min(1,Math.max(0,((value-min)/(max-min||1)-.18)/.64)));
    }
    return result;
}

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

async function build(pixels,w,h) {
    stage('Preparing image');
    const image=await prepare(pixels,w,h);
    stage('Estimating 3D shape');
    const fast=process.argv[4]!=='original';
    const encoder=await session(fast?'tripo-int8':'image_to_triplanes');
    stage('Encoder ready');
    const {triplanes}=await encoder.run({image:tensor(image,[1,3,512,512])});
    stage('Inference finished');
    await encoder.release();
    const [batch,np,channels,H,W]=triplanes.dims;
    if(batch!==1||np!==3||channels!==40||H!==W) throw Error('Unexpected triplane shape '+triplanes.dims);
    const planes=triplanes.data;
    const decoder=await session('mlp');
    const N=process.argv[4]==='fast'?112:178, grid=new Float32Array(N*N*N);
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
    const header=Buffer.alloc(8);
    header.writeUInt32LE(positions.length); header.writeUInt32LE(indices.length,4);
    return Buffer.concat([header,Buffer.from(vertices.buffer),Buffer.from(indices.buffer),Buffer.from(colors)]);
}
(async()=>{
    const chunks=[];
    for await(const part of process.stdin) chunks.push(part);
    const w=Number(process.argv[2]),h=Number(process.argv[3]);
    const pixels=Buffer.concat(chunks);
    if(w*h*4!==pixels.length) throw Error('Invalid image dimensions');
    const mode=process.argv[4];
    const result=mode.startsWith('mask') ? await segment(pixels,w,h,mode==='maskHQ') : await build(pixels,w,h);
    process.stdout.write(result);
})().catch(error=>{console.error(error.message);process.exitCode=1});
