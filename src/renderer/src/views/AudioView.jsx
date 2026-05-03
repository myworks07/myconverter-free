import React, { useState, useEffect } from 'react'
import { ProcessingBar } from '../components/ProcessingBar'
import { AdBanner } from '../components/AdBanner'

export function AudioView() {
    const [files, setFiles] = useState([])
    const [settings, setSettings] = useState({
        format: 'mp3',
        bitrate: '320k',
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
            console.error('Batch conversion error:', error)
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
            <h2 className="text-3xl font-bold mb-4 text-emerald-400">Audio Converter</h2>

            <div
                onClick={handleAddFiles}
                className="w-full h-32 bg-surface rounded-2xl border-2 border-dashed border-white/10 hover:border-emerald-500/50 hover:bg-white/5 transition-all cursor-pointer flex flex-col items-center justify-center group mb-4"
            >
                <div className="w-16 h-16 bg-emerald-500/10 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <svg className="w-8 h-8 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" /></svg>
                </div>
                <h3 className="text-lg font-medium text-white mb-1">Drag & Drop Audio Files</h3>
                <p className="text-gray-500 text-sm">Supports MP3, WAV, AAC, FLAC</p>
            </div>

            {/* Settings Section */}
            <div className="bg-surface border border-white/5 rounded-xl p-4 mb-1 space-y-4 shadow-lg shadow-black/20">
                {/* Row 1: Format, Bitrate, Output Folder */}
                <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col space-y-2 min-w-[140px] flex-1">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Output Format</label>
                        <select
                            value={settings.format}
                            onChange={(e) => setSettings(p => ({ ...p, format: e.target.value }))}
                            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 text-sm font-medium text-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none cursor-pointer"
                            style={{ color: 'white' }}
                        >
                            <option value="mp3">MP3 (Universal)</option>
                            <option value="wav">WAV (Lossless)</option>
                            <option value="aac">AAC (High Quality)</option>
                            <option value="flac">FLAC (Lossless)</option>
                            <option value="ogg">OGG (Vorbis)</option>
                            <option value="m4a">M4A (Apple)</option>
                            <option value="aiff">AIFF (Uncompressed)</option>
                            <option value="wma">WMA (Windows)</option>
                        </select>
                    </div>

                    <div className="flex flex-col space-y-2 min-w-[140px] flex-1">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Bitrate</label>
                        <select
                            value={settings.bitrate}
                            onChange={(e) => setSettings(p => ({ ...p, bitrate: e.target.value }))}
                            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 text-sm font-medium text-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none cursor-pointer"
                            style={{ color: 'white' }}
                        >
                            <option value="320k">320kbps (Best)</option>
                            <option value="256k">256kbps (High)</option>
                            <option value="192k">192kbps (Good)</option>
                            <option value="128k">128kbps (Standard)</option>
                            <option value="96k">96kbps (Radio)</option>
                            <option value="64k">64kbps (Speech)</option>
                        </select>
                    </div>

                    <div className="flex flex-col space-y-2 flex-[2] min-w-[200px]">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Output Folder</label>
                        <div
                            onClick={handleSelectOutputFolder}
                            className="flex items-center w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-2.5 cursor-pointer group transition-colors hover:border-emerald-500"
                        >
                            <svg className="w-4 h-4 text-emerald-500 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>
                            <span className="text-sm font-medium text-gray-300 group-hover:text-white truncate flex-1">{settings.outputDir}</span>
                        </div>
                    </div>
                </div>

                {/* Row 2: Start Batch Button (full width) */}
                <button
                    onClick={handleStart}
                    disabled={processing || files.length === 0}
                    className="w-full h-12 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-lg shadow-lg shadow-emerald-500/20 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                >
                    {processing ? (
                        <>
                            <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                            <span>Converting...</span>
                        </>
                    ) : (
                        <>
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                            <span>Start Batch</span>
                        </>
                    )}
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

            <div className="flex-1 space-y-4 pb-20">
                {files.map((file, i) => (
                    <div key={i} className="group bg-surface hover:bg-white/5 border border-white/5 rounded-xl p-4 flex items-center animate-in fade-in duration-300">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center mr-4 ${
                            file.status === 'done' ? 'bg-green-500/10 text-green-400' :
                            file.status === 'error' ? 'bg-red-500/10 text-red-400' :
                            'bg-emerald-500/10 text-emerald-500'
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
                                {file.status === 'pending' ? 'Pending' :
                                 file.status === 'processing' ? 'Converting...' :
                                 file.status === 'error' ? `Error: ${file.error || 'Conversion failed'}` :
                                 'Done'}
                            </p>
                        </div>
                        {file.status === 'done' && <div className="text-green-400"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg></div>}
                        {file.status === 'error' && <div className="text-red-400"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></div>}
                        {file.status === 'pending' && <button onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-gray-600 hover:text-red-400 p-2"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>}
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
