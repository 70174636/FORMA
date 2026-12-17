
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('formaAPI', {
    appName: 'FORMA',
    appVersion: '1.0.0',

    connect: (url, key) => ipcRenderer.invoke('forma:health', {url, key}),
    local: image => ipcRenderer.invoke('forma:local',image),
    onStage: callback => ipcRenderer.on('forma:stage',(_,label)=>callback(label)),
    health: () => ipcRenderer.invoke('forma:health'),

    // IMAGE METHODS
    selectImage: () => ipcRenderer.invoke('forma:select-image'),
    droppedPath: file => webUtils.getPathForFile(file),

    getImageData: (imagePath) =>
        ipcRenderer.invoke('forma:get-image-data', imagePath),

    // AI GENERATION METHOD
    generate3D: (imagePath) =>
        ipcRenderer.invoke('forma:generate-3d', imagePath),

    // PROJECT METHODS
    saveProject: (projectData) =>
        ipcRenderer.invoke('forma:save-project', projectData),

    loadProject: () =>
        ipcRenderer.invoke('forma:load-project')
});
