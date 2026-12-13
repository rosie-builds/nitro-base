// Minimal, read-only bridge. No Node APIs reach the page.
const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('nitroBase', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
})
