// Create a single local file that the online Studio can read via the file picker.
const fs=require('node:fs');
const path=require('node:path');
const {pipeline}=require('node:stream/promises');
const {execFileSync}=require('node:child_process');
async function main(){
    const encoder=process.argv[2]||path.join(process.env.LOCALAPPDATA||'.','FORMA-Models','image_to_triplanes.onnx');
    const destination=path.resolve(process.argv[3]||'FORMA-AI.forma-ai');
    execFileSync(process.execPath,[path.join(__dirname,'check-tripo.cjs'),encoder],{stdio:'inherit'});
    const engine=path.join(__dirname,'../engine');
    const desktop=process.argv.includes('--desktop');
    async function* files(){
        for(const name of ['ort-wasm-simd-threaded.wasm','u2netp.onnx','mlp.onnx']){
            yield* fs.createReadStream(path.join(engine,name));
        }
        yield* fs.createReadStream(encoder);
        if(desktop){
            for(const name of ['isnet-general-use.onnx','tripo-int8.onnx']){
                yield* fs.createReadStream(path.join(path.dirname(encoder),name));
            }
        }
    }
    await pipeline(files(),fs.createWriteStream(destination,{flags:'wx'}));
    console.log(destination,fs.statSync(destination).size);
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
