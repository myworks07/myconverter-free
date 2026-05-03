import React, { useState, useEffect } from 'react'
import { AdBanner } from '../components/AdBanner'
import { ProcessingBar } from '../components/ProcessingBar'
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

// Sortable Image Item Component
function SortableImageItem({ id, image, index, onRemove }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
        zIndex: isDragging ? 1000 : 1
    }

    return (
        <div ref={setNodeRef} style={style} className={`flex items-center bg-black/20 rounded-lg px-3 py-2 ${isDragging ? 'ring-2 ring-pink-500' : ''}`}>
            {/* Drag Handle */}
            <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1 mr-2 text-gray-500 hover:text-pink-400 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                </svg>
            </div>

            {/* Page Number */}
            <span className="text-xs text-pink-400 font-bold mr-2 w-6">{index + 1}</span>

            {/* File Name */}
            <span className="text-sm text-white truncate flex-1">{image.name}</span>

            {/* Remove Button */}
            <button onClick={() => onRemove(index)} className="text-gray-500 hover:text-red-400 p-1 ml-1">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
            </button>
        </div>
    )
}

export function PDFToolsView() {
    const [activeTab, setActiveTab] = useState('imageToPdf')

    // Image to PDF state
    const [images, setImages] = useState([])
    const [pdfOutputPath, setPdfOutputPath] = useState('')

    // PDF Compression state
    const [pdfFiles, setPdfFiles] = useState([])
    const [compressionQuality, setCompressionQuality] = useState(50)
    const [outputDir, setOutputDir] = useState('Same as Input')

    const [processing, setProcessing] = useState(false)
    const [showProgress, setShowProgress] = useState(false)
    const [progress, setProgress] = useState(0)
    const [progressStats, setProgressStats] = useState({ elapsed: '00:00:00', remaining: '--:--:--' })
    const [currentFileIndex, setCurrentFileIndex] = useState(0)
    const [currentBatchId, setCurrentBatchId] = useState(null)
    const [result, setResult] = useState(null)
    const [batchStatus, setBatchStatus] = useState(null)
    const [batchStats, setBatchStats] = useState({ completed: 0, error: 0, cancelled: 0, total: 0 })

    // DND Sensors
    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    )

    // Image to PDF handlers
    const handleAddImages = async () => {
        const filePaths = await window.electron.ipcRenderer.invoke('dialog:openImages')
        if (filePaths && filePaths.length > 0) {
            const newImages = filePaths.map((path, idx) => ({
                id: `img-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 9)}`,
                path,
                name: path.split(/[\\/]/).pop()
            }))
            setImages(prev => [...prev, ...newImages])
        }
    }

    const handleRemoveImage = (index) => {
        setImages(prev => prev.filter((_, i) => i !== index))
    }

    const handleDragEnd = (event) => {
        const { active, over } = event

        if (active.id !== over?.id) {
            setImages((items) => {
                const oldIndex = items.findIndex((item) => item.id === active.id)
                const newIndex = items.findIndex((item) => item.id === over.id)

                return arrayMove(items, oldIndex, newIndex)
            })
        }
    }

    const handleCreatePdf = async () => {
        if (images.length === 0) return

        let outputPath = pdfOutputPath
        if (!outputPath) {
            outputPath = await window.electron.ipcRenderer.invoke('dialog:savePdf')
            if (!outputPath) return
            setPdfOutputPath(outputPath)
        }

        setProcessing(true)
        setResult(null)

        const imagePaths = images.map(img => img.path)
        const res = await window.electron.ipcRenderer.invoke('pdf:imagesToPdf', { imagePaths, outputPath })

        setProcessing(false)
        setResult(res)

        if (res.success) {
            setImages([])
            setPdfOutputPath('')
        }
    }

    // PDF Compression handlers
    const handleAddPdfs = async () => {
        const filePaths = await window.electron.ipcRenderer.invoke('dialog:openPdf')
        if (filePaths && filePaths.length > 0) {
            const newPdfs = filePaths.map(path => ({
                path,
                name: path.split(/[\\/]/).pop(),
                status: 'pending'
            }))
            setPdfFiles(prev => [...prev, ...newPdfs])
        }
    }

    const handleSelectOutputDir = async () => {
        const path = await window.electron.dialog.openDirectory()
        if (path) {
            setOutputDir(path)
        }
    }

    const handleStop = async () => {
        if (currentBatchId) {
            await window.electron.job.cancelBatch(currentBatchId)
        }
    }

    const handleCloseProgress = () => {
        setShowProgress(false)
        setProgress(0)
        setProgressStats({ elapsed: '00:00:00', remaining: '--:--:--' })
        setCurrentFileIndex(0)
        setCurrentBatchId(null)
        setBatchStatus(null)
        setBatchStats({ completed: 0, error: 0, cancelled: 0, total: 0 })
    }

    const handleCompressPdfs = async () => {
        if (pdfFiles.length === 0) return

        setProcessing(true)
        setShowProgress(true)
        setProgress(0)
        setProgressStats({ elapsed: '00:00:00', remaining: '--:--:--' })
        setCurrentFileIndex(1)
        setResult(null)
        setBatchStatus(null)
        setBatchStats({ completed: 0, error: 0, cancelled: 0, total: 0 })

        const items = pdfFiles
            .filter(f => f.status !== 'done')
            .map(f => ({
                id: f.path,
                path: f.path,
                name: f.name
            }))

        if (items.length === 0) {
            setProcessing(false)
            return
        }

        setPdfFiles(prev => prev.map(f => 
            items.some(item => item.path === f.path) 
                ? { ...f, status: 'processing' } 
                : f
        ))

        let batchResult = null

        try {
            batchResult = await window.electron.job.startBatch({
                items,
                settings: {
                    type: 'pdf-compress',
                    quality: compressionQuality,
                    outputDir: outputDir
                }
            })

            if (batchResult.success) {
                setBatchStatus(batchResult.status)
                setBatchStats({
                    completed: batchResult.completedCount || 0,
                    error: batchResult.errorCount || 0,
                    cancelled: batchResult.cancelledCount || 0,
                    total: batchResult.totalCount || items.length
                })

                if (batchResult.status === 'completed') {
                    if (batchResult.errorCount > 0) {
                        setResult({ 
                            success: false, 
                            error: `Completed with ${batchResult.errorCount} error(s). ${batchResult.completedCount} succeeded.` 
                        })
                    } else {
                        setResult({ success: true })
                    }
                } else if (batchResult.status === 'cancelled') {
                    setResult({ 
                        success: false, 
                        error: `Operation cancelled. ${batchResult.completedCount || 0} completed, ${batchResult.cancelledCount || 0} cancelled.` 
                    })
                }
            }
        } catch (error) {
            console.error('Batch PDF compression error:', error)
            setResult({ success: false, error: error.message })
            setBatchStatus('error')
        }

        setProcessing(false)
    }

    useEffect(() => {
        const unsubscribers = []

        const batchUpdateKey = window.electron.events.onBatchUpdate((data) => {
            setCurrentBatchId(data.batchId)
            setCurrentFileIndex(data.currentIndex + 1)
            
            if (data.status !== 'completed' && data.status !== 'cancelled') {
                setProgress(data.progress * 100)
            }

            if (data.currentItem) {
                setPdfFiles(prev => prev.map(f => {
                    if (f.path === data.currentItem.path) {
                        const statusMap = {
                            'pending': 'pending',
                            'processing': 'processing',
                            'done': 'done',
                            'error': 'error',
                            'cancelled': 'cancelled'
                        }
                        return { ...f, status: statusMap[data.currentItem.status] || f.status, error: data.currentItem.error || f.error }
                    }
                    return f
                }))
            }

            if (data.status === 'completed' || data.status === 'cancelled') {
                setBatchStatus(data.status)
                setBatchStats({
                    completed: data.completedCount || 0,
                    error: data.errorCount || 0,
                    cancelled: data.totalCount - (data.completedCount || 0) - (data.errorCount || 0),
                    total: data.totalCount || 0
                })
                
                const finalProgress = ((data.completedCount || 0) + (data.errorCount || 0) + (data.totalCount - (data.completedCount || 0) - (data.errorCount || 0))) / (data.totalCount || 1) * 100
                setProgress(finalProgress)
            }
        })
        unsubscribers.push(() => window.electron.events.removeListener(batchUpdateKey))

        const itemUpdateKey = window.electron.events.onItemUpdate((data) => {
            setPdfFiles(prev => prev.map(f => {
                if (f.path === data.itemPath) {
                    const statusMap = {
                        'pending': 'pending',
                        'processing': 'processing',
                        'done': 'done',
                        'error': 'error',
                        'cancelled': 'cancelled'
                    }
                    return { ...f, status: statusMap[data.status] || f.status, error: data.error || f.error }
                }
                return f
            }))
        })
        unsubscribers.push(() => window.electron.events.removeListener(itemUpdateKey))

        const batchCancelledKey = window.electron.events.onBatchCancelled((data) => {
            setProcessing(false)
        })
        unsubscribers.push(() => window.electron.events.removeListener(batchCancelledKey))

        return () => {
            unsubscribers.forEach(unsub => unsub())
        }
    }, [])

    return (
        <div className="p-4 flex flex-col max-w-7xl mx-auto">
            <h2 className="text-3xl font-bold mb-1 text-pink-500">PDF Tools</h2>
            <p className="text-xs text-gray-500 mb-4">Image to PDF • PDF Compression</p>

            {/* Tab Buttons */}
            <div className="flex gap-2 mb-4">
                <button
                    onClick={() => setActiveTab('imageToPdf')}
                    className={`px-4 py-2 rounded-lg font-medium transition-all ${activeTab === 'imageToPdf'
                        ? 'bg-pink-500 text-black'
                        : 'bg-surface border border-white/10 text-gray-400 hover:text-white'
                        }`}
                >
                    Image to PDF
                </button>
                <button
                    onClick={() => setActiveTab('compress')}
                    className={`px-4 py-2 rounded-lg font-medium transition-all ${activeTab === 'compress'
                        ? 'bg-pink-500 text-black'
                        : 'bg-surface border border-white/10 text-gray-400 hover:text-white'
                        }`}
                >
                    Compress PDF
                </button>
            </div>

            {/* Banner Ad - Horizontal */}
            <div className="w-full flex justify-center mb-4">
                <AdBanner
                    adKey="321461afbf5428035e0b859677a0a974"
                    width={468}
                    height={60}
                />
            </div>

            {/* Image to PDF Tab */}
            {activeTab === 'imageToPdf' && (
                <div className="space-y-4">
                    {/* Add Images Area */}
                    <div
                        onClick={handleAddImages}
                        className="w-full h-32 bg-surface rounded-2xl border-2 border-dashed border-white/10 hover:border-pink-500/50 hover:bg-white/5 transition-all cursor-pointer flex flex-col items-center justify-center group"
                    >
                        <div className="w-12 h-12 bg-pink-500/10 rounded-full flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                            <svg className="w-6 h-6 text-pink-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                        </div>
                        <h3 className="text-sm font-medium text-white">Add Images</h3>
                        <p className="text-gray-500 text-xs">JPG, PNG, GIF, WebP</p>
                    </div>

                    {/* Image List with Reorder Controls */}
                    {images.length > 0 && (
                        <div className="bg-surface border border-white/5 rounded-xl p-4 space-y-2">
                            <p className="text-xs text-gray-400 mb-2">{images.length} image(s) - Drag to reorder</p>
                            <DndContext
                                sensors={sensors}
                                collisionDetection={closestCenter}
                                onDragEnd={handleDragEnd}
                            >
                                <SortableContext
                                    items={images.map(img => img.id)}
                                    strategy={verticalListSortingStrategy}
                                >
                                    <div className="space-y-2">
                                        {images.map((img, i) => (
                                            <SortableImageItem
                                                key={img.id}
                                                id={img.id}
                                                image={img}
                                                index={i}
                                                onRemove={handleRemoveImage}
                                            />
                                        ))}
                                    </div>
                                </SortableContext>
                            </DndContext>
                        </div>
                    )}

                    {/* Create PDF Button */}
                    <button
                        onClick={handleCreatePdf}
                        disabled={processing || images.length === 0}
                        className="w-full h-12 bg-pink-500 hover:bg-pink-400 text-black font-bold rounded-lg shadow-lg shadow-pink-500/20 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                    >
                        {processing ? (
                            <>
                                <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg>
                                <span>Creating PDF...</span>
                            </>
                        ) : (
                            <>
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                                <span>Create PDF</span>
                            </>
                        )}
                    </button>
                </div>
            )}

            {/* Compress PDF Tab */}
            {activeTab === 'compress' && (
                <div className="space-y-4">
                    {/* Add PDFs Area */}
                    <div
                        onClick={handleAddPdfs}
                        className="w-full h-32 bg-surface rounded-2xl border-2 border-dashed border-white/10 hover:border-pink-500/50 hover:bg-white/5 transition-all cursor-pointer flex flex-col items-center justify-center group"
                    >
                        <div className="w-12 h-12 bg-pink-500/10 rounded-full flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                            <svg className="w-6 h-6 text-pink-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                        </div>
                        <h3 className="text-sm font-medium text-white">Add PDF Files</h3>
                        <p className="text-gray-500 text-xs">Click to browse</p>
                    </div>

                    {/* Settings */}
                    <div className="bg-surface border border-white/5 rounded-xl p-4 space-y-4">
                        <div className="flex flex-wrap items-end gap-4">
                            <div className="flex flex-col space-y-2 min-w-[160px] flex-1">
                                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Compression Level</label>
                                <select
                                    value={compressionQuality}
                                    onChange={(e) => setCompressionQuality(parseInt(e.target.value))}
                                    className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 text-sm font-medium text-white focus:border-pink-500 focus:ring-1 focus:ring-pink-500 outline-none cursor-pointer"
                                    style={{ color: 'white' }}
                                >
                                    <option value={80}>Low (Best Quality)</option>
                                    <option value={50}>Medium (Balanced)</option>
                                    <option value={30}>High (Smaller File)</option>
                                </select>
                            </div>

                            <div className="flex flex-col space-y-2 flex-[2] min-w-[200px]">
                                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Output Folder</label>
                                <div
                                    onClick={handleSelectOutputDir}
                                    className="flex items-center w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 cursor-pointer group transition-colors hover:border-pink-500"
                                >
                                    <svg className="w-4 h-4 text-pink-500 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>
                                    <span className="text-sm font-medium text-gray-300 group-hover:text-white truncate flex-1">{outputDir}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* PDF List */}
                    {pdfFiles.length > 0 && (
                        <div className="space-y-2">
                            {pdfFiles.map((pdf, i) => (
                                <div key={i} className="flex items-center bg-surface border border-white/5 rounded-xl px-4 py-3">
                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center mr-3 ${
                                        pdf.status === 'done' ? 'bg-green-500/10 text-green-400' :
                                        pdf.status === 'error' ? 'bg-red-500/10 text-red-400' :
                                        pdf.status === 'cancelled' ? 'bg-orange-500/10 text-orange-400' :
                                        'bg-pink-500/10 text-pink-500'
                                    }`}>
                                        {pdf.status === 'done' ? (
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                                        ) : pdf.status === 'error' ? (
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                        ) : pdf.status === 'cancelled' ? (
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>
                                        ) : (
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                                        )}
                                    </div>
                                    <span className="text-sm text-white truncate flex-1">{pdf.name}</span>
                                    <span className={`text-xs ${
                                        pdf.status === 'done' ? 'text-green-400' :
                                        pdf.status === 'error' ? 'text-red-400' :
                                        pdf.status === 'cancelled' ? 'text-orange-400' :
                                        pdf.status === 'processing' ? 'text-yellow-400' :
                                        'text-gray-500'
                                    }`}>
                                        {pdf.status === 'done' ? 'Compressed' :
                                         pdf.status === 'error' ? `Error: ${pdf.error || 'Failed'}` :
                                         pdf.status === 'cancelled' ? 'Cancelled' :
                                         pdf.status === 'processing' ? 'Processing...' :
                                         'Ready'}
                                    </span>
                                    {pdf.status === 'error' && (
                                        <div className="text-red-400 ml-2" title={pdf.error}>
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                        </div>
                                    )}
                                    {pdf.status === 'done' && (
                                        <div className="text-green-400 ml-2">
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                                        </div>
                                    )}
                                    {pdf.status === 'cancelled' && (
                                        <div className="text-orange-400 ml-2">
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>
                                        </div>
                                    )}
                                    {pdf.status === 'pending' && (
                                        <button onClick={() => setPdfFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-gray-500 hover:text-red-400 ml-2">
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Compress Button */}
                    <button
                        onClick={handleCompressPdfs}
                        disabled={processing || pdfFiles.length === 0}
                        className="w-full h-12 bg-pink-500 hover:bg-pink-400 text-black font-bold rounded-lg shadow-lg shadow-pink-500/20 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                    >
                        {processing ? (
                            <>
                                <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg>
                                <span>Compressing...</span>
                            </>
                        ) : (
                            <>
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                                <span>Compress PDFs</span>
                            </>
                        )}
                    </button>
                </div>
            )}

            {/* Processing Bar */}
            {showProgress && (
                <ProcessingBar
                    total={pdfFiles.length}
                    current={currentFileIndex}
                    progress={progress}
                    elapsed={progressStats.elapsed}
                    remaining={progressStats.remaining}
                    batchStatus={batchStatus}
                    batchStats={batchStats}
                    onClose={handleCloseProgress}
                    onStop={handleStop}
                />
            )}

            {/* Result Message */}
            {result && (
                <div className={`mt-4 p-4 rounded-xl ${result.success ? 'bg-green-500/10 border border-green-500/20' : 'bg-red-500/10 border border-red-500/20'}`}>
                    <p className={`text-sm ${result.success ? 'text-green-400' : 'text-red-400'}`}>
                        {result.success ? '✓ Operation completed successfully!' : `✗ Error: ${result.error}`}
                    </p>
                </div>
            )}
        </div>
    )
}
