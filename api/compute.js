// Only issue a short-lived, image-bound capability. No photo or model crosses Vercel.
const {createPrivateKey,sign,randomUUID}=require('node:crypto');
module.exports=async function compute(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const {FORMA_GPU_URL:url,FORMA_JOB_PRIVATE_KEY:key}=process.env;
    const origin='https://forma-studio-3d.vercel.app';
    const offline=()=>res.status(503).json({error:'GPU backend offline. Use Windows or browser processing.'});
    if(req.method!=='POST')return res.status(405).end();
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return res.status(403).end();
    if(!key||key.length<32||!url||!/^https:\/\/[a-z0-9-]+\.(ngrok-free\.(dev|app)|trycloudflare\.com)$/.test(url))return offline();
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
