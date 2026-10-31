import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useBeforeUnload, useBlocker, useOutletContext, useSearchParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, Check, Download, FileQuestion, LoaderCircle, MonitorPlay, RefreshCw, Save, Sparkles } from 'lucide-react'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import FormField from '../components/FormField.jsx'
import FormMessage from '../components/FormMessage.jsx'
import GradeSelect from '../components/exams/GradeSelect.jsx'
import MaterialFileInput from '../components/exams/MaterialFileInput.jsx'
import ExamEditor from '../components/exams/ExamEditor.jsx'
import LessonPlanEditor from '../components/materials/LessonPlanEditor.jsx'
import SlideDeckViewer from '../components/materials/SlideDeckViewer.jsx'
import { useAuth } from '../contexts/AuthContext.jsx'
import { previewAiExam, saveNewExam, updateExam } from '../services/examService.js'
import { exportLessonPlan, generateLessonPlan, saveLessonPlan } from '../services/lessonPlanService.js'
import { exportSlideDeck, generateSlides, saveSlideDeck } from '../services/slideService.js'
import { uploadMaterialFile } from '../services/materialService.js'
import { getExamError, hasDraftErrors, validateAiInput, validateExamDraft } from '../utils/examValidation.js'
import { clearExamDraft, readExamDraft, writeExamDraft } from '../utils/examDraftStorage.js'
import { getMaterialContentError } from '../utils/materialValidation.js'

const types = [
  { key: 'lesson', label: 'Giáo án', icon: BookOpen },
  { key: 'slide', label: 'Slide bài giảng', icon: MonitorPlay },
  { key: 'exam', label: 'Đề trắc nghiệm', icon: FileQuestion },
]
const initialSource = { tieuDe: '', khoiLop: '', rawText: '', numQuestions: '10', numSlides: '10' }
const failureMessage = (error, type, action = 'generate') => type === 'exam' ? getExamError(error, action)
  : typeof error.response?.data?.detail === 'string' ? error.response.data.detail
    : !error.isAxiosError && error.message ? error.message : 'Không thể thực hiện thao tác. Vui lòng thử lại.'

export default function TeacherCreatePage() {
  const { teacher } = useAuth()
  const { setUnsaved } = useOutletContext()
  const [params] = useSearchParams()
  const [source, setSource] = useState(initialSource)
  const [selected, setSelected] = useState(() => [types.some((type) => type.key === params.get('type')) ? params.get('type') : 'lesson'])
  const [batch, setBatch] = useState([])
  const [tab, setTab] = useState('lesson')
  const [editingSource, setEditingSource] = useState(true)
  const [entries, setEntries] = useState({})
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [fileName, setFileName] = useState('')
  const [sourceChanged, setSourceChanged] = useState(false)
  const [confirmation, setConfirmation] = useState(null)
  const requests = useRef(new Map())
  const uploadRequest = useRef(null)
  const resultHeading = useRef(null)
  const ownedDraft = useRef('')
  const approvedDraft = useRef('')
  const generating = Object.values(entries).some((entry) => entry.busy === 'generate')
  const working = Object.values(entries).some((entry) => entry.busy)
  const unsafe = sourceChanged || uploading || Object.values(entries).some((entry) => entry.dirty || entry.busy)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsafe && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  useBeforeUnload(useCallback((event) => { if (unsafe) { event.preventDefault(); event.returnValue = '' } }, [unsafe]))
  useEffect(() => { setUnsaved(unsafe); return () => setUnsaved(false) }, [unsafe, setUnsaved])

  useEffect(() => () => {
    requests.current.forEach((controller) => controller.abort())
    uploadRequest.current?.abort()
  }, [])
  useEffect(() => { if (!editingSource) resultHeading.current?.focus() }, [editingSource])

  function patch(type, values) {
    setEntries((current) => ({ ...current, [type]: { ...current[type], ...values } }))
  }
  function change(name, value) {
    setSource((current) => ({ ...current, [name]: value }))
    setError('')
    setSourceChanged(true)
  }

  function restoreDraft() {
    const values = readExamDraft(teacher.idGv)
    if (!values || working || uploading) return
    const action = () => {
      const input = { ...initialSource, tieuDe: values.tenDeThi, khoiLop: values.khoi, rawText: values.noiDungTaiLieu || '', numQuestions: String(values.cauHoiList.length) }
      setSource(input)
      setSelected(['exam'])
      setBatch(['exam'])
      setTab('exam')
      setEntries({ exam: { values, source: input, id: null, dirty: true } })
      setEditingSource(false)
      setSourceChanged(false)
      setError('')
      ownedDraft.current = JSON.stringify(values)
    }
    if (unsafe) setConfirmation({ title: 'Tiếp tục bản nháp đề thi?', text: 'Nội dung đang nhập hoặc kết quả chưa lưu sẽ được thay bằng bản nháp đề thi của tài khoản hiện tại.', action })
    else action()
  }

  async function upload(file) {
    if (!file || uploadRequest.current) return
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) { setError('Chỉ hỗ trợ tệp PDF, DOCX và TXT.'); return }
    if (file.size > 10 * 1024 * 1024) { setError('Tệp quá lớn. Vui lòng chọn tệp tối đa 10 MB.'); return }
    const controller = new AbortController()
    uploadRequest.current = controller
    setUploading(true)
    setError('')
    try {
      const material = await uploadMaterialFile(file, controller.signal)
      if (!controller.signal.aborted) {
        setSource((current) => ({ ...current, rawText: material.rawText, tieuDe: current.tieuDe.trim() || file.name.replace(/\.[^.]+$/, '') }))
        setFileName(file.name)
        setSourceChanged(true)
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failureMessage(failure, 'lesson'))
    } finally {
      if (!controller.signal.aborted) { uploadRequest.current = null; setUploading(false) }
    }
  }

  async function generateType(type, input) {
    if (requests.current.has(type)) return
    const controller = new AbortController()
    requests.current.set(type, controller)
    patch(type, { busy: 'generate', error: '', notice: '', source: input })
    try {
      const preview = type === 'exam'
        ? await previewAiExam({ tenDeThi: input.tieuDe, khoi: input.khoiLop, rawText: input.rawText, numQuestions: input.numQuestions }, controller.signal)
        : type === 'slide' ? await generateSlides(input, controller.signal) : await generateLessonPlan(input, controller.signal)
      if (!controller.signal.aborted && requests.current.get(type) === controller) {
        const values = type === 'exam' ? preview : type === 'slide'
          ? { tieuDe: input.tieuDe.trim() || preview.title, khoiLop: input.khoiLop, deck: preview }
          : { tieuDe: input.tieuDe.trim() || 'Giáo án mới', khoiLop: input.khoiLop, noiDungMarkdown: preview.noiDungMarkdown }
        patch(type, { values, id: null, dirty: true })
        if (type === 'exam') { writeExamDraft(teacher.idGv, values); ownedDraft.current = JSON.stringify(values) }
      }
    } catch (failure) {
      if (!controller.signal.aborted && requests.current.get(type) === controller) patch(type, { error: failureMessage(failure, type) })
    } finally {
      if (!controller.signal.aborted && requests.current.get(type) === controller) { requests.current.delete(type); patch(type, { busy: '' }) }
    }
  }

  function confirmGeneration(keys, action) {
    const stored = readExamDraft(teacher.idGv)
    const storedText = JSON.stringify(stored)
    const replaceExam = keys.includes('exam') && stored && storedText !== ownedDraft.current && storedText !== approvedDraft.current
    if (replaceExam || keys.some((key) => entries[key]?.dirty)) {
      setConfirmation({ title: replaceExam ? 'Thay bản nháp đề thi đã lưu?' : 'Thay kết quả chưa lưu?', text: replaceExam ? 'Bạn đang có bản nháp đề thi trên trình duyệt. Nếu tạo đề thành công, kết quả mới sẽ thay bản nháp đó. Giáo án và slide đã lưu trong kho không bị ảnh hưởng.' : 'Thao tác này sẽ thay kết quả đang chỉnh sửa của các loại được tạo lại. Hãy lưu hoặc tải nội dung cần giữ trước khi tiếp tục.', action: () => { if (replaceExam) approvedDraft.current = storedText; action() } })
    } else action()
  }

  function generate(event) {
    event.preventDefault()
    if (working || uploading) return
    if (!selected.length) { setError('Vui lòng chọn ít nhất một loại tài liệu.'); return }
    if (!source.rawText.trim()) { setError('Vui lòng nhập tài liệu hoặc tải tệp nguồn.'); return }
    if (selected.includes('exam')) {
      const errors = validateAiInput({ ...source, tenDeThi: source.tieuDe })
      if (Object.keys(errors).length) { setError(Object.values(errors)[0]); return }
    }
    if (selected.includes('slide') && (source.rawText.trim().length < 20 || !Number.isInteger(Number(source.numSlides)) || Number(source.numSlides) < 1 || Number(source.numSlides) > 30)) {
      setError('Tài liệu cần ít nhất 20 ký tự; số slide phải là số nguyên từ 1 đến 30.'); return
    }
    const input = { ...source }
    confirmGeneration(Object.keys(entries).filter((key) => entries[key].dirty).concat(selected), () => {
      setEntries({})
      setBatch([...selected])
      setTab(selected[0])
      setEditingSource(false)
      setSourceChanged(false)
      setError('')
      selected.forEach((type) => { void generateType(type, input) })
    })
  }

  function update(type, values) {
    patch(type, { values, dirty: true, notice: '', validation: {}, error: '' })
    if (type === 'exam' && !entries.exam.id) { writeExamDraft(teacher.idGv, values); ownedDraft.current = JSON.stringify(values) }
  }

  function validContent(type) {
    const values = entries[type].values
    if (type === 'exam') {
      const validation = validateExamDraft(values)
      patch(type, { validation })
      return !hasDraftErrors(validation)
    }
    const message = getMaterialContentError(values, type === 'slide')
    if (message) patch(type, { error: message })
    return !message
  }

  async function save(type) {
    if (requests.current.has(type) || !validContent(type)) return
    const controller = new AbortController()
    requests.current.set(type, controller)
    const entry = entries[type]
    patch(type, { busy: 'save', error: '', notice: '' })
    try {
      const saved = type === 'exam' ? await (entry.id ? updateExam(entry.id, entry.values, controller.signal) : saveNewExam(entry.values, controller.signal))
        : type === 'slide' ? await saveSlideDeck(entry.id, entry.values, controller.signal) : await saveLessonPlan(entry.id, entry.values, controller.signal)
      if (!controller.signal.aborted) {
        patch(type, { id: saved.idDeThi || saved.idSlide || saved.idGiaoAn, dirty: false, notice: 'Đã lưu vào kho.' })
        if (type === 'exam' && JSON.stringify(readExamDraft(teacher.idGv)) === ownedDraft.current) { clearExamDraft(teacher.idGv); ownedDraft.current = '' }
      }
    } catch (failure) {
      if (!controller.signal.aborted) patch(type, { error: failureMessage(failure, type, 'save') })
    } finally {
      if (!controller.signal.aborted) { requests.current.delete(type); patch(type, { busy: '' }) }
    }
  }

  async function exportFile(type) {
    if (requests.current.has(type) || !validContent(type)) return
    const controller = new AbortController()
    requests.current.set(type, controller)
    patch(type, { busy: 'export', error: '', notice: '' })
    try {
      await (type === 'slide' ? exportSlideDeck(entries[type].values, controller.signal) : exportLessonPlan(entries[type].values, controller.signal))
      if (!controller.signal.aborted) patch(type, { notice: 'Đã tải tệp. Nội dung chỉ được lưu vào kho khi bạn chọn lưu.' })
    } catch (failure) {
      if (!controller.signal.aborted) patch(type, { error: failureMessage(failure, type, 'export') })
    } finally {
      if (!controller.signal.aborted) { requests.current.delete(type); patch(type, { busy: '' }) }
    }
  }

  return <div className="min-w-0">
    {editingSource ? <div className="mx-auto max-w-4xl">
      <div className="mb-7"><p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Không gian sáng tạo</p><h1 className="mt-3 font-bold tracking-tight">Tạo mới tài liệu</h1><p className="mt-2 text-sm leading-6 text-slate-500">Từ một tài liệu nguồn, tạo giáo án, slide hoặc đề trắc nghiệm để kiểm duyệt và sử dụng.</p></div>
      {batch.length > 0 && <button type="button" className="button-secondary mb-5" onClick={() => setEditingSource(false)}>Xem kết quả đang tạo</button>}
      {readExamDraft(teacher.idGv) && <p className="mb-5 rounded-xl bg-brand-50 p-4 text-sm text-brand-700">Bạn có bản nháp đề thi trên trình duyệt. <button type="button" className="font-semibold underline" disabled={working || uploading} onClick={restoreDraft}>Tiếp tục bản nháp đề thi</button></p>}
      <form onSubmit={generate} noValidate aria-label="Tạo mới tài liệu" className="space-y-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <FormMessage>{error}</FormMessage>
        <FormField name="create-title" label="Tiêu đề tài liệu" placeholder="Ví dụ: Bài 10 — Chuyển động rơi tự do" value={source.tieuDe} onChange={(event) => change('tieuDe', event.target.value)} disabled={generating || uploading} hint="Bắt buộc khi tạo đề thi. Bạn có thể chỉnh tiêu đề riêng của từng kết quả." />
        <fieldset disabled={working || uploading}>
          <legend className="mb-3 text-sm font-semibold">Loại tài liệu muốn tạo <span className="font-normal text-slate-500">(Có thể chọn nhiều)</span></legend>
          <div className="grid gap-3 sm:grid-cols-3">{types.map(({ key, label, icon: Icon }) => <label key={key} className="relative cursor-pointer">
            <input type="checkbox" className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" checked={selected.includes(key)} onChange={(event) => { setSelected((current) => event.target.checked ? types.map((type) => type.key).filter((item) => item === key || current.includes(item)) : current.filter((item) => item !== key)); setError('') }} />
            <span className="flex min-h-28 flex-col items-center justify-center gap-3 rounded-xl border-2 border-slate-200 bg-white p-4 text-sm font-medium text-slate-600 transition-colors peer-checked:border-brand-700 peer-checked:bg-brand-50 peer-checked:text-brand-700 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-700"><Icon size={27} aria-hidden="true" />{label}</span>
            <span className="pointer-events-none absolute right-3 top-3 flex h-4 w-4 items-center justify-center rounded border border-slate-300 text-transparent peer-checked:border-brand-700 peer-checked:bg-brand-500 peer-checked:text-brand-900"><Check size={12} aria-hidden="true" /></span>
          </label>)}</div>
        </fieldset>
        <div className="grid gap-5 sm:grid-cols-2">
          {selected.length > 0 && <GradeSelect id="create-grade" value={source.khoiLop} onChange={(value) => change('khoiLop', value)} disabled={generating || uploading} />}
          {selected.includes('exam') && <FormField name="create-questions" label="Số câu hỏi" type="number" min="1" max="50" value={source.numQuestions} onChange={(event) => change('numQuestions', event.target.value)} disabled={generating || uploading} hint="Từ 1 đến 50 câu hỏi." />}
          {selected.includes('slide') && <FormField name="create-slides" label="Số slide" type="number" min="1" max="30" value={source.numSlides} onChange={(event) => change('numSlides', event.target.value)} disabled={generating || uploading} hint="Từ 1 đến 30 slide." />}
        </div>
        <div className="space-y-4 border-t border-slate-100 pt-6">
          <div><label htmlFor="create-source" className="mb-2 block text-sm font-semibold">Tài liệu nguồn</label><p id="create-source-hint" className="mb-3 text-xs leading-5 text-slate-500">Dán văn bản hoặc tải tệp lên. Nội dung AI cần được kiểm duyệt trước khi sử dụng.</p><textarea id="create-source" aria-describedby="create-source-hint" rows={7} className="input-field resize-y leading-7" value={source.rawText} onChange={(event) => change('rawText', event.target.value)} disabled={generating || uploading} placeholder="Dán nội dung bài học vào đây…" /></div>
          <MaterialFileInput onFile={upload} fileName={fileName} disabled={generating} isUploading={uploading} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5"><p className="text-xs leading-5 text-slate-500">Mỗi loại được tạo riêng và chỉ lưu khi bạn chọn lưu.</p><button type="submit" className="button-primary w-full sm:w-auto" disabled={working || uploading}><Sparkles size={17} aria-hidden="true" />Bắt đầu tạo bằng AI</button></div>
      </form>
    </div> : <div>
      <button type="button" className="button-secondary mb-5" onClick={() => setEditingSource(true)}><ArrowLeft size={16} aria-hidden="true" />Tài liệu nguồn</button>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-200 p-5 pb-0 sm:px-7"><h1 ref={resultHeading} tabIndex={-1} className="break-words font-bold tracking-tight">{source.tieuDe.trim() || 'Kết quả tạo tài liệu'}</h1><p className="mt-2 text-sm text-slate-500">Kiểm duyệt từng kết quả trước khi lưu hoặc sử dụng.</p>
          <div role="tablist" aria-label="Kết quả tạo tài liệu" onKeyDown={(event) => {
            const keys = types.filter((type) => batch.includes(type.key)).map((type) => type.key)
            const index = keys.indexOf(tab)
            const next = event.key === 'ArrowRight' ? keys[(index + 1) % keys.length] : event.key === 'ArrowLeft' ? keys[(index + keys.length - 1) % keys.length] : event.key === 'Home' ? keys[0] : event.key === 'End' ? keys[keys.length - 1] : null
            if (next) { event.preventDefault(); setTab(next); document.getElementById(`create-tab-${next}`)?.focus() }
          }} className="mt-5 flex gap-1 overflow-x-auto">{types.filter((type) => batch.includes(type.key)).map(({ key, label, icon: Icon }) => <button key={key} type="button" id={`create-tab-${key}`} role="tab" tabIndex={tab === key ? 0 : -1} aria-selected={tab === key} aria-controls={`create-panel-${key}`} onClick={() => setTab(key)} className={`flex shrink-0 items-center gap-2 border-b-[3px] px-3 py-3 text-sm font-semibold sm:px-5 ${tab === key ? 'border-brand-700 bg-brand-50 text-brand-700' : 'border-transparent text-slate-500 hover:bg-slate-50'}`}><Icon size={17} aria-hidden="true" />{label}<span className="text-[10px] font-normal">{entries[key]?.busy === 'generate' ? 'Đang tạo' : entries[key]?.error ? 'Lỗi' : entries[key]?.values ? entries[key].id && !entries[key].dirty ? 'Đã lưu' : 'Sẵn sàng' : ''}</span></button>)}</div>
        </header>
        {types.filter((type) => batch.includes(type.key)).map(({ key, label }) => {
          const entry = entries[key] || {}
          return <section key={key} id={`create-panel-${key}`} role="tabpanel" aria-labelledby={`create-tab-${key}`} hidden={tab !== key} className="min-w-0 p-5 sm:p-7">
            {(entry.busy || entry.values) && <p role="status" className="mb-5 flex items-center gap-3 text-sm leading-6 text-brand-700">{entry.busy && <LoaderCircle size={18} className="shrink-0 animate-spin" aria-hidden="true" />}{entry.busy === 'generate' ? `AI đang tạo ${label.toLocaleLowerCase()}… Các loại khác tiếp tục xử lý độc lập.` : entry.busy ? 'Đang xử lý…' : entry.notice || (entry.id ? entry.dirty ? 'Có thay đổi chưa lưu.' : 'Đã lưu vào kho.' : key === 'exam' ? 'Bản nháp đề thi chưa lưu.' : `Bản xem trước ${key === 'slide' ? 'slide' : 'giáo án'} chưa lưu.`)}</p>}
            <FormMessage>{entry.error}</FormMessage>
            {!entry.busy && <button type="button" className="button-secondary mb-5" onClick={() => confirmGeneration([key], () => generateType(key, entry.source))}><RefreshCw size={16} aria-hidden="true" />{entry.error && !entry.values ? 'Thử lại' : 'Tạo lại'} {label.toLocaleLowerCase()}</button>}
            {entry.values && (key === 'exam'
              ? <ExamEditor draft={entry.values} onChange={(values) => update(key, values)} onSave={() => save(key)} onCancel={() => setEditingSource(true)} saving={Boolean(entry.busy)} errors={entry.validation} isNew={!entry.id} />
              : <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4"><div className="w-full min-w-0 sm:flex-1"><FormField name={`result-title-${key}`} label={`Tiêu đề ${key === 'slide' ? 'slide' : 'giáo án'}`} value={entry.values.tieuDe} onChange={(event) => update(key, { ...entry.values, tieuDe: event.target.value })} disabled={Boolean(entry.busy)} /></div><div className="flex flex-wrap gap-2 sm:pt-7"><button type="button" className="button-secondary" disabled={Boolean(entry.busy)} onClick={() => exportFile(key)}><Download size={16} aria-hidden="true" />{key === 'slide' ? 'Tải PPTX' : 'Tải DOCX'}</button><button type="button" className="button-primary" disabled={Boolean(entry.busy)} onClick={() => save(key)}><Save size={16} aria-hidden="true" />{entry.id ? 'Lưu thay đổi' : `Lưu ${key === 'slide' ? 'slide' : 'giáo án'}`}</button></div></div>
                <GradeSelect id={`result-${key}-grade`} value={entry.values.khoiLop} onChange={(value) => update(key, { ...entry.values, khoiLop: value })} disabled={Boolean(entry.busy)} />
                {key === 'lesson' ? <LessonPlanEditor value={entry.values.noiDungMarkdown} onChange={(value) => update(key, { ...entry.values, noiDungMarkdown: value })} disabled={Boolean(entry.busy)} />
                  : <SlideDeckViewer deck={entry.values.deck} onChange={(deck) => update(key, { ...entry.values, deck })} disabled={Boolean(entry.busy)} />}
              </div>)}
            {entry.id && <Link className="mt-5 inline-block text-sm font-semibold text-brand-700 underline" to={key === 'exam' ? `/exams/${encodeURIComponent(entry.id)}` : `/materials/${key === 'slide' ? 'slides' : 'lesson-plans'}/${encodeURIComponent(entry.id)}`}>{key === 'exam' ? 'Mở đề đã lưu' : 'Mở học liệu đã lưu'}</Link>}
          </section>
        })}
      </div>
    </div>}
    <ConfirmDialog open={Boolean(confirmation) || blocker.state === 'blocked'} title={confirmation?.title || 'Rời trang khi chưa lưu?'} confirmLabel="Tiếp tục" onClose={() => { setConfirmation(null); if (blocker.state === 'blocked') blocker.reset() }} onConfirm={() => { if (confirmation) { const action = confirmation.action; setConfirmation(null); action() } else blocker.proceed() }}>{confirmation?.text || 'Giáo án và slide chưa lưu sẽ bị mất; yêu cầu đang chạy sẽ bị hủy ở trình duyệt. Bản nháp đề thi trên trình duyệt vẫn được giữ theo tài khoản.'}</ConfirmDialog>
  </div>
}
