import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useBeforeUnload, useBlocker, useLocation, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Save } from 'lucide-react'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import FormField from '../components/FormField.jsx'
import FormMessage from '../components/FormMessage.jsx'
import GradeSelect from '../components/exams/GradeSelect.jsx'
import LessonPlanEditor from '../components/materials/LessonPlanEditor.jsx'
import SlideDeckViewer from '../components/materials/SlideDeckViewer.jsx'
import { getMaterialError, lessonLibrary, slideLibrary } from '../services/materialLibrary.js'
import { getMaterialContentError } from '../utils/materialValidation.js'
import { libraryReturnTo } from '../utils/libraryFilters.js'

export default function MaterialDetailPage({ isSlide = false }) {
  const { id } = useParams()
  const location = useLocation()
  const { setUnsaved } = useOutletContext()
  const api = isSlide ? slideLibrary : lessonLibrary
  const returnTo = libraryReturnTo(location.state?.returnTo, '/materials', `/materials?tab=${api.tab}`)
  const [values, setValues] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = useRef(null)
  const loadRequest = useRef(null)
  const unsafe = dirty || busy
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsafe && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  useBeforeUnload(useCallback((event) => { if (unsafe) { event.preventDefault(); event.returnValue = '' } }, [unsafe]))
  useEffect(() => { setUnsaved(unsafe); return () => setUnsaved(false) }, [unsafe, setUnsaved])
  const load = useCallback(async () => {
    loadRequest.current?.abort()
    const controller = new AbortController()
    loadRequest.current = controller
    setLoading(true)
    setLoadError('')
    try {
      const record = await api.get(id, controller.signal)
      if (!controller.signal.aborted) setValues(record)
    } catch (failure) {
      if (!controller.signal.aborted) setLoadError(getMaterialError(failure))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [api, id])
  useEffect(() => { load(); return () => { loadRequest.current?.abort(); request.current?.abort() } }, [load])

  function change(fields) {
    setValues((current) => ({ ...current, ...fields }))
    setDirty(true)
    setError('')
    setNotice('')
  }

  async function run(save) {
    if (request.current) return
    const message = getMaterialContentError(values, isSlide)
    if (message) { setError(message); return }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (save) {
        const record = await api.save(id, values, controller.signal)
        if (!controller.signal.aborted) { setValues(record); setDirty(false); setNotice('Đã lưu thay đổi.') }
      } else {
        await api.export(values, controller.signal)
        if (!controller.signal.aborted) setNotice('Đã tải tệp. Các thay đổi chưa lưu chưa được ghi vào kho.')
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(getMaterialError(failure))
    } finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false) }
    }
  }

  return <>
    <Link to={returnTo} className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-brand-700"><ArrowLeft size={16} aria-hidden="true" />Quay lại kho học liệu</Link>
    <h1 className="mb-6 text-3xl font-bold tracking-tight">Chi tiết {api.label}</h1>
    {loading ? <p role="status">Đang tải học liệu…</p> : loadError ? <div className="space-y-4"><FormMessage>{loadError}</FormMessage><button type="button" className="button-secondary" onClick={load}>Thử lại</button></div> : values && <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
      {notice && <FormMessage success>{notice}</FormMessage>}
      <FormMessage>{error}</FormMessage>
      <div className="grid gap-5 sm:grid-cols-[1fr_180px]"><FormField name="material-title" label={`Tiêu đề ${api.label}`} value={values.tieuDe} disabled={busy} onChange={(event) => change({ tieuDe: event.target.value })} /><GradeSelect value={values.khoiLop} disabled={busy} onChange={(khoiLop) => change({ khoiLop })} /></div>
      <div className="flex flex-wrap gap-3"><button type="button" className="button-primary" disabled={busy} onClick={() => run(true)}><Save size={16} aria-hidden="true" />Lưu thay đổi</button><button type="button" className="button-secondary" disabled={busy} onClick={() => run(false)}><Download size={16} aria-hidden="true" />{isSlide ? 'Tải PPTX' : 'Tải DOCX'}</button>{dirty && <p className="self-center text-sm text-amber-700">Có thay đổi chưa lưu.</p>}</div>
      {isSlide ? <SlideDeckViewer deck={values.deck} disabled={busy} onChange={(deck) => change({ deck })} /> : <LessonPlanEditor value={values.noiDungMarkdown} disabled={busy} onChange={(noiDungMarkdown) => change({ noiDungMarkdown })} />}
    </div>}
    <ConfirmDialog open={blocker.state === 'blocked'} title="Rời trang khi chưa lưu?" confirmLabel="Tiếp tục" onClose={() => blocker.reset()} onConfirm={() => blocker.proceed()}>Các thay đổi chưa lưu sẽ bị mất; yêu cầu đang chạy sẽ bị hủy ở trình duyệt.</ConfirmDialog>
  </>
}
