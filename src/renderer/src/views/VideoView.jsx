import React, { useState, useEffect } from 'react'
import { ProcessingBar } from '../components/ProcessingBar'
import { AdBanner } from '../components/AdBanner'

export function VideoView() {
    const [files, setFiles] = useState([])
    const [settings, setSettings] = useState({
        format: 'mp4',
        codec: 'h264',
        resolution: '1080p',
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
                        return { ...f, status: statusMap[data.currentItem.status] || f.status }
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
                    return { ...f, status: statusMap[data.status] || f.status }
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

    const handleDrop = (e) => {
        e.preventDefault()
        e.stopPropagation()
    }

    return (
        <div className="p-4 flex flex-col max-w-7xl mx-auto" onDrop={handleDrop} onDragOver={e => e.preventDefault()}>
            <h2 className="text-3xl font-bold mb-4 text-cyan-400">Video Converter</h2>

            <div
                onClick={handleAddFiles}
                className="w-full h-32 bg-surface rounded-2xl border-2 border-dashed border-white/10 hover:border-cyan-500/50 hover:bg-white/5 transition-all cursor-pointer flex flex-col items-center justify-center group mb-4"
            >
                <div className="w-16 h-16 bg-cyan-500/10 rounded-full flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                    <svg className="w-8 h-8 text-cyan-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                </div>
                <h3 className="text-lg font-medium text-white mb-1">Drag & Drop Video Files</h3>
                <p className="text-gray-500 text-sm">or click to browse locally</p>
            </div>

            <div className="bg-surface border border-white/5 rounded-xl p-4 mb-1 space-y-4 shadow-lg shadow-black/20">
                <div className="flex flex-wrap items-center gap-4">
                    <div className="flex flex-col space-y-2 min-w-[120px] flex-1">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Format</label>
                        <div className="relative group">
                            <select
                                value={settings.format}
                                onChange={(e) => setSettings(p => ({ ...p, format: e.target.value }))}
                                className="w-full bg-black/20 hover:bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 pr-10 text-sm font-medium text-white shadow-sm focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none appearance-none transition-all cursor-pointer [&>option]:bg-surface [&>option]:text-white"
                            >
                                <option value="mp4">MP4 (Universal)</option>
                                <option value="mkv">MKV (High Detail)</option>
                                <option value="mov">MOV (Apple)</option>
                                <option value="avi">AVI (Legacy)</option>
                                <option value="webm">WEBM (Web)</option>
                                <option value="wmv">WMV (Windows)</option>
                                <option value="gif">GIF (Animated)</option>
                            </select>
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500 group-hover:text-cyan-500 transition-colors">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col space-y-2 min-w-[120px] flex-1">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Codec</label>
                        <div className="relative group">
                            <select
                                value={settings.codec}
                                onChange={(e) => setSettings(p => ({ ...p, codec: e.target.value }))}
                                className="w-full bg-black/20 hover:bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 pr-10 text-sm font-medium text-white shadow-sm focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none appearance-none transition-all cursor-pointer [&>option]:bg-surface [&>option]:text-white"
                            >
                                <option value="h264">H.264 (Standard)</option>
                                <option value="hevc">H.265 (High Efficiency)</option>
                                <option value="av1">AV1 (Next Gen)</option>
                                <option value="vp9">VP9 (Google)</option>
                                <option value="prores">ProRes (Editing)</option>
                            </select>
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500 group-hover:text-cyan-500 transition-colors">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col space-y-2 min-w-[120px] flex-1">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Resolution</label>
                        <div className="relative group">
                            <select
                                value={settings.resolution}
                                onChange={(e) => setSettings(p => ({ ...p, resolution: e.target.value }))}
                                className="w-full bg-black/20 hover:bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 pr-10 text-sm font-medium text-white shadow-sm focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none appearance-none transition-all cursor-pointer [&>option]:bg-surface [&>option]:text-white"
                            >
                                <option value="original">Original</option>
                                <option value="4k">4K Ultra HD</option>
                                <option value="2k">2K QHD (1440p)</option>
                                <option value="1080p">1080p Full HD</option>
                                <option value="720p">720p HD</option>
                                <option value="480p">480p SD</option>
                            </select>
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-500 group-hover:text-cyan-500 transition-colors">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col space-y-2 flex-[3] min-w-[200px]">
                        <label className="text-xs text-gray-400 font-bold uppercase tracking-wider ml-1">Output Path</label>
                        <div
                            onClick={handleSelectOutputFolder}
                            className="flex items-center w-full bg-black/20 hover:bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 cursor-pointer group transition-colors"
                        >
                            <svg className="w-4 h-4 text-cyan-500 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                            <span className="text-sm font-medium text-gray-400 group-hover:text-gray-200 truncate flex-1">{settings.outputDir}</span>
                        </div>
                    </div>

                    <div className="flex flex-col space-y-2 min-w-[100px] items-center justify-center">
                        <label className="text-[10px] text-gray-400 font-bold uppercase tracking-wider mb-1">Fast Mode</label>
                        <div
                            onClick={() => setSettings(p => ({ ...p, fastMode: !p.fastMode }))}
                            className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-300 ${settings.fastMode ? 'bg-cyan-500' : 'bg-white/10'}`}
                        >
                            <div className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-300 ease-in-out ${settings.fastMode ? 'translate-x-6' : 'translate-x-0'}`}></div>
                        </div>
                    </div>
                </div>

                <button
                    onClick={handleStart}
                    disabled={processing || files.length === 0}
                    className="h-12 w-full bg-cyan-500 hover:bg-cyan-400 text-black font-bold rounded-lg shadow-lg shadow-cyan-500/20 active:scale-[0.99] transition-all text-sm uppercase tracking-wide disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2"
                >
                    {processing ? (
                        <>
                            <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                            <span>Processing...</span>
                        </>
                    ) : (
                        <>
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                            <span>Convert Video</span>
                        </>
                    )}
                </button>
            </div>

            <div className="w-full flex justify-center mb-4">
                <AdBanner
                    adKey="321461afbf5428035e0b859677a0a974"
                    width={468}
                    height={60}
                />
            </div>

            <div className="flex-1 space-y-4 pb-20">
                {files.length === 0 && (
                    <div className="py-12 flex flex-col items-center justify-center text-gray-600 space-y-4">
                        <svg className="w-16 h-16 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                        <p className="text-sm">No files added yet</p>
                    </div>
                )}
                {files.map((file, i) => (
                    <div key={i} className="group bg-surface hover:bg-white/5 border border-white/5 rounded-xl p-4 flex items-center animate-in fade-in duration-300">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center mr-4 ${file.status === 'done' ? 'bg-green-500/10 text-green-400' : 'bg-cyan-500/10 text-cyan-500'}`}>
                            {file.status === 'done' ? (
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                            ) : (
                                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-white truncate">{file.name}</h4>
                            <p className="text-xs text-gray-500 font-mono mt-1">{file.status === 'pending' ? 'Ready to convert' : file.status}</p>
                        </div>

                        {file.status === 'pending' && <button onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} className="text-gray-600 hover:text-red-400 p-2 opacity-0 group-hover:opacity-100 transition-opacity"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>}
                    </div>
                ))}
            </div>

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
