import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { startConversion, cancelConversion, getHardwareAcceleration } from './ffmpeg'
import { imagesToPdf, compressPdf } from './pdfUtils'
import { startBatch, cancelBatch, getBatchStatus, cancelAllBatches } from './jobManager'

function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 1000,
        height: 800,
        show: false,
        autoHideMenuBar: true,
        ...(process.platform === 'linux' ? {} : {}),
        webPreferences: {
            preload: join(__dirname, '../preload/index.js'),
            sandbox: false,
            webviewTag: true
        }
    })

    mainWindow.on('ready-to-show', () => {
        mainWindow.show()
    })

    mainWindow.webContents.setWindowOpenHandler((details) => {
        shell.openExternal(details.url)
        return { action: 'deny' }
    })

    // Load URL
    if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
        mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
        mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
    }
}

app.whenReady().then(() => {
    if (process.platform === 'win32') {
        app.setAppUserModelId('com.electron.converter')
    }

    // Setup IPC
    setupIpc()

    createWindow()

    app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
})

app.on('before-quit', () => {
    cancelAllBatches()
})

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit()
    }
})

function setupIpc() {
    // File Selection
    ipcMain.handle('dialog:openFile', async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog({
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'Media', extensions: ['mp4', 'mkv', 'avi', 'mov', 'mp3', 'wav', 'png', 'jpg'] }
            ]
        })
        if (canceled) return []
        return filePaths
    })

    ipcMain.handle('dialog:openDirectory', async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog({
            properties: ['openDirectory']
        })
        if (canceled) return null
        return filePaths[0]
    })

    // Conversion
    ipcMain.handle('conversion:start', async (_, job) => {
        try {
            await startConversion(job)
            return { success: true }
        } catch (error) {
            return { success: false, error: error.message }
        }
    })

    ipcMain.handle('conversion:cancel', (_, jobId) => {
        cancelConversion(jobId)
    })

    // System Info
    ipcMain.handle('system:getCapabilities', async () => {
        const hw = await getHardwareAcceleration()
        return { hardwareAcceleration: hw }
    })

    // PDF Operations
    ipcMain.handle('pdf:imagesToPdf', async (_, { imagePaths, outputPath }) => {
        return await imagesToPdf(imagePaths, outputPath)
    })

    ipcMain.handle('pdf:compress', async (_, { inputPath, outputPath, quality }) => {
        return await compressPdf(inputPath, outputPath, quality)
    })

    // Image file selection (for PDF)
    ipcMain.handle('dialog:openImages', async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog({
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'] }
            ]
        })
        if (canceled) return []
        return filePaths
    })

    // PDF file selection
    ipcMain.handle('dialog:openPdf', async () => {
        const { canceled, filePaths } = await dialog.showOpenDialog({
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'PDF', extensions: ['pdf'] }
            ]
        })
        if (canceled) return []
        return filePaths
    })

    // Save PDF dialog
    ipcMain.handle('dialog:savePdf', async () => {
        const { canceled, filePath } = await dialog.showSaveDialog({
            filters: [
                { name: 'PDF', extensions: ['pdf'] }
            ]
        })
        if (canceled) return null
        return filePath
    })

    // Batch Job Management (New Unified API)
    ipcMain.handle('job:startBatch', async (_, job) => {
        try {
            const result = await startBatch(job)
            return result
        } catch (error) {
            return { success: false, error: error.message, batchId: null }
        }
    })

    ipcMain.handle('job:cancelBatch', (_, batchId) => {
        return cancelBatch(batchId)
    })

    ipcMain.handle('job:getStatus', (_, batchId) => {
        return getBatchStatus(batchId)
    })
}
