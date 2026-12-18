// Run with Electron. Local files only. Check exported geometry and decoded textures.
const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
app.setPath('userData',fs.mkdtempSync(path.join(require('node:os').tmpdir(),'forma-glb-')));
app.whenReady().then(async()=>{
    const w=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});
    try{
        await w.loadFile(path.join(__dirname,'..','index.html'));
        for(const arg of process.argv.slice(2)){
            const b=fs.readFileSync(path.resolve(arg));
            const start=Date.now();
            const info=await w.webContents.executeJavaScript(`(async()=>{
                const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
                const raw=Uint8Array.from(atob('${b.toString('base64')}'),c=>c.charCodeAt(0));
                const g=await new GLTFLoader().parseAsync(raw.buffer,'');
                let triangles=0,textures=0;
                g.scene.traverse(o=>{if(o.isMesh){
                    const geo=o.geometry;geo.computeBoundingSphere();
                    if(!Number.isFinite(geo.boundingSphere.radius)||geo.boundingSphere.radius<=0)throw Error('Invalid radius');
                    triangles+=(geo.index?.count||geo.attributes.position.count)/3;
                    if(o.material.map?.image?.width)textures++;
                }});
                return {triangles,textures}
            })()`);
            if(!info.triangles)throw Error('No geometry');
            console.log(path.basename(arg),info,Date.now()-start+'ms including test transport');
        }
    }catch(e){console.error(e.message.slice(0,150));process.exitCode=1}
    finally{w.destroy();app.quit()}
});
