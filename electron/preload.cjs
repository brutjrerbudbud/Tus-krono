const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tusDesktop', {
  isDesktop: true,
  startSyncServer: (pin) => ipcRenderer.invoke('sync:start', pin),
  stopSyncServer: () => ipcRenderer.invoke('sync:stop'),
  getSyncStatus: () => ipcRenderer.invoke('sync:status'),
  pushState: (state) => ipcRenderer.send('sync:pushState', state),
  onRemoteMergedState: (cb) => {
    const handler = (_event, merged) => cb(merged);
    ipcRenderer.on('sync:remoteMerged', handler);
    return () => ipcRenderer.removeListener('sync:remoteMerged', handler);
  },
  setKeepAwake: (enable) => ipcRenderer.send('power:keepAwake', Boolean(enable)),
});
