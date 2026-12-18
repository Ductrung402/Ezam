import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Link2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'

export default function RoomCodePanel({ code }) {
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState('')
  const alive = useRef(true)
  const timer = useRef(null)
  const joinUrl = typeof window !== 'undefined' ? `${window.location.origin}/join?code=${encodeURIComponent(code)}` : `/join?code=${encodeURIComponent(code)}`
  useEffect(() => {
    alive.current = true
    setMessage('')
    setCopied('')
    return () => { alive.current = false; window.clearTimeout(timer.current) }
  }, [code])

  async function copyText(text, kind, okMessage) {
    try {
      await navigator.clipboard.writeText(text)
      if (!alive.current) return
      setCopied(kind)
      setMessage(okMessage)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => { setCopied(''); setMessage('') }, 3000)
    } catch {
      if (alive.current) {
        window.clearTimeout(timer.current)
        setCopied('')
        setMessage('Không thể sao chép tự động. Bạn có thể chọn mã phòng và sao chép thủ công.')
      }
    }
  }

  return (
    <section aria-labelledby="room-code-title" className="rounded-2xl bg-brand-900 px-5 py-8 text-center text-white shadow-sm sm:px-8 sm:py-10">
      <div className="flex flex-col items-center justify-center gap-6 lg:flex-row lg:gap-10">
        <div className="min-w-0 flex-1">
          <h2 id="room-code-title" className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-200">Mã phòng thi</h2>
          <p data-testid="room-code" aria-label={`Mã phòng thi ${code}`} className="my-5 pl-[0.15em] font-mono text-5xl font-bold tracking-[0.15em] sm:my-7 sm:text-7xl">{code}</p>
          <p className="text-sm leading-6 text-brand-100">Chia sẻ mã hoặc quét QR để học sinh tham gia phòng thi.</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={() => copyText(code, 'code', 'Đã sao chép mã phòng.')} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold hover:bg-white/20">
              {copied === 'code' ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}{copied === 'code' ? 'Đã sao chép' : 'Sao chép mã'}
            </button>
            <button type="button" onClick={() => copyText(joinUrl, 'link', 'Đã sao chép đường dẫn vào phòng.')} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold hover:bg-white/20">
              {copied === 'link' ? <Check size={17} aria-hidden="true" /> : <Link2 size={17} aria-hidden="true" />}{copied === 'link' ? 'Đã sao chép link' : 'Sao chép link'}
            </button>
          </div>
          <p role="status" className="mt-3 min-h-5 text-xs leading-5 text-brand-100">{message}</p>
        </div>
        <div className="shrink-0 rounded-2xl bg-white p-3.5 text-slate-800 shadow-md" data-testid="room-qr">
          <QRCodeSVG value={joinUrl} size={136} level="M" includeMargin={false} title={`Mã QR vào phòng ${code}`} />
          <p className="mt-2 text-[11px] font-semibold tracking-wide text-slate-600">Quét để vào phòng</p>
        </div>
      </div>
    </section>
  )
}
