const { contextBridge, ipcRenderer } = require('electron');

const state = ipcRenderer.sendSync('engine-state');
contextBridge.exposeInMainWorld('electronAPI', {
    isElectron: true,
    integratedTitleBar: process.argv.includes('--integrated-title-bar'),
    setWindowTheme: (dark) => ipcRenderer.send('set-window-theme', dark),
    platform: process.platform,
    backendUrl: state.address,
    isSetupRequired: state.required,
    getSetupPlan: () => ipcRenderer.invoke('setup-plan'),
    startGpuSetup: device => ipcRenderer.invoke('start-gpu-setup', device),
    cancelSetup: () => ipcRenderer.send('cancel-setup'),
    onGpuSetupProgress: callback => {
        const listener = (_event, update) => callback(update);
        ipcRenderer.on('gpu-setup-progress', listener);
        return () => ipcRenderer.removeListener('gpu-setup-progress', listener);
    },
    getAppVersion: () => ipcRenderer.invoke('get-app-version'),
    getAppPath: () => ipcRenderer.invoke('get-app-path'),
});
