// Only issue a short-lived, image-bound capability. No photo or model crosses Vercel.
const {createPrivateKey,sign,randomUUID}=require('node:crypto');
const workflow='https://api.github.com/repos/70174636/FORMA/actions/workflows/gpu.yml';
let dispatch;
async function wake(token){
    const headers={Authorization:'Bearer '+token,'Content-Type':'application/json','User-Agent':'FORMA'};
    const call=(path,options={})=>fetch(workflow+path,{...options,headers,redirect:'error',signal:AbortSignal.timeout(3500)});
    const history=await call('/runs?branch=main&event=workflow_dispatch&per_page=10');
    if(!history.ok)return false;
    const {workflow_runs:runs}=await history.json();
    const recent=runs.filter(r=>r.display_title==='FORMA GPU start'&&Date.now()-Date.parse(r.created_at)<86400000);
    if(recent.length&&Date.now()-Date.parse(recent[0].created_at)<1800000)
        return recent[0].conclusion==='success'||recent[0].conclusion===null;
    if(recent.length>=4)return false;
    const r=await call('/dispatches',{method:'POST',body:JSON.stringify({ref:'main',inputs:{mode:'start'}})});
    return r.ok;
}
module.exports=async function compute(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const {FORMA_GPU_URL:url,FORMA_JOB_PRIVATE_KEY:key}=process.env;
    const origin='https://forma-studio-3d.vercel.app';
    const offline=async()=>{
        const token=process.env.FORMA_WORKFLOW_TOKEN;
        if(token&&req.body?.wake===true){
            dispatch??=wake(token).catch(()=>false).finally(()=>{dispatch=null});
            if(await dispatch)return res.status(202).json({state:'requested'});
        }
        return res.status(503).json({error:'GPU backend offline. Use Windows or browser processing.'});
    };
    if(req.method!=='POST')return res.status(405).end();
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return res.status(403).end();
    if(!key||key.length<32||!url||!/^https:\/\/[a-z0-9-]+\.ngrok-free\.(dev|app)$/.test(url))return res.status(503).end();
    const hash=req.body?.sha256;
    if(!/^[a-f0-9]{64}$/.test(hash)||typeof hash!=='string')return res.status(400).end();
    try{
        const r=await fetch(url+'/ready',{headers:{'ngrok-skip-browser-warning':'1'},redirect:'error',signal:AbortSignal.timeout(6000)});
        if(!r.ok||(await r.json()).protocol!=='forma-jobs-1')return offline();
    }catch{return offline()}
    const id=randomUUID(),expires=Math.floor(Date.now()/1000)+600;
    const payload=[id,expires,hash].join('.');
    const privateKey=createPrivateKey({key:Buffer.from(key,'base64'),type:'pkcs8',format:'der'});
    const ticket=payload+'.'+sign(null,Buffer.from(payload),privateKey).toString('hex');
    return res.status(200).json({id,url,ticket});
};
