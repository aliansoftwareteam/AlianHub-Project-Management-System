const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('steps', {
    onStep: (fn) => ipcRenderer.on('step', (e, step) => fn(step)),
    painted: (row) => ipcRenderer.send('painted', row),
});
