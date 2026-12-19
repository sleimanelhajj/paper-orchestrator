import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { autoUpdater } from 'electron-updater'
import { registerIpc } from './ipc'
import { initRuns, stopActiveRun } from './runs'

let win: BrowserWindow | null = null

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.setAppUserModelId('com.sleiman.paperorchestrator')
  app.on('before-quit', stopActiveRun)

  function createWindow(): void {
    win = new BrowserWindow({
      width: 1240,
      height: 820,
      minWidth: 980,
      minHeight: 680,
      title: 'Paper Orchestrator',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    })
    win.setMenuBarVisibility(false)
    win.once('ready-to-show', () => win?.show())
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (e, url) => {
      if (/^https?:/i.test(url) && url !== win?.webContents.getURL()) {
        e.preventDefault()
        void shell.openExternal(url)
      }
    })
    win.on('closed', () => (win = null))
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl) void win.loadURL(devUrl)
    else void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  app.whenReady().then(async () => {
    await initRuns()
    registerIpc(() => win)
    createWindow()
    if (app.isPackaged) {
      try {
        autoUpdater.checkForUpdatesAndNotify().catch(() => {})
      } catch {
        /* ignore update errors */
      }
    }
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => app.quit())
}
