// Run with Electron from the repository root. No network or AI weights required.
const {app,dialog}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'forma-check-')),'check.forma');
dialog.showSaveDialog=async()=>({filePath:file});
dialog.showOpenDialog=async()=>({filePaths:[file]});
require('./main.js');
const timeout=setTimeout(()=>{console.error('Verification timed out');app.exit(1)},60000);
app.once('browser-window-created',(_,win)=>{
    const wc=win.webContents;
    const js=s=>wc.executeJavaScript(s);
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    async function until(test){
        for(let i=0;i<100;i++){if(await test())return;await wait(100)}
        throw Error('Expected state not reached');
    }
    wc.once('did-finish-load',async()=>{
        try{
            await js(`window.id=x=>document.getElementById(x);window.alert=console.log;window.confirm=()=>true;
                document.querySelector('[data-start="Box"]').click()`);
            await until(()=>js("id('objectList').childElementCount===1"));
            await js(`id('addMesh').value='Sphere';id('addMesh').onchange()`);
            await js(`id('baseColor').value='#3366cc';id('baseColor').oninput();
                const y=document.querySelectorAll('#vectors input')[1];y.value=2;y.onchange();
                id('saveProjectBtn').click()`);
            await until(()=>fs.existsSync(file)&&fs.statSync(file).size>0);
            await js("id('addMesh').value='Cone';id('addMesh').onchange()");
            assert.equal(await js("id('objectList').childElementCount"),3);
            await js("id('loadProjectBtn').click()");
            await until(()=>js("id('objectList').childElementCount===2"));
            await js("document.querySelectorAll('.object-list-item')[1].click()");
            assert.equal(await js("id('baseColor').value"),'#3366cc');
            assert.equal(await js("document.querySelectorAll('#vectors input')[1].valueAsNumber"),2);
            console.log('PASS: create, edit, save and restore two objects');
            const video=await js(`new Promise((resolve,reject)=>{
                const v=document.createElement('video');
                v.onloadeddata=()=>resolve([v.videoWidth,v.videoHeight]);
                v.onerror=()=>reject(Error('Video failed to load'));v.src='FORMA-demo.webm';
            })`);
            assert.deepEqual(video,[1280,864]);
            console.log('PASS: demo video decodes');
            clearTimeout(timeout);app.quit();
        }catch(e){console.error(e);app.exit(1)}
    });
});
