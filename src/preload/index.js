import { contextBridge, ipcRenderer } from 'electron'

const createSafeAPI = () => {
    const subscriptions = new Map()

    const createListener = (channel, handler) => {
        const wrappedHandler = (_event, ...args) => handler(...args)
        const key = `${channel}-${Math.random().toString(36).substr(2, 9)}`
        subscriptions.set(key, { channel, handler: wrappedHandler })
        ipcRenderer.on(channel, wrappedHandler)
        return key
    }

    const removeListener = (key) => {
        const sub = subscriptions.get(key)
        if (sub) {
            ipcRenderer.removeListener(sub.channel, sub.handler)
            subscriptions.delete(key)
        }
    }

    return {
        dialog: {
            openFile: () => ipcRenderer.invoke('dialog:openFile'),
            openDirectory: () => ipcRenderer.invoke('dialog:openDirectory'),
            openImages: () => ipcRenderer.invoke('dialog:openImages'),
            openPdf: () => ipcRenderer.invoke('dialog:openPdf'),
            savePdf: () => ipcRenderer.invoke('dialog:savePdf')
        },

        job: {
            startBatch: (job) => ipcRenderer.invoke('job:startBatch', job),
            cancelBatch: (batchId) => ipcRenderer.invoke('job:cancelBatch', batchId),
            getStatus: (batchId) => ipcRenderer.invoke('job:getStatus', batchId)
        },

        conversion: {
            start: (job) => ipcRenderer.invoke('conversion:start', job),
            cancel: (jobId) => ipcRenderer.invoke('conversion:cancel', jobId)
        },

        system: {
            getCapabilities: () => ipcRenderer.invoke('system:getCapabilities')
        },

        pdf: {
            imagesToPdf: (imagePaths, outputPath) => 
                ipcRenderer.invoke('pdf:imagesToPdf', { imagePaths, outputPath }),
            compress: (inputPath, outputPath, quality) => 
                ipcRenderer.invoke('pdf:compress', { inputPath, outputPath, quality })
        },

        events: {
            onConversionUpdate: (handler) => {
                return createListener('conversion:update', handler)
            },
            onBatchUpdate: (handler) => {
                return createListener('job:batchUpdate', handler)
            },
            onItemUpdate: (handler) => {
                return createListener('job:itemUpdate', handler)
            },
            onBatchCancelled: (handler) => {
                return createListener('job:batchCancelled', handler)
            },
            removeListener: (key) => {
                removeListener(key)
            }
        },

        ipcRenderer: {
            invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
            on: (channel, func) => {
                const subscription = (_event, ...args) => func(_event, ...args)
                ipcRenderer.on(channel, subscription)
                return () => ipcRenderer.removeListener(channel, subscription)
            }
        }
    }
}

const electronAPI = createSafeAPI()

if (process.contextIsolated) {
    try {
        contextBridge.exposeInMainWorld('electron', electronAPI)
    } catch (error) {
        console.error(error)
    }
} else {
    window.electron = electronAPI
}
