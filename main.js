
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs/promises');

function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1000,
        autoHideMenuBar: true,
        minHeight: 700,
        title: 'FORMA - AI Image to 3D',
        backgroundColor: '#101014',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    mainWindow.loadFile('index.html');
}

// IMAGE SELECTION HANDLER
ipcMain.handle('forma:select-image', async () => {
    const result = await dialog.showOpenDialog({
        title: 'Select an Image for FORMA',
        properties: ['openFile'],
        filters: [
            {
                name: 'Image Files',
                extensions: ['jpg', 'jpeg', 'png', 'webp']
            }
        ]
    });

    if (result.canceled || result.filePaths.length === 0) {
        return null;
    }

    return result.filePaths[0];
});

// SECURE IMAGE READING HANDLER
ipcMain.handle('forma:get-image-data', async (event, imagePath) => {
    try {
        if (typeof imagePath !== 'string' || !path.isAbsolute(imagePath)) {
            throw new Error('Invalid image path.');
        }

        const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
        const extension = path.extname(imagePath).toLowerCase();

        if (!allowedExtensions.includes(extension)) {
            throw new Error('Unsupported image format.');
        }

        const imageBuffer = await fs.readFile(imagePath);

        const mimeTypes = {
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.webp': 'image/webp'
        };

        return `data:${mimeTypes[extension]};base64,${imageBuffer.toString('base64')}`;

    } catch (error) {
        console.error('Image reading failed:', error);
        throw error;
    }
});


let sessionSettings;
function settings(candidate) {
    if (!candidate && sessionSettings) return sessionSettings;
    const base = (candidate ? candidate.url : process.env.FORMA_API_URL)?.trim();
    const key = (candidate ? candidate.key : process.env.FORMA_API_KEY)?.trim();
    if (!base || !key) throw new Error('Open Connect Kaggle and enter the tunnel URL and FORMA key.');
    let url;
    try { url = new URL(base); } catch { throw new Error('Enter the full HTTPS tunnel URL.'); }
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
        throw new Error('Enter only the tunnel origin, without /health or /generate.');
    }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) {
        throw new Error('Use the HTTPS tunnel URL.');
    }
    return { backendUrl: url.origin, apiKey: key };
}

ipcMain.handle('forma:health', async (_, candidate) => {
    try {
        const config = settings(candidate);
        const {backendUrl, apiKey} = config;
        const response = await fetch(backendUrl + '/health', {
            headers: {'X-FORMA-KEY': apiKey, 'ngrok-skip-browser-warning': 'true'},
            redirect: 'error', signal: AbortSignal.timeout(10000)
        });
        if (response.status === 401) return 'Check API key';
        if (!response.ok) return 'Unavailable (HTTP ' + response.status + ')';
        if ((await response.json()).status !== 'ready') return 'Engine unavailable';
        if (candidate) sessionSettings = config;
        return 'Connected';
    } catch (error) {
        return error.name === 'Error' ? error.message : 'Check Kaggle server and tunnel URL';
    }
});

// AI IMAGE-TO-3D GENERATION HANDLER
ipcMain.handle('forma:generate-3d', async (event, imagePath) => {
    try {
        if (typeof imagePath !== 'string' || !path.isAbsolute(imagePath)) {
            throw new Error('Invalid image path.');
        }

        const allowedExtensions = ['.jpg', '.jpeg', '.png', '.webp'];
        const extension = path.extname(imagePath).toLowerCase();

        if (!allowedExtensions.includes(extension)) {
            throw new Error('Unsupported image format.');
        }

        // Read private backend settings from environment variables.
        const {backendUrl, apiKey} = settings();
        const imageBuffer = await fs.readFile(imagePath);

        const mimeTypes = {
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.png': 'image/png',
            '.webp': 'image/webp'
        };

        if (imageBuffer.length > 20 * 1024 * 1024 - 4096) throw new Error('Choose an image under 20 MB.');
        const formData = new FormData();

        formData.append(
            'image',
            new Blob([imageBuffer], { type: mimeTypes[extension] }),
            path.basename(imagePath)
        );

        const response = await fetch(
            `${backendUrl.replace(/\/$/, '')}/generate`,
            {
                method: 'POST', redirect: 'error',
                headers: {
                    'X-FORMA-KEY': apiKey,
                    'ngrok-skip-browser-warning': 'true'
                },
                body: formData,
                signal: AbortSignal.timeout(630000)
            }
        );

        if (!response.ok) {
            let errorMessage = `AI generation failed (${response.status}).`;

            try {
                const errorData = await response.json();
                if (errorData.error) {
                    errorMessage = errorData.error;
                }
            } catch (_) {}

            throw new Error(errorMessage);
        }

        const contentType = response.headers.get('content-type') || '';

        if (!contentType.includes('model/gltf-binary') &&
            !contentType.includes('application/octet-stream')) {
            throw new Error('Backend did not return a valid GLB model.');
        }

        const modelBuffer = Buffer.from(await response.arrayBuffer());

        if (modelBuffer.length < 20 || modelBuffer.toString('ascii',0,4) !== 'glTF' ||
            modelBuffer.readUInt32LE(4) !== 2 || modelBuffer.readUInt32LE(8) !== modelBuffer.length) {
            throw new Error('Invalid or incomplete GLB file.');
        }

        return {
            success: true,
            modelBase64: modelBuffer.toString('base64')
        };

    } catch (error) {
        console.error('AI 3D generation failed:', error);
        console.error('ERROR NAME:', error.name);
console.error('ERROR MESSAGE:', error.message);
console.error('ERROR CAUSE:', error.cause);

        return {
            success: false,
            error: error.message
        };
    }
});



// SAVE PROJECT HANDLER
ipcMain.handle('forma:save-project', async (event, projectData) => {
    try {
        if (
            !projectData ||
            typeof projectData !== 'object' ||
            Array.isArray(projectData)
        ) {
            throw new Error('Invalid project data.');
        }

        const result = await dialog.showSaveDialog({
            title: 'Save FORMA Project',
            defaultPath: 'MyProject.forma',
            filters: [
                {
                    name: 'FORMA Project',
                    extensions: ['forma']
                }
            ]
        });

        if (result.canceled || !result.filePath) {
            return { success: false, canceled: true };
        }

        await fs.writeFile(
            result.filePath,
            JSON.stringify(projectData, null, 2),
            'utf8'
        );

        return { success: true, filePath: result.filePath };

    } catch (error) {
        console.error('Project saving failed:', error);
        return { success: false, error: error.message };
    }
});


// LOAD PROJECT HANDLER
ipcMain.handle('forma:load-project', async () => {
    try {
        const result = await dialog.showOpenDialog({
            title: 'Open FORMA Project',
            properties: ['openFile'],
            filters: [
                {
                    name: 'FORMA Project',
                    extensions: ['forma']
                }
            ]
        });

        if (result.canceled || result.filePaths.length === 0) {
            return {
                success: false,
                canceled: true
            };
        }

        const projectContent = await fs.readFile(
            result.filePaths[0],
            'utf8'
        );

        const projectData = JSON.parse(projectContent);

        if (
            !projectData ||
            typeof projectData !== 'object' ||
            Array.isArray(projectData) ||
            !Array.isArray(projectData.objects)
        ) {
            throw new Error('Invalid FORMA project file.');
        }

        return {
            success: true,
            projectData: projectData
        };

    } catch (error) {
        console.error('Project loading failed:', error);

        return {
            success: false,
            error: error.message
        };
    }
});


// APPLICATION START
app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// Offline TripoSR runs in a disposable Node process, with no HTTP listener.
const {spawn} = require('child_process');
let localJob;
// Session-only cache, keyed by decoded pixels, dimensions and engine.
const recentMeshes = new Map();
const {createHash} = require('crypto');
ipcMain.handle('forma:local', async (event, {pixels,width,height,fast=false,maskOnly=false}) => {
    if (localJob) throw Error('A local generation is already running.');
    if (!(pixels instanceof Uint8Array) || ![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=1024)
        || pixels.length!==width*height*4) throw Error('Invalid photo dimensions.');
    const dir = path.join(process.env.LOCALAPPDATA,'FORMA-Models');
    const bundled = path.join(__dirname,'engine');
    const accelerated = fast && (await fs.stat(path.join(dir,'tripo-int8.onnx')).catch(()=>null))?.size===436997182;
    const engine = maskOnly ? (fast?'mask':'maskHQ') : accelerated ? 'fast' : 'original';
    const id = createHash('sha256').update(engine+':'+width+'x'+height+':').update(pixels).digest('hex');
    if(recentMeshes.has(id)) return {bytes:recentMeshes.get(id),cached:true,engine};
    const model = accelerated ? {'tripo-int8.onnx':436997182} : {'image_to_triplanes.onnx':1678054860};
    for(const [file,bytes] of Object.entries({...model,'mlp.onnx':173545,'u2netp.onnx':4574861})){
        const info = await fs.stat(path.join(dir,file)).catch(()=>null);
        if(info?.size!==bytes && (await fs.stat(path.join(bundled,file)).catch(()=>null))?.size!==bytes)
            throw Error('Offline model missing: '+file+'. Install the full Windows release or restore the FORMA-Models folder.');
    }
    if (localJob) throw Error('A local generation is already running.');
    return new Promise((resolve,reject)=>{
        const child=localJob=spawn(process.execPath,[path.join(__dirname,'local-engine.cjs'),String(width),String(height),engine],{
            windowsHide:true,env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}
        });
        const timer=setTimeout(()=>child.kill(),600000);
        const parts=[];
        let detail='';
        child.stdout.on('data',chunk=>parts.push(chunk));
        child.stderr.on('data',chunk=>{
            const label=chunk.toString().trim();
            if(['Preparing image','Isolating object','Estimating 3D shape','Building mesh','Colouring mesh'].includes(label)){
                if(!event.sender.isDestroyed()) event.sender.send('forma:stage',label);
            }else detail=(detail+label).slice(-500);
        });
        child.on('error',reject);
        child.stdin.on('error',()=>{});
        child.on('close',code=>{
            clearTimeout(timer);
            localJob=null;
            if(code || code===null || !parts.length) reject(Error(detail || 'Local engine stopped. Close other apps to free memory and retry.'));
            else {
                const bytes=Buffer.concat(parts);
                if((maskOnly && bytes.length===width*height) || bytes.length>=8 && bytes.length===8+bytes.readUInt32LE(0)*15+bytes.readUInt32LE(4)*4){
                    if(recentMeshes.size>=5) recentMeshes.delete(recentMeshes.keys().next().value);
                    recentMeshes.set(id,bytes);
                }
                resolve({bytes,cached:false,engine});
            }
        });
        child.stdin.end(pixels);
    });
});
app.on('before-quit',()=>localJob?.kill());
