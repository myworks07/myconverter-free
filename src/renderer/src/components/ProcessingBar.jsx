import React from 'react'
import { createPortal } from 'react-dom'
import { AdBanner } from './AdBanner'

export function ProcessingBar({ 
    total, 
    current, 
    progress, 
    elapsed = '00:00:00', 
    remaining = '--:--:--', 
    onClose, 
    onStop, 
    batchStatus = null,
    batchStats = { completed: 0, error: 0, cancelled: 0, total: 0 }
}) {
    if (total === 0) return null

    const isFinished = batchStatus === 'completed' || batchStatus === 'cancelled' || batchStatus === 'error'
    const isSuccess = batchStatus === 'completed' && batchStats.error === 0
    const isPartialFailure = batchStatus === 'completed' && batchStats.error > 0
    const isCancelled = batchStatus === 'cancelled'

    let statusIcon = null
    let statusBg = 'bg-primary/20'
    let statusText = 'text-primary'
    let progressBarColor = 'bg-primary'
    let titleText = `Processing ${current} of ${total}`
    let subtitleText = `Time: ${elapsed}${remaining && remaining !== '--:--:--' ? ` / ${remaining}` : ''} • ${Math.round(progress)}%`

    if (isSuccess) {
        statusIcon = <svg className="w-5 h-5 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
        statusBg = 'bg-green-500/20'
        statusText = 'text-green-500'
        progressBarColor = 'bg-green-500'
        titleText = 'All Completed'
        subtitleText = `${batchStats.completed} file(s) processed successfully`
    } else if (isPartialFailure) {
        statusIcon = <svg className="w-5 h-5 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
        statusBg = 'bg-yellow-500/20'
        statusText = 'text-yellow-500'
        progressBarColor = 'bg-yellow-500'
        titleText = 'Completed with Errors'
        subtitleText = `${batchStats.completed} succeeded, ${batchStats.error} failed`
    } else if (isCancelled) {
        statusIcon = <svg className="w-5 h-5 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>
        statusBg = 'bg-orange-500/20'
        statusText = 'text-orange-500'
        progressBarColor = 'bg-orange-500'
        titleText = 'Operation Cancelled'
        subtitleText = `${batchStats.completed} completed, ${batchStats.cancelled} cancelled`
    } else {
        statusIcon = <svg className="w-5 h-5 text-primary animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
    }

    return createPortal(
        <div className="fixed bottom-6 right-6 w-[340px] bg-surface border border-white/10 rounded-xl shadow-2xl p-4 animate-in slide-in-from-bottom-10 fade-in duration-300 z-50">
            {/* Banner Ad - 300x250 */}
            <div className="w-full flex justify-center mb-4">
                <AdBanner
                    adKey="d573dcb3d46df74a397b72f5f7c75931"
                    width={300}
                    height={250}
                />
            </div>

            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center space-x-3">
                    <div className={`p-2 rounded-lg ${statusBg}`}>
                        {statusIcon}
                    </div>
                    <div>
                        <h4 className="font-bold text-white text-sm">{titleText}</h4>
                        <p className="text-xs text-gray-400 font-mono mt-0.5">
                            {subtitleText}
                        </p>
                    </div>
                </div>

                <div className="flex items-center space-x-2">
                    {!isFinished && onStop && (
                        <button onClick={onStop} className="px-3 py-1 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-xs font-bold rounded-lg transition-colors border border-red-500/20">
                            STOP
                        </button>
                    )}
                    {(isFinished || onClose) && (
                        <button onClick={onClose} className={`text-gray-500 hover:text-white transition-colors ${!isFinished ? 'opacity-0 pointer-events-none' : ''}`}>
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                    )}
                </div>
            </div>

            <div className="w-full bg-gray-800 h-1.5 rounded-full overflow-hidden">
                <div
                    className={`h-full transition-all duration-300 ease-out ${progressBarColor}`}
                    style={{ width: `${progress}%` }}
                ></div>
            </div>
        </div>,
        document.body
    )
}
