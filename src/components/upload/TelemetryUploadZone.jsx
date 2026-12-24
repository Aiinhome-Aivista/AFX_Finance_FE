import { useState, useRef, useEffect, useCallback } from 'react'
import {
  UploadCloud,
  FileUp,
  Trash2,
  Eye,
  CheckCircle2,
  AlertCircle,
  FileText,
  Database,
  Table,
  ArrowLeft,
  X,
  Sparkles,
  Loader2,
} from 'lucide-react'
import { Spinner, Loading, EmptyState } from '../common/States'
import { files as filesApi } from '../../api'
import { bytes, timeAgo } from '../../lib/format'
import { useToast } from '../../context/ToastContext'
import useWorkspaceAccess from '../../lib/useWorkspaceAccess'

const ALLOWED = ['csv', 'xlsx', 'pdf', 'txt', 'docx', 'sql']
const MAX_MB = 5

export default function TelemetryUploadZone({
  slug,
  initialFiles,
  initialLoading = false,
  onBackToGraph,
  onProceedToGapAnalysis,
  onFileUploaded,
  onProcessingUpdate,
  onBusyChange,
}) {
  const toast = useToast()
  const { readOnly } = useWorkspaceAccess() // published by someone else: view the files, no upload / delete
  const inputRef = useRef(null)
  const [drag, setDrag] = useState(false)
  const [queue, setQueue] = useState([]) // in-flight uploads: { id, name, pct, error }
  const [fileList, setFileList] = useState(initialFiles || [])
  const [loadingFiles, setLoadingFiles] = useState(
    initialLoading || (!initialFiles && initialFiles !== undefined)
  )
  const [settling, setSettling] = useState(0) // uploads finished but the file list has not been refreshed yet (closes the gap before processing starts)
  const [previewFile, setPreviewFile] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  // Keep fileList synced with initialFiles if provided by parent
  useEffect(() => {
    if (Array.isArray(initialFiles)) {
      setFileList(initialFiles)
      setLoadingFiles(false)
    }
  }, [initialFiles])

  // Busy while anything is uploading, waiting to be processed or being processed (or the first file check is running)
  const busy = loadingFiles || settling > 0 || queue.some((q) => !q.error) || fileList.some((f) => f.status === 'uploaded' || f.status === 'processing')
  const pendingCount = fileList.filter((f) => f.status === 'uploaded' || f.status === 'processing').length + queue.filter((q) => !q.error).length
  useEffect(() => { onBusyChange?.(busy) }, [busy, onBusyChange])
  useEffect(() => () => onBusyChange?.(false), [onBusyChange])

  const processedCount = fileList.filter((f) => f.status === 'processed').length

  const getActiveWf = useCallback(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      return sp.get('wf') || (slug ? sessionStorage.getItem(`afx_active_wf_${slug}`) : null)
    } catch {
      return null
    }
  }, [slug])

  // Fetch uploaded files
  const loadFiles = useCallback(async () => {
    try {
      const curWf = getActiveWf()
      const sp = new URLSearchParams(window.location.search)
      const isFresh = sp.get('fresh') === '1' || sessionStorage.getItem('afx_fresh_session') === 'true'
      const res = await filesApi.list(slug, {
        stage: 'business_data',
        fresh: isFresh,
        ...(curWf ? { wf: curWf } : {}),
      })
      setFileList(res.files || [])
    } catch (err) {
      // silently fail if initial fetch
    } finally {
      setLoadingFiles(false)
    }
  }, [slug, getActiveWf])

  useEffect(() => {
    loadFiles()
  }, [loadFiles])

  // Polling while files are processing
  useEffect(() => {
    const hasPending = fileList.some(
      (f) => f.status === 'uploaded' || f.status === 'processing'
    )
    if (!hasPending) return
    const interval = setInterval(loadFiles, 2000)
    return () => clearInterval(interval)
  }, [fileList, loadFiles])

  // Upload handler
  const handleUpload = (incomingFiles) => {
    const filesArray = Array.from(incomingFiles)
    if (filesArray.length === 0) return

    filesArray.forEach(async (file) => {
      const ext = file.name.split('.').pop().toLowerCase()
      const tempId = Math.random().toString(36).slice(2)

      if (!ALLOWED.includes(ext)) {
        return toast.error(
          `${file.name}: Unsupported file type. Allowed: ${ALLOWED.join(', ').toUpperCase()}`
        )
      }
      if (file.size > MAX_MB * 1048576) {
        return toast.error(`${file.name}: Exceeds ${MAX_MB} MB limit.`)
      }
      if (file.size === 0) {
        return toast.error(`${file.name}: The file is empty.`)
      }

      setQueue((q) => [...q, { id: tempId, name: file.name, pct: 0 }])
      onProcessingUpdate?.(file.name, 'start')

      try {
        const curWf = getActiveWf()
        const uploaded = await filesApi.upload(
          slug,
          file,
          (pct) => {
            setQueue((q) =>
              q.map((item) => (item.id === tempId ? { ...item, pct } : item))
            )
          },
          'business_data',
          curWf ? { wf: curWf } : {}
        )

        setSettling((n) => n + 1) // before the queue entry goes away, so there is never a moment with nothing pending
        setQueue((q) => q.filter((item) => item.id !== tempId))
        toast.success(`Uploaded ${file.name}`)
        onFileUploaded?.(uploaded)
        onProcessingUpdate?.(file.name, 'parsing')
        try { await loadFiles() } finally { setSettling((n) => Math.max(0, n - 1)) }
        window.dispatchEvent(new CustomEvent('afx_journey_refresh'))
      } catch (err) {
        setQueue((q) =>
          q.map((item) =>
            item.id === tempId ? { ...item, error: err.message } : item
          )
        )
        toast.error(`${file.name}: ${err.message}`)
      }
    })
  }

  // Delete handler
  const handleDelete = async (fileId, fileName) => {
    try {
      await filesApi.remove(fileId)
      toast.success(`Deleted ${fileName}`)
      loadFiles()
      window.dispatchEvent(new CustomEvent('afx_journey_refresh'))
    } catch (err) {
      toast.error(err.message)
    }
  }

  // Preview file handler
  const openPreview = async (fileId) => {
    setPreviewLoading(true)
    try {
      const res = await filesApi.get(fileId)
      setPreviewFile(res)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setPreviewLoading(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface rounded-2xl border border-line shadow-card">
      {/* Top Bar with Return to Graph Action */}
      <div className="flex items-center justify-between border-b border-line bg-surface2/60 px-4 py-3 select-none">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#10b981]/15 text-[#10b981]">
            <UploadCloud size={16} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-ink">Upload Business Telemetry</h2>
            <p className="text-[11px] text-muted">
              Map real-world enterprise telemetry onto your Knowledge Graph
            </p>
          </div>
        </div>

        {/* <div className="flex items-center gap-2">
          {onBackToGraph && (
            <button
              type="button"
              onClick={onBackToGraph}
              className="btn-ghost btn-sm text-xs flex items-center gap-1.5 cursor-pointer hover:border-[#10b981]"
            >
              <ArrowLeft size={13} />
              <span>View Graph</span>
            </button>
          )}
        </div> */}
      </div>

      {/* Upload & Files Workspace */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 scroll-thin">
        {/* Drag and Drop Dropzone */}
        {/* [GENIE | 2026-12-08 16:30 IST] guide anchor */}
        {readOnly ? (
          <p data-testid="upload-readonly" className="rounded-2xl border border-line bg-surface2/30 p-4 text-center text-xs text-muted">
            This workspace is published and read-only, so files cannot be added or removed. You can still view them below.
          </p>
        ) : (
        <div
          data-genie="upload-zone"
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            handleUpload(e.dataTransfer.files)
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 text-center transition-all ${drag
            ? 'border-[#10b981] bg-[#10b981]/5 scale-[0.99]'
            : 'border-line hover:border-[#10b981]/60 bg-surface2/30'
            }`}
        >
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#10b981]/10 text-[#10b981] mb-2.5">
            <UploadCloud size={24} />
          </div>
          <p className="text-sm font-semibold text-ink">
            Drag & drop your data files here
          </p>
          <p className="mt-1 text-xs text-muted max-w-sm">
            Supported formats: <strong>CSV, XLSX, PDF, TXT, DOCX, SQL</strong> (up to {MAX_MB} MB)
          </p>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="btn bg-[#10b981] text-white font-semibold hover:bg-[#059669] mt-3.5 px-4 py-2 text-xs shadow-sm cursor-pointer transition-all"
          >
            <FileUp size={15} />
            <span>Browse Files</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            accept={ALLOWED.map((e) => `.${e}`).join(',')}
            onChange={(e) => {
              handleUpload(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
        )}

        {busy && !loadingFiles && (
          <div role="status" data-testid="data-processing-loader" className="flex items-center gap-3 rounded-xl border border-[#10b981]/30 bg-[#10b981]/5 p-3 text-xs">
            <Loader2 size={18} className="animate-spin shrink-0 text-[#10b981]" />
            <div>
              <p className="font-semibold text-ink">Processing your data… {pendingCount} file{pendingCount === 1 ? '' : 's'} left</p>
              <p className="text-[11px] text-muted">Next unlocks when every file has finished processing.</p>
            </div>
          </div>
        )}

        {/* Upload Queue (in flight progress) */}
        {queue.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-muted uppercase tracking-wider">
              Uploading ({queue.length})
            </h3>
            <div className="space-y-2">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-line bg-surface p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium truncate max-w-[80%] text-ink">
                      {item.name}
                    </span>
                    {item.error ? (
                      <span className="text-bad font-semibold">Failed</span>
                    ) : (
                      <span className="font-mono text-[#10b981]">{item.pct}%</span>
                    )}
                  </div>
                  {item.error ? (
                    <p className="mt-1 text-xs text-bad">{item.error}</p>
                  ) : (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface2">
                      <div
                        className="h-full bg-[#10b981] transition-all duration-200"
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Uploaded Files Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-muted uppercase tracking-wider flex items-center gap-2">
              <span>Uploaded Documents & Schemas</span>
              {loadingFiles ? (
                <span className="text-[10px] text-muted font-normal lowercase tracking-normal flex items-center gap-1.5">
                  <Loader2 size={11} className="animate-spin text-[#10b981]" /> checking…
                </span>
              ) : (
                <span>({fileList.length})</span>
              )}
            </h3>
            {!loadingFiles && fileList.length > 0 && (
              <span className="text-[11px] text-muted">
                {fileList.filter((f) => f.status === 'processed').length} processed
              </span>
            )}
          </div>

          {loadingFiles ? (
            <div className="rounded-xl border border-line bg-surface p-6 flex flex-col items-center justify-center gap-2 text-xs text-muted shadow-2xs">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <Loader2 size={16} className="animate-spin text-[#10b981]" />
                <span>Checking uploaded documents…</span>
              </div>
              <p className="text-[11px] text-muted">Scanning verified files and schema mappings</p>
            </div>
          ) : fileList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
              No files uploaded yet. Drag and drop financial spreadsheets, ledger dumps, or SQL schemas above.
            </div>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line bg-surface overflow-hidden">
              {fileList.map((file) => {
                const isProcessed = file.status === 'processed'
                const isProcessing = file.status === 'processing'
                const isFailed = file.status === 'failed'

                return (
                  <div
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs hover:bg-surface2/50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-surface2 text-muted font-bold uppercase text-[10px] shrink-0 border border-line">
                        {file.ext}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">
                          {file.name}
                        </p>
                        <p className="text-[11px] text-muted">
                          {bytes(file.size_bytes)} · {timeAgo(file.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isProcessed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-semibold border border-emerald-200">
                          <CheckCircle2 size={11} />
                          <span>Processed</span>
                        </span>
                      )}
                      {isProcessing && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 px-2 py-0.5 text-[10px] font-semibold border border-amber-200">
                          <Spinner size={10} />
                          <span>Parsing...</span>
                        </span>
                      )}
                      {isFailed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 text-red-700 px-2 py-0.5 text-[10px] font-semibold border border-red-200">
                          <AlertCircle size={11} />
                          <span>Failed</span>
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => openPreview(file.id)}
                        className="btn-ghost btn-sm text-[11px] p-1.5 cursor-pointer"
                        title="Preview data content"
                      >
                        <Eye size={13} />
                      </button>

                      {!readOnly && (
                      <button
                        type="button"
                        onClick={() => handleDelete(file.id, file.name)}
                        className="btn-ghost btn-sm text-[11px] p-1.5 cursor-pointer hover:!text-bad hover:!border-bad/40"
                        title="Delete file"
                      >
                        <Trash2 size={13} />
                      </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* File Preview Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3 bg-surface2/50">
              <span className="text-sm font-bold text-ink truncate">
                {previewFile.name}
              </span>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="btn-ghost btn-sm text-xs cursor-pointer"
              >
                <X size={14} /> Close
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 text-xs scroll-thin">
              {previewFile.preview?.type === 'table' && (
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface2 border-b border-line">
                      <tr>
                        {previewFile.preview.columns?.map((col) => (
                          <th key={col} className="p-2 font-semibold text-ink">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {previewFile.preview.rows?.map((row, i) => (
                        <tr key={i}>
                          {row.map((cell, j) => (
                            <td key={j} className="p-2 text-muted truncate max-w-[200px]">
                              {String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {previewFile.preview?.type === 'text' && (
                <pre className="whitespace-pre-wrap rounded-lg bg-surface2 p-3 font-mono text-[11px] text-ink">
                  {previewFile.preview.text}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

