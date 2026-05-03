import React, { useState, useEffect } from 'react'
import { ProcessingBar } from '../components/ProcessingBar'
import { AdBanner } from '../components/AdBanner'

// File type detection for UI
const VIDEO_EXT = ['mp4', 'mkv', 'avi', 'mov', 'webm', 'wmv', 'flv', 'm4v']
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'tiff']
const AUDIO_EXT = ['mp3', 'wav', 'aac', 'flac', 'ogg', 'm4a', 'wma', 'aiff']

function getFileType(filename) {
    const ext = filename.split('.').pop().toLowerCase()
    if (VIDEO_EXT.includes(ext)) return 'video'
    if (IMAGE_EXT.includes(ext)) return 'image'
    if (AUDIO_EXT.includes(ext)) return 'audio'
    return 'unknown'
}

export function CompressorView() {
    const [files, setFiles] = useState([])
    const [settings, setSettings] = useState({
        format: 'auto', // Keep original format
        preset: 'crf',
        quality: '28',
        resolution: 'original',
        outputDir: 'Same as Input',
        fastMode: false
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

    const handleSelectOutputFolder = async () => {
        const path = await window.electron.dialog.openDirectory()
        if (path) {
            setSettings(p => ({ ...p, outputDir: path }))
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
            console.error('Batch compression error:', error)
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
        <div className="p-4 flex flex-col max-w-7xl mx-auto">
            <h2 className="text-3xl font-bold mb-1 text-orange-500">Universal Compressor</h2>
            <p className="text-xs text-gray-500 mb-4">
                <span className="text-cyan-400/70">Videos:</span> MP4, MKV, AVI, MOV, WebM <span className="mx-1">•</span>
                <span className="text-purple-400/70">Images:</span> JPG, PNG, WebP, GIF <span className="mx-1">•</span>
                <span className="text-emerald-400/70">Audio:</span> MP3, WAV, AAC, FLAC
            </p>

            {/* Drag & Drop Area */}
            <div
                onClick={handleAddFiles}
                className="w-full h-32 bg-surface rounded-2xl border-2 border-dashed border-white/10 hover:border-orange-500/50 hover:bg-white/5 transition-all cursor-pointer flex flex-col items-center justify-center group mb-4"
            >
                <div className="w-16 h-16 bg-orange-500/10 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <svg className="w-8 h-8 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                </div>
                <h3 className="text-lg font-medium text-white mb-1">Drag & Drop Files to Compress</h3>
                <p className="text-gray-500 text-sm">Videos, Images & Audio • Click to browse</p>
            </div>

            {/* Settings Section */}
            <div className="bg-surface border border-white/5 rounded-xl p-4 mb-1 space-y-4 shadow-lg shadow-black/20">
                {/* Row 1: Compression Mode, Resolution, Output Folder */}
                <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col space-y-2 min-w-[160px] flex-1">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Compression Level</label>
                        <select
                            value={settings.quality}
                            onChange={(e) => setSettings(p => ({ ...p, quality: e.target.value }))}
                            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 text-sm font-medium text-white focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none cursor-pointer"
                            style={{ color: 'white' }}
                        >
                            <option value="18">Minimal (Best Quality)</option>
                            <option value="23">Low (High Quality)</option>
                            <option value="28">Balanced (Recommended)</option>
                            <option value="35">High (Smaller File)</option>
                            <option value="42">Maximum (Smallest)</option>
                        </select>
                    </div>

                    <div className="flex flex-col space-y-2 min-w-[140px] flex-1">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Resolution</label>
                        <select
                            value={settings.resolution || 'original'}
                            onChange={(e) => setSettings(p => ({ ...p, resolution: e.target.value }))}
                            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 text-sm font-medium text-white focus:border-orange-500 focus:ring-1 focus:ring-orange-500 outline-none cursor-pointer"
                            style={{ color: 'white' }}
                        >
                            <option value="original">Original</option>
                            <option value="1080p">1080p (Full HD)</option>
                            <option value="720p">720p (HD)</option>
                            <option value="480p">480p (SD)</option>
                        </select>
                    </div>

                    <div className="flex flex-col space-y-2 flex-[2] min-w-[200px]">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Output Folder</label>
                        <div
                            onClick={handleSelectOutputFolder}
                            className="flex items-center w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 cursor-pointer group transition-colors hover:border-orange-500"
                        >
                            <svg className="w-4 h-4 text-orange-500 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>
                            <span className="text-sm font-medium text-gray-300 group-hover:text-white truncate flex-1">{settings.outputDir}</span>
                        </div>
                    </div>
                </div>

                {/* Row 2: Fast Mode + Start Button */}
                <div className="flex items-center gap-4">
                    <div className="flex items-center space-x-3 px-2">
                        <span className={`text-xs font-bold uppercase tracking-wider ${settings.fastMode ? 'text-orange-400' : 'text-gray-500'}`}>Fast Mode</span>
                        <div
                            onClick={() => setSettings(p => ({ ...p, fastMode: !p.fastMode }))}
                            className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-300 ${settings.fastMode ? 'bg-orange-500' : 'bg-gray-700'}`}
                        >
                            <div className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-300 ease-in-out ${settings.fastMode ? 'translate-x-6' : 'translate-x-0'}`}></div>
                        </div>
                    </div>

                    <button
                        onClick={handleStart}
                        disabled={processing || files.length === 0}
                        className="flex-1 h-12 bg-orange-500 hover:bg-orange-400 text-black font-bold rounded-lg shadow-lg shadow-orange-500/20 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                    >
                        {processing ? (
                            <>
                                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                                <span>Compressing...</span>
                            </>
                        ) : (
                            <>
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                                <span>Start Compression</span>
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
            <div className="flex-1 space-y-4 pb-20">
                {files.map((file, i) => {
                    const fileType = getFileType(file.name)
                    return (
                        <div key={i} className="group bg-surface hover:bg-white/5 border border-white/5 rounded-xl p-4 flex items-center animate-in fade-in duration-300">
                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center mr-4 ${
                                file.status === 'done' ? 'bg-green-500/10 text-green-400' :
                                file.status === 'error' ? 'bg-red-500/10 text-red-400' :
                                'bg-orange-500/10 text-orange-500'
                            }`}>
                                {file.status === 'done' ? (
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                                ) : file.status === 'error' ? (
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                ) : fileType === 'video' ? (
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                                ) : fileType === 'image' ? (
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                                ) : fileType === 'audio' ? (
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" /></svg>
                                ) : (
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                                )}
                            </div>
                            <div className="flex-1 min-w-0">
                                <h4 className="font-medium text-white truncate">{file.name}</h4>
                                <p className={`text-xs ${
                                    file.status === 'error' ? 'text-red-400' :
                                    file.status === 'done' ? 'text-green-400' :
                                    'text-gray-500'
                                }`}>
                                    <span className="uppercase text-orange-400/70 font-medium">{fileType}</span>
                                    <span className="mx-2">•</span>
                                    {file.status === 'pending' ? 'Ready to compress' :
                                     file.status === 'processing' ? 'Compressing...' :
                                     file.status === 'error' ? `Error: ${file.error || 'Compression failed'}` :
                                     'Completed'}
                                </p>
                            </div>

                            {file.status === 'pending' && <button onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-gray-600 hover:text-red-400 p-2"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>}
                            {file.status === 'error' && <div className="text-red-400"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></div>}
                            {file.status === 'done' && <div className="text-green-400"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg></div>}
                        </div>
                    )
                })}
                {files.length === 0 && (
                    <div className="py-12 flex flex-col items-center justify-center text-gray-600 space-y-4">
                        <svg className="w-16 h-16 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                        <p className="text-sm">No files added yet</p>
                    </div>
                )}
            </div>

            {/* Processing Bar */}
            {
                showProgress && (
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
                )
            }
        </div >
    )
}
