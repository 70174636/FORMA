// Only accept explicit requests from FORMA Studio on this computer.
const http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process');
const host='127.0.0.1:41738', local='http://'+host;
const studio='https://forma-studio-3d.vercel.app';
const web=process.argv.includes('--web');

const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.png':'image/png','.glb':'model/gltf-binary','.webm':'video/webm','.forma':'application/json'};
let busy=false;
const crypto=require('node:crypto');
const recent=new Map();
http.createServer(async(req,res)=>{
    const end=(status,data='')=>{res.statusCode=status;res.end(data)};
    if(req.headers.host!==host)return end(403);
    res.setHeader('Cache-Control','no-store');
    if(req.method==='GET'){
        const file=req.url.split('?')[0].replace(/^\/$/,'/index.html');
        if(!/^\/(?:[\w.-]+|vendor\/[\w./-]+|engine\/(?:assets|subject|desktop)\.mjs)$/.test(file)||file.includes('..'))return end(404);
        const type=mime[path.extname(file)];
        if(!type||!fs.existsSync(path.join(__dirname,file)))return end(404);
        res.setHeader('Content-Type',type);
        res.setHeader('X-Frame-Options','DENY');
        return fs.createReadStream(path.join(__dirname,file)).on('error',()=>res.destroy()).pipe(res);
    }
    if(web && req.headers.origin===studio && req.url.startsWith('/ai/')){
        res.setHeader('Access-Control-Allow-Origin',studio);
        res.setHeader('Access-Control-Allow-Methods','POST');
        res.setHeader('Access-Control-Allow-Headers','Content-Type');
        res.setHeader('Access-Control-Allow-Private-Network','true');
        res.setHeader('Access-Control-Expose-Headers','X-Forma-Cache');
        if(req.method==='OPTIONS')return end(204);
    }else if(req.headers.origin!==local)return end(403);
    const match=/^\/ai\/(maskHQ|mask|original|balanced|fast)\/(\d{1,4})\/(\d{1,4})$/.exec(req.url);
    if(req.method!=='POST'||!match||req.headers['content-type']!=='application/octet-stream')return end(400);
    const [,mode,w,h]=match;
    if(!+w||!+h||w>1024||h>1024||Number(req.headers['content-length'])!==4*w*h)return end(400);
    if(busy)return end(409,'Generation already in progress');
    busy=true;
    try{
        const chunks=[];
        for await(const data of req)chunks.push(data);
        const input=Buffer.concat(chunks);
        const kind=mode.startsWith('mask')?'mask':'mesh';
        const key=crypto.createHash('sha256').update(req.url).update(input).digest('hex');
        const cached=recent.get(kind);
        if(cached?.key===key&&Date.now()-cached.time<180000){
            res.setHeader('X-Forma-Cache','hit');
            return end(200,cached.data);
        }
        const start=Date.now();
        const child=spawn(process.execPath,[path.join(__dirname,'local-engine.cjs'),w,h,mode],{windowsHide:true,timeout:480000});
        const output=[];
        child.stdout.on('data',b=>output.push(b));
        child.stderr.pipe(process.stderr,{end:false});
        child.stdin.on('error',()=>{});
        res.on('close',()=>{if(!res.writableEnded)child.kill()});
        const done=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)});
        child.stdin.end(input);
        if(await done!==0)return end(500,'AI generation failed. Check the engine window.');
        const data=Buffer.concat(output);
        if(!data.length)return end(500,'Empty model');
        const entry={key,data,time:Date.now()};
        recent.set(kind,entry);
        setTimeout(()=>{if(recent.get(kind)===entry)recent.delete(kind)},180000).unref();
        console.log('FORMA',mode,Date.now()-start,'ms',data.length,'bytes');
        end(200,data);
    }catch{end(500,'Could not run FORMA AI')}finally{busy=false}
}).listen(41738,'127.0.0.1',()=>{
    console.log('FORMA AI ready at '+local+' — keep this window open.');
    if(process.argv.includes('--open')&&process.platform==='win32'){
        spawn('explorer.exe',[web?studio+'/studio/#desktop':local+'/'],{stdio:'ignore',windowsHide:true});
    }
});
