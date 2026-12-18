const clamp=(x,lo,hi)=>Math.min(hi,Math.max(x,lo));
export async function segment({pixels,width:w,height:h,ort,weights,high=false}){
    const bytes=new Uint8Array(w*h);
    let clear=0;
    for(let i=0;i<bytes.length;i++){
        bytes[i]=pixels[i*4+3];
        if(bytes[i]<32)clear++;
    }
    if(clear>.03*w*h)return {bytes};
    const size=high?1024:320,n=size*size;
    const input=new Float32Array(3*n);
    const mean=high?[.5,.5,.5]:[.485,.456,.406],std=high?[1,1,1]:[.229,.224,.225];
    let peak=1;
    for(let i=0;i<pixels.length;i+=4)peak=Math.max(peak,pixels[i],pixels[i+1],pixels[i+2]);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const i=4*(Math.floor((y+.5)*h/size)*w+Math.floor((x+.5)*w/size));
        for(let c=0;c<3;c++)input[c*n+y*size+x]=(pixels[i+c]/peak-mean[c])/std[c];
    }
    try{
        if(!weights)throw Error('Using basic selection');
        const session=await ort.InferenceSession.create(weights,{executionProviders:['wasm'],enableMemPattern:false,enableCpuMemArena:false,graphOptimizationLevel:'basic'});
        const tensor=new ort.Tensor('float32',input,[1,3,size,size]);
        const out=session.outputNames[0];
        const result=await session.run({[session.inputNames[0]]:tensor},[out]);
        const mask=result[out].data;
        let min=Infinity,max=-Infinity;
        for(const v of mask){min=Math.min(min,v);max=Math.max(max,v)}
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const u=clamp((x+.5)*size/w-.5,0,size-1.001),v=clamp((y+.5)*size/h-.5,0,size-1.001);
            const k=Math.floor(v)*size+Math.floor(u),a=u%1,b=v%1;
            const value=(1-b)*((1-a)*mask[k]+a*mask[k+1])+b*((1-a)*mask[k+size]+a*mask[k+size+1]);
            bytes[x+y*w]=Math.round(255*clamp(((value-min)/(max-min||1)-.18)/.64,0,1));
        }
        tensor.dispose();result[out].dispose();
    }catch(error){
        if(high)throw error;
        console.warn('AI unavailable, using border colors',error);
        // Color-distance fallback for photos taken against a uniform backdrop.
        const colors=[];
        for(let k=0;k<32;k++){
            const x=Math.floor(w*(.05+.9*(k+.5)/32)),y=Math.floor(h*(.05+.9*(k+.5)/32));
            // Sample inside screenshot frames so dark borders don't erase dark details.
            for(const inset of [.045,.075]){
                const a=Math.floor(w*inset),b=Math.floor(h*inset);
                for(const j of [x+w*b,x+w*(h-1-b),y*w+a,y*w+w-1-a])colors.push(j*4);
            }
        }
        for(let i=0;i<w*h;i++){
            let count=0;
            for(const j of colors){
                const diff=Math.abs(pixels[4*i]-pixels[j])+Math.abs(pixels[4*i+1]-pixels[j+1])+Math.abs(pixels[4*i+2]-pixels[j+2]);
                const chroma=Math.abs((pixels[4*i]-pixels[4*i+2])-(pixels[j]-pixels[j+2]));
                if(diff<88&&chroma<32&&++count===4)break;
            }
            bytes[i]=count>=4?0:255;
        }
        return {bytes,fallback:true};
    }
    return {bytes};
}
