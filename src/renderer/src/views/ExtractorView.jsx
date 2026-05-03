import React, { useState, useEffect } from 'react'
import { ProcessingBar } from '../components/ProcessingBar'
import { AdBanner } from '../components/AdBanner'

export function ExtractorView() {
    const [files, setFiles] = useState([])
    const [settings, setSettings] = useState({
        format: 'mp3',
        quality: '192k',
        outputDir: 'Same as Input'
    })
    const [processing, setProcessing] = useState(false)
    const [showProgress, setShowProgress] = useState(false)
    const [progress, setProgress] = useState(0)
    const [progressStats, setProgressStats] = useState({ elapsed: '00:00:00', remaining: '--:--:--' })
    const [currentFileIndex, setCurrentFileIndex] = useState(0)
    const [currentBatchId, setCurrentBatchId] = useState(null)

    const handleAddFiles = async () => {
        const filePaths = await window.electron.dialog.openFile()
        if (filePaths && filePaths.length > 0) {
            const newFiles = filePaths.map(path => ({
                path,
                name: path.split(/[\\/]/).pop(),
                status: 'pending'
            }))
            setFiles(prev => [...prev, ...newFiles])
        }
    }

    const handleStop = async () => {
        if (currentBatchId) {
            await window.electron.job.cancelBatch(currentBatchId)
        }
        setProcessing(false)
        setShowProgress(false)
    }

    const handleCloseProgress = () => {
        setShowProgress(false)
        setProgress(0)
        setProgressStats({ elapsed: '00:00:00', remaining: '--:--:--' })
        setCurrentFileIndex(0)
        setCurrentBatchId(null)
    }

    const handleStart = async () => {
        if (files.length === 0) return

        setProcessing(true)
        setShowProgress(true)
        setProgress(0)
        setProgressStats({ elapsed: '00:00:00', remaining: '--:--:--' })
        setCurrentFileIndex(1)

        const items = files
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

        setFiles(prev => prev.map(f => 
            items.some(item => item.path === f.path) 
                ? { ...f, status: 'processing' } 
                : f
        ))

        try {
            const result = await window.electron.job.startBatch({
                items,
                settings: { ...settings }
            })

            if (result.success) {
                if (result.status === 'cancelled') {
                    setFiles(prev => prev.map(f => 
                        f.status === 'processing' ? { ...f, status: 'pending' } : f
                    ))
                }
            }
        } catch (error) {
            console.error('Batch extraction error:', error)
        }

        setProcessing(false)
        if (!currentBatchId || showProgress) {
            setProgress(100)
        }
    }

    useEffect(() => {
        const unsubscribers = []

        const batchUpdateKey = window.electron.events.onBatchUpdate((data) => {
            setCurrentBatchId(data.batchId)
            setCurrentFileIndex(data.currentIndex + 1)
            setProgress(data.progress * 100)

            if (data.currentItem) {
                setFiles(prev => prev.map(f => {
                    if (f.path === data.currentItem.path) {
                        const statusMap = {
                            'pending': 'pending',
                            'processing': 'processing',
                            'done': 'done',
                            'error': 'error',
                            'cancelled': 'pending'
                        }
                        return { ...f, status: statusMap[data.currentItem.status] || f.status, error: data.currentItem.error || f.error }
                    }
                    return f
                }))
            }

            if (data.status === 'completed' || data.status === 'cancelled') {
                setFiles(prev => prev.map(f => {
                    if (f.status === 'processing') {
                        return { ...f, status: data.status === 'completed' ? 'done' : 'pending' }
                    }
                    return f
                }))
            }
        })
        unsubscribers.push(() => window.electron.events.removeListener(batchUpdateKey))

        const itemUpdateKey = window.electron.events.onItemUpdate((data) => {
            setFiles(prev => prev.map(f => {
                if (f.path === data.itemPath) {
                    const statusMap = {
                        'pending': 'pending',
                        'processing': 'processing',
                        'done': 'done',
                        'error': 'error',
                        'cancelled': 'pending'
                    }
                    return { ...f, status: statusMap[data.status] || f.status, error: data.error || f.error }
                }
                return f
            }))
        })
        unsubscribers.push(() => window.electron.events.removeListener(itemUpdateKey))

        const conversionUpdateKey = window.electron.events.onConversionUpdate((data) => {
            if (data.status === 'progress') {
                setProgress(data.percent * 100)
                if (data.elapsed) setProgressStats(p => ({ ...p, elapsed: data.elapsed }))
                if (data.remaining) setProgressStats(p => ({ ...p, remaining: data.remaining }))
            }
        })
        unsubscribers.push(() => window.electron.events.removeListener(conversionUpdateKey))

        const batchCancelledKey = window.electron.events.onBatchCancelled((data) => {
            setProcessing(false)
            setFiles(prev => prev.map(f => 
                f.status === 'processing' ? { ...f, status: 'pending' } : f
            ))
        })
        unsubscribers.push(() => window.electron.events.removeListener(batchCancelledKey))

        return () => {
            unsubscribers.forEach(unsub => unsub())
        }
    }, [])

    return (
        <div className="p-10 h-full flex flex-col max-w-7xl mx-auto">
            <h2 className="text-3xl font-bold mb-8 text-purple-400">Audio Extractor</h2>

            {/* Drag & Drop Area */}
            <div
                onClick={handleAddFiles}
                className="w-full h-48 bg-surface rounded-2xl border-2 border-dashed border-white/10 hover:border-purple-500/50 hover:bg-white/5 transition-all cursor-pointer flex flex-col items-center justify-center group mb-8"
            >
                <div className="w-16 h-16 bg-purple-500/10 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <svg className="w-8 h-8 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                </div>
                <h3 className="text-lg font-medium text-white mb-1">Drag & Drop Video Files to Extract Audio</h3>
                <p className="text-gray-500 text-sm">or click to browse</p>
            </div>

            {/* Settings & Controls */}
            <div className="space-y-6 mb-8">
                {/* Output Folder */}
                <div className="relative">
                    <label className="absolute -top-2.5 left-3 bg-background px-1 text-xs text-gray-400 font-medium">Output Folder</label>
                    <div className="flex items-center w-full bg-surface border border-white/10 rounded-lg p-3 hover:border-white/20 transition-colors cursor-pointer group">
                        <span className="text-gray-400 text-sm flex-1 font-mono truncate">{settings.outputDir}</span>
                        <svg className="w-5 h-5 text-purple-500 group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>
                    </div>
                </div>

                {/* Settings Row */}
                <div className="flex flex-col md:flex-row items-end gap-6">
                    <div className="flex-1 w-full grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="relative">
                            <label className="absolute -top-2 left-0 text-xs text-gray-500 font-medium">Output Format</label>
                            <select
                                value={settings.format}
                                onChange={(e) => setSettings(p => ({ ...p, format: e.target.value }))}
                                className="w-full bg-background border-b border-white/10 py-2 text-sm focus:border-purple-500 outline-none text-white font-medium hover:border-white/30 transition-colors"
                            >
                                <option value="mp3">.mp3</option>
                                <option value="wav">.wav</option>
                                <option value="aac">.aac</option>
                            </select>
                        </div>
                        <div className="relative">
                            <label className="absolute -top-2 left-0 text-xs text-gray-500 font-medium">Quality</label>
                            <select
                                value={settings.quality}
                                onChange={(e) => setSettings(p => ({ ...p, quality: e.target.value }))}
                                className="w-full bg-background border-b border-white/10 py-2 text-sm focus:border-purple-500 outline-none text-white font-medium hover:border-white/30 transition-colors"
                            >
                                <option value="320k">320kbps (High)</option>
                                <option value="192k">192kbps (Good)</option>
                                <option value="128k">128kbps (Standard)</option>
                            </select>
                        </div>
                    </div>

                    <button
                        onClick={handleStart}
                        disabled={processing || files.length === 0}
                        className="h-10 w-full md:w-auto px-6 bg-purple-500 text-black font-bold rounded-lg hover:brightness-110 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2 whitespace-nowrap"
                    >
                        {processing ? (
                            <>
                                <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                                <span>Extracting...</span>
                            </>
                        ) : (
                            <>
                                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                                <span>Start Batch</span>
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* Banner Ad - Horizontal */}
            <div className="w-full flex justify-center mb-4">
                <AdBanner
                    adKey="321461afbf5428035e0b859677a0a974"
                    width={468}
                    height={60}
                />
            </div>

            {/* File List */}
            <div className="flex-1 space-y-3 overflow-y-auto custom-scrollbar pb-20">
                {files.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center text-gray-600 space-y-4">
                        <svg className="w-16 h-16 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                        <p className="text-sm">No files added yet</p>
                    </div>
                )}
                {files.map((file, i) => (
                    <div key={i} className="group bg-surface hover:bg-white/5 border border-white/5 rounded-xl p-4 flex items-center animate-in fade-in duration-300">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center mr-4 ${
                            file.status === 'done' ? 'bg-green-500/10 text-green-400' :
                            file.status === 'error' ? 'bg-red-500/10 text-red-400' :
                            'bg-purple-500/10 text-purple-500'
                        }`}>
                            {file.status === 'done' ? (
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                            ) : file.status === 'error' ? (
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                            ) : (
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" /></svg>
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-white truncate">{file.name}</h4>
                            <p className={`text-xs ${
                                file.status === 'error' ? 'text-red-400' :
                                file.status === 'done' ? 'text-green-400' :
                                'text-gray-500'
                            }`}>
                                {file.status === 'pending' ? 'Pending - Waiting...' :
                                 file.status === 'processing' ? 'Processing...' :
                                 file.status === 'error' ? `Error: ${file.error || 'Extraction failed'}` :
                                 'Completed'}
                            </p>
                        </div>

                        {file.status === 'pending' && <button onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-gray-600 hover:text-red-400 p-2"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>}
                        {file.status === 'error' && <div className="text-red-400"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></div>}
                        {file.status === 'done' && <div className="text-green-400"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg></div>}
                    </div>
                ))}
            </div>

            {/* Processing Bar */}
            {showProgress && (
                <ProcessingBar
                    total={files.length}
                    current={currentFileIndex}
                    progress={progress}
                    elapsed={progressStats.elapsed}
                    remaining={progressStats.remaining}
                    completed={!processing && progress === 100}
                    onClose={handleCloseProgress}
                    onStop={handleStop}
                />
            )}
        </div>
    )
}
