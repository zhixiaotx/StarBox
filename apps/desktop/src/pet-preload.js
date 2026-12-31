'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('starboxPet', {
  onPet: (cb) => {
    const handler = (_event, pet) => { try { cb(pet); } catch (e) { console.error(e); } };
    ipcRenderer.on('starbox:pet', handler);
    return () => ipcRenderer.removeListener('starbox:pet', handler);
  },
  disable: () => ipcRenderer.invoke('pet:set', { enabled: false })
});
