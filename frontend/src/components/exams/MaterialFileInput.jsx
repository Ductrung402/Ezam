import { FileText, FileType, LoaderCircle, Upload } from 'lucide-react'

export default function MaterialFileInput({ onFile, fileName = '', disabled = false, isUploading = false }) {
  const Icon = isUploading ? LoaderCircle : fileName.toLowerCase().endsWith('.pdf') ? FileType : fileName ? FileText : Upload
  return (
    <div onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
      event.preventDefault()
      if (!disabled && !isUploading) onFile(event.dataTransfer.files?.[0])
    }} className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 focus-within:ring-2 focus-within:ring-brand-200">
      <label className="flex cursor-pointer items-center gap-3">
        <Icon size={20} className={`shrink-0 text-brand-700 ${isUploading ? 'animate-spin' : ''}`} aria-hidden="true" />
        <span className="min-w-0"><span className="block text-sm font-semibold text-slate-700">{isUploading ? 'Đang tải và đọc tệp…' : 'Kéo thả hoặc chọn tệp PDF, DOCX, TXT'}</span><span className="mt-1 block break-words text-xs text-slate-500">{fileName || 'PDF có văn bản · DOCX · TXT UTF-8 · tối đa 10 MB'}</span></span>
        <input type="file" accept=".pdf,.docx,.txt" aria-label="Tệp tài liệu (PDF, DOCX, TXT)" disabled={disabled || isUploading} className="sr-only" onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          onFile(file)
        }} />
      </label>
      {isUploading && <p role="status" className="mt-2 text-sm text-slate-600">Đang trích xuất văn bản…</p>}
    </div>
  )
}
