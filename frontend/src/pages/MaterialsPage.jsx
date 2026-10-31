import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, FileText, Plus, Trash2 } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import FormMessage from '../components/FormMessage.jsx'
import LibraryFilters from '../components/LibraryFilters.jsx'
import { getMaterialError, lessonLibrary, slideLibrary } from '../services/materialLibrary.js'
import { formatExamDate } from '../utils/examValidation.js'
import { gradeLabel, matchesLibraryItem, readLibraryFilters, withLibraryFilters } from '../utils/libraryFilters.js'

export default function MaterialsPage() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const filters = readLibraryFilters(params)
  const isSlide = params.get('tab') === 'slides'
  const api = isSlide ? slideLibrary : lessonLibrary
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [target, setTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const listRequest = useRef(null)
  const request = useRef(null)
  const load = useCallback(async () => {
    listRequest.current?.abort()
    const controller = new AbortController()
    listRequest.current = controller
    setLoading(true)
    setError('')
    try {
      const data = await api.list(controller.signal)
      if (!controller.signal.aborted) setRecords(data)
    } catch (failure) {
      if (!controller.signal.aborted) setError(getMaterialError(failure))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [api])
  useEffect(() => {
    setRecords([])
    setNotice('')
    load()
    return () => { listRequest.current?.abort(); request.current?.abort() }
  }, [load])

  async function exportFile(record) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.export(record, controller.signal)
      if (!controller.signal.aborted) setNotice('Đã tải tệp đã lưu trong kho.')
    } catch (failure) {
      if (!controller.signal.aborted) setError(getMaterialError(failure))
    } finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false) }
    }
  }

  async function remove() {
    if (request.current || !target) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setDeleteError('')
    try {
      await api.delete(target[api.idField], controller.signal)
      if (!controller.signal.aborted) {
        listRequest.current?.abort()
        setLoading(false)
        setRecords((current) => current.filter((record) => record[api.idField] !== target[api.idField]))
        setTarget(null)
        setNotice(`Đã xóa ${api.label}.`)
      }
    } catch (failure) {
      if (!controller.signal.aborted) setDeleteError(getMaterialError(failure))
    } finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false) }
    }
  }

  function switchTab(tab) {
    if (busy) return
    setParams((current) => { const next = new URLSearchParams(current); next.set('tab', tab); return next })
  }

  const matches = records.filter((record) => matchesLibraryItem(record.tieuDe, record.khoiLop, filters))
  return <>
    <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-3xl font-bold tracking-tight">Kho học liệu</h1></div>
      <Link to={`/create?type=${isSlide ? 'slide' : 'lesson'}`} className="button-primary"><Plus size={17} aria-hidden="true" />Tạo mới học liệu</Link>
    </div>
    <div role="tablist" aria-label="Loại học liệu" className="mb-6 flex gap-3" onKeyDown={(event) => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const tab = event.key === 'Home' ? 'lessons' : event.key === 'End' ? 'slides' : isSlide ? 'lessons' : 'slides'
        switchTab(tab)
        document.getElementById(`library-tab-${tab}`)?.focus()
      }
    }}>
      {[['lessons', 'Giáo án'], ['slides', 'Slide']].map(([tab, label]) => <button key={tab} id={`library-tab-${tab}`} type="button" role="tab" aria-selected={api.tab === tab} tabIndex={api.tab === tab ? 0 : -1} aria-controls="material-panel" disabled={busy} className={api.tab === tab ? 'button-primary' : 'button-secondary'} onClick={() => switchTab(tab)}>{label}</button>)}
    </div>
    <LibraryFilters label="Tìm học liệu theo tên" filters={filters} onChange={(changes) => setParams((current) => withLibraryFilters(current, changes), { replace: true })} count={!loading && !error ? matches.length : undefined} total={records.length} />
    <section id="material-panel" role="tabpanel" aria-labelledby={`library-tab-${api.tab}`} className="space-y-5">
      {notice && <FormMessage success>{notice}</FormMessage>}
      {error && <div className="space-y-3"><FormMessage>{error}</FormMessage><button type="button" className="button-secondary" onClick={load}>Thử lại</button></div>}
      {loading ? <p role="status">Đang tải danh sách…</p> : !error && !records.length ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><FileText className="mx-auto text-brand-700" aria-hidden="true" /><p className="mt-4">Chưa có {api.label} đã lưu.</p><Link to={`/create?type=${isSlide ? 'slide' : 'lesson'}`} className="button-primary mt-5">Tạo học liệu đầu tiên</Link></div> : !error && !matches.length ? <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center">Không có học liệu phù hợp.</p> : records.length > 0 && <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{matches.map((record) => <article key={record[api.idField]} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="break-words text-lg font-semibold">{record.tieuDe}</h2>
        <p className="mt-3 text-sm text-slate-500">{gradeLabel(record.khoiLop)}{isSlide && ` · ${record.tongSoSlide} slide`}</p>
        <p className="mb-5 mt-2 text-xs text-slate-500">{formatExamDate(record.ngayTao)}</p>
        <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <Link to={`/materials/${api.path}/${encodeURIComponent(record[api.idField])}`} state={{ returnTo: `/materials${location.search}` }} className="button-secondary" aria-label={`Mở ${api.label} ${record.tieuDe}`}>Xem / Sửa</Link>
          <button type="button" className="button-secondary !px-3" disabled={busy} aria-label={`Tải ${api.label} ${record.tieuDe}`} onClick={() => exportFile(record)}><Download size={16} aria-hidden="true" /></button>
          <button type="button" className="button-secondary !px-3" disabled={busy} aria-label={`Xóa ${api.label} ${record.tieuDe}`} onClick={() => { setTarget(record); setDeleteError('') }}><Trash2 size={16} aria-hidden="true" /></button>
        </div>
      </article>)}</div>}
    </section>
    <ConfirmDialog open={Boolean(target)} title={`Xóa ${api.label}?`} confirmLabel={`Xóa ${api.label}`} busy={busy} error={deleteError} onClose={() => setTarget(null)} onConfirm={remove}>Học liệu “{target?.tieuDe}” sẽ bị xóa. Bạn có muốn tiếp tục?</ConfirmDialog>
  </>
}
