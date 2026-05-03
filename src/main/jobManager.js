import { BrowserWindow } from 'electron'
import { startConversion, cancelConversion as cancelSingleConversion } from './ffmpeg'
import { compressPdf } from './pdfUtils'
import { log } from './logger'
import { v4 as uuidv4 } from 'uuid'
import path from 'path'
import fs from 'fs'

const activeBatches = new Map()

function emitToRenderer(channel, data) {
    const windows = BrowserWindow.getAllWindows()
    for (const win of windows) {
        if (!win.isDestroyed()) {
            win.webContents.send(channel, data)
        }
    }
}

function createBatchState(batchId, items, settings) {
    return {
        id: batchId,
        items: items.map((item, index) => ({
            id: item.id || `${batchId}-${index}`,
            path: item.path,
            name: item.name,
            index,
            status: 'pending',
            error: null,
            outputPath: null,
            startTime: null,
            endTime: null
        })),
        settings: { ...settings },
        status: 'pending',
        startTime: null,
        endTime: null,
        currentIndex: 0,
        isCancelled: false
    }
}

function calculateBatchProgress(batch) {
    const completed = batch.items.filter(i => i.status === 'done' || i.status === 'error' || i.status === 'cancelled').length
    const total = batch.items.length
    if (total === 0) return 0
    return completed / total
}

function emitBatchUpdate(batch) {
    const completedCount = batch.items.filter(i => i.status === 'done').length
    const errorCount = batch.items.filter(i => i.status === 'error').length
    const progress = calculateBatchProgress(batch)

    emitToRenderer('job:batchUpdate', {
        batchId: batch.id,
        status: batch.status,
        progress,
        completedCount,
        errorCount,
        totalCount: batch.items.length,
        currentIndex: batch.currentIndex,
        currentItem: batch.items[batch.currentIndex] || null
    })
}

function emitItemUpdate(batch, item, additionalData = {}) {
    emitToRenderer('job:itemUpdate', {
        batchId: batch.id,
        itemId: item.id,
        itemPath: item.path,
        itemName: item.name,
        status: item.status,
        index: item.index,
        ...additionalData
    })
}

export async function startBatch(job) {
    const { items, settings } = job
    const batchId = uuidv4()

    log(`Starting new batch: ${batchId}, items: ${items.length}`)

    if (!items || items.length === 0) {
        return { success: false, error: 'No items to process', batchId }
    }

    const batch = createBatchState(batchId, items, settings)
    activeBatches.set(batchId, batch)

    batch.status = 'running'
    batch.startTime = Date.now()

    emitBatchUpdate(batch)

    const effectiveOutputDir = settings.outputDir === 'Same as Input'
        ? null
        : settings.outputDir

    const isPdfCompression = settings.type === 'pdf-compress' || 
        (items.length > 0 && items[0].path.toLowerCase().endsWith('.pdf') && !settings.format)

    for (let i = 0; i < batch.items.length; i++) {
        if (batch.isCancelled) {
            log(`Batch ${batchId} cancelled, stopping at index ${i}`)
            
            for (let j = i; j < batch.items.length; j++) {
                const remainingItem = batch.items[j]
                if (remainingItem.status === 'pending') {
                    remainingItem.status = 'cancelled'
                    remainingItem.endTime = Date.now()
                    emitItemUpdate(batch, remainingItem)
                }
            }
            
            batch.status = 'cancelled'
            batch.endTime = Date.now()
            emitBatchUpdate(batch)
            activeBatches.delete(batchId)
            
            const cancelledCount = batch.items.filter(it => it.status === 'cancelled').length
            const completedCount = batch.items.filter(it => it.status === 'done').length
            const errorCount = batch.items.filter(it => it.status === 'error').length
            
            return { 
                success: true, 
                batchId, 
                status: 'cancelled',
                message: 'Batch was cancelled',
                completedCount,
                errorCount,
                cancelledCount,
                totalCount: batch.items.length
            }
        }

        const item = batch.items[i]
        batch.currentIndex = i
        item.status = 'processing'
        item.startTime = Date.now()

        log(`Processing item ${i}/${batch.items.length}: ${item.path}`)

        emitItemUpdate(batch, item)
        emitBatchUpdate(batch)

        const itemOutputDir = effectiveOutputDir || 
            (settings.outputDir === 'Same as Input' 
                ? item.path.replace(/[\\/][^\\/]+$/, '') 
                : settings.outputDir)

        try {
            if (isPdfCompression) {
                const baseDir = itemOutputDir
                const targetDir = settings.outputDir === 'Same as Input'
                    ? path.join(baseDir, 'Compressed PDFs')
                    : baseDir

                if (!fs.existsSync(targetDir)) {
                    fs.mkdirSync(targetDir, { recursive: true })
                }

                const fileName = path.basename(item.path, '.pdf')
                const outputPath = path.join(targetDir, `${fileName}_compressed.pdf`)
                const quality = settings.quality || 50

                const result = await compressPdf(item.path, outputPath, quality)

                if (!result.success) {
                    throw new Error(result.error || 'PDF compression failed')
                }

                item.outputPath = outputPath
            } else {
                const result = await startConversion({
                    id: item.id,
                    filePath: item.path,
                    fileName: item.name,
                    ...settings,
                    outputDir: itemOutputDir
                })
            }

            if (batch.isCancelled) {
                item.status = 'cancelled'
            } else {
                item.status = 'done'
            }
            item.endTime = Date.now()

            emitItemUpdate(batch, item)
            emitBatchUpdate(batch)

        } catch (error) {
            log(`Error processing item ${item.path}: ${error.message}`)
            if (batch.isCancelled) {
                item.status = 'cancelled'
            } else {
                item.status = 'error'
                item.error = error.message
            }
            item.endTime = Date.now()

            emitItemUpdate(batch, item, { error: item.error })
            emitBatchUpdate(batch)
        }
    }

    if (batch.isCancelled) {
        batch.status = 'cancelled'
    } else {
        batch.status = 'completed'
    }
    batch.endTime = Date.now()

    const finalCompletedCount = batch.items.filter(i => i.status === 'done').length
    const finalErrorCount = batch.items.filter(i => i.status === 'error').length
    const finalCancelledCount = batch.items.filter(i => i.status === 'cancelled').length

    emitBatchUpdate(batch)

    log(`Batch ${batchId} finished. Completed: ${finalCompletedCount}, Errors: ${finalErrorCount}, Cancelled: ${finalCancelledCount}`)

    activeBatches.delete(batchId)

    return {
        success: true,
        batchId,
        status: batch.status,
        completedCount: finalCompletedCount,
        errorCount: finalErrorCount,
        cancelledCount: finalCancelledCount,
        totalCount: batch.items.length
    }
}

export function cancelBatch(batchId) {
    const batch = activeBatches.get(batchId)
    if (!batch) {
        log(`Attempted to cancel non-existent batch: ${batchId}`)
        return { success: false, error: 'Batch not found' }
    }

    log(`Cancelling batch: ${batchId}`)
    batch.isCancelled = true

    const currentItem = batch.items[batch.currentIndex]
    if (currentItem && currentItem.status === 'processing') {
        log(`Cancelling current conversion: ${currentItem.id}`)
        cancelSingleConversion(currentItem.id)
    }

    emitToRenderer('job:batchCancelled', { batchId })

    return { success: true }
}

export function getBatchStatus(batchId) {
    const batch = activeBatches.get(batchId)
    if (!batch) {
        return { success: false, error: 'Batch not found' }
    }

    return {
        success: true,
        batchId: batch.id,
        status: batch.status,
        progress: calculateBatchProgress(batch),
        items: batch.items.map(i => ({
            id: i.id,
            path: i.path,
            name: i.name,
            status: i.status,
            error: i.error
        })),
        currentIndex: batch.currentIndex
    }
}

export function cancelAllBatches() {
    log('Cancelling all active batches')
    for (const [batchId, batch] of activeBatches) {
        batch.isCancelled = true
        const currentItem = batch.items[batch.currentIndex]
        if (currentItem) {
            cancelSingleConversion(currentItem.id)
        }
    }
    activeBatches.clear()
}
