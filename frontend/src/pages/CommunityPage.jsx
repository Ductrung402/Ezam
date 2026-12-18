import { useEffect, useState } from 'react'
import { BookOpen, Copy, FileText, Globe, LoaderCircle, Presentation, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import FormMessage from '../components/FormMessage.jsx'
import { cloneCommunityItem, listCommunityItems } from '../services/communityService.js'

const KIND_META = {
  exam: { label: 'Đề thi', icon: FileText, badge: 'bg-brand-50 text-brand-700' },
  lesson_plan: { label: 'Giáo án', icon: BookOpen, badge: 'bg-emerald-50 text-emerald-700' },
  slide: { label: 'Slide bài giảng', icon: Presentation, badge: 'bg-amber-50 text-amber-800' },
}

export default function CommunityPage() {
  const [items, setItems] = useState([])
  const [kind, setKind] = useState('all')
  const [grade, setGrade] = useState('')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cloningId, setCloningId] = useState('')
  const [cloned, setCloned] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    listCommunityItems({ kind, grade: grade || undefined, q: q.trim() || undefined }, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setItems(data) })
      .catch(() => { if (!controller.signal.aborted) setError('Không thể tải kho học liệu cộng đồng.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [kind, grade, q])

  async function handleClone(item) {
    if (cloningId) return
    setCloningId(item.id)
    setError('')
    setCloned(null)
    try {
      const res = await cloneCommunityItem(item.kind, item.id)
      setCloned(res)
    } catch {
      setError('Không thể nhân bản học liệu này. Vui lòng thử lại.')
    } finally {
      setCloningId('')
    }
  }

  function targetLink(res) {
    if (res.kind === 'exam') return `/exams/${encodeURIComponent(res.id)}`
    if (res.kind === 'lesson_plan') return `/materials/lesson-plans/${encodeURIComponent(res.id)}`
    return `/materials/slides/${encodeURIComponent(res.id)}`
  }

  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Chia sẻ học liệu</p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Kho cộng đồng giáo viên</h1>
      <p className="mt-2 text-sm text-slate-500">Khám phá đề thi, giáo án và slide được giáo viên chia sẻ công khai và nhân bản nhanh về kho của bạn.</p>

      {error && <div className="mt-5"><FormMessage>{error}</FormMessage></div>}
      {cloned && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span>Đã nhân bản <strong>{cloned.title}</strong> về kho cá nhân.</span>
          <Link to={targetLink(cloned)} className="font-semibold underline">Mở ngay</Link>
        </div>
      )}

      <div className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_180px_150px]">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input className="input-field !pl-10" placeholder="Tìm theo tiêu đề..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input-field" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Loại học liệu">
          <option value="all">Tất cả loại</option>
          <option value="exam">Đề thi</option>
          <option value="lesson_plan">Giáo án</option>
          <option value="slide">Slide bài giảng</option>
        </select>
        <input className="input-field" placeholder="Khối (VD: 9)" value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Lọc theo khối" />
      </div>

      {loading ? (
        <div className="mt-10 text-center text-sm text-slate-500"><LoaderCircle size={24} className="mx-auto animate-spin text-brand-700" /></div>
      ) : !items.length ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Globe size={36} className="mx-auto text-slate-300" aria-hidden="true" />
          <p className="mt-4 font-medium text-slate-700">Chưa có học liệu công khai nào khớp bộ lọc</p>
          <p className="mt-2 text-sm text-slate-500">Bạn có thể bật &ldquo;Chia sẻ công khai&rdquo; trong trang chi tiết đề thi để đóng góp cho cộng đồng.</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const meta = KIND_META[item.kind] || KIND_META.exam
            const Icon = meta.icon
            return (
              <article key={`${item.kind}-${item.id}`} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.badge}`}>
                      <Icon size={13} aria-hidden="true" />{meta.label}
                    </span>
                    {item.grade && <span className="text-xs font-medium text-slate-500">Khối {item.grade}</span>}
                  </div>
                  <h2 className="mt-3 break-words text-base font-semibold text-slate-900">{item.title}</h2>
                  <p className="mt-2 text-xs text-slate-500">
                    Tác giả: <strong className="text-slate-700">{item.tenGiaoVien}</strong>{item.truong ? ` · ${item.truong}` : ''}
                  </p>
                  {item.itemCount != null && (
                    <p className="mt-1 text-xs text-slate-500">{item.kind === 'exam' ? `${item.itemCount} câu hỏi` : `${item.itemCount} slide`}</p>
                  )}
                </div>
                <button type="button" onClick={() => handleClone(item)} disabled={cloningId === item.id} className="button-secondary mt-5 w-full">
                  {cloningId === item.id ? <LoaderCircle size={15} className="animate-spin" /> : <Copy size={15} aria-hidden="true" />}
                  Nhân bản về kho của tôi
                </button>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
