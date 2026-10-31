import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export default function SlideDeckViewer({ deck, onChange, disabled }) {
  const [position, setPosition] = useState(0)
  const [detail, setDetail] = useState('notes')
  if (!deck?.slides?.length) return <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">Sinh bộ slide để xem trước và chỉnh sửa.</p>
  const index = Math.min(position, deck.slides.length - 1)
  const slide = deck.slides[index]

  function update(name, value) {
    onChange({ ...deck, slides: deck.slides.map((item, itemIndex) => itemIndex === index ? { ...item, [name]: value } : item) })
  }

  return (
    <section aria-label="Xem trước slide" className="min-w-0 space-y-4">
      <div data-testid="slide-canvas" className="aspect-video w-full overflow-hidden rounded-2xl bg-brand-900 p-2 text-white shadow-sm sm:p-8">
        <p className="mb-0.5 text-[9px] font-semibold uppercase leading-3 tracking-wider text-brand-500 sm:mb-3 sm:text-xs sm:leading-5">{slide.layoutType.replaceAll('_', ' ')}</p>
        <input aria-label={`Tiêu đề slide ${index + 1}`} className="w-full min-w-0 rounded border border-white/20 bg-transparent px-2 py-0 text-sm font-bold leading-5 outline-none focus:ring-2 focus:ring-brand-500 sm:py-1 sm:text-2xl sm:leading-8" value={slide.title} disabled={disabled} onChange={(event) => update('title', event.target.value)} />
        <ul className={`mt-1 grid gap-0.5 sm:mt-4 sm:gap-3 ${slide.layoutType === 'TWO_COLUMN' ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {slide.bulletPoints.map((point, pointIndex) => <li key={pointIndex} className="flex min-w-0 gap-2"><span className="text-xs leading-4 text-brand-500 sm:text-base sm:leading-6" aria-hidden="true">•</span><textarea rows={1} aria-label={`Ý ${pointIndex + 1} — Slide ${index + 1}`} className="min-w-0 flex-1 resize-none rounded border border-white/20 bg-transparent px-2 text-[11px] leading-4 outline-none focus:ring-2 focus:ring-brand-500 sm:text-base sm:leading-6" value={point} disabled={disabled} onChange={(event) => update('bulletPoints', slide.bulletPoints.map((item, itemIndex) => itemIndex === pointIndex ? event.target.value : item))} /></li>)}
        </ul>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="button-secondary" disabled={disabled || index === 0} onClick={() => setPosition(index - 1)}><ChevronLeft size={16} aria-hidden="true" />Slide trước</button>
        <p aria-live="polite" className="text-sm font-medium">Slide {index + 1} / {deck.slides.length}</p>
        <button type="button" className="button-secondary" disabled={disabled || index === deck.slides.length - 1} onClick={() => setPosition(index + 1)}>Slide sau<ChevronRight size={16} aria-hidden="true" /></button>
      </div>
      <div role="tablist" aria-label="Chi tiết slide" className="flex flex-wrap gap-2">
        <button type="button" role="tab" aria-selected={detail === 'notes'} aria-controls="slide-detail" className={detail === 'notes' ? 'button-primary' : 'button-secondary'} onClick={() => setDetail('notes')}>Lời giảng</button>
        <button type="button" role="tab" aria-selected={detail === 'visual'} aria-controls="slide-detail" className={detail === 'visual' ? 'button-primary' : 'button-secondary'} onClick={() => setDetail('visual')}>Gợi ý hình ảnh</button>
      </div>
      <div id="slide-detail" role="tabpanel" aria-label={detail === 'notes' ? 'Lời giảng' : 'Gợi ý hình ảnh'} className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-700">{(detail === 'notes' ? slide.speakerNotes : slide.visualSuggestion) || 'Chưa có nội dung gợi ý cho slide này.'}</div>
    </section>
  )
}
