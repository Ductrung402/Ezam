import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Clock3, DoorOpen, LoaderCircle, RefreshCw } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import FormField from '../components/FormField.jsx'
import FormMessage from '../components/FormMessage.jsx'
import RoomLoading from '../components/rooms/RoomLoading.jsx'
import { listExams } from '../services/examService.js'
import { listClassrooms } from '../services/classroomService.js'
import { createRoom } from '../services/roomService.js'
import { getRoomError, validateRoomInput } from '../utils/roomValidation.js'

export default function RoomCreatePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedExamId = searchParams.get('examId') || ''
  const [values, setValues] = useState({ idDeThi: requestedExamId, tenLop: '', thoiGianLamBai: '30', tronCauHoi: false, daoDapAn: false, canhBaoChuyenTab: false, cheDo: 'LIVE', hanNop: '', idLop: '' })
  const [exams, setExams] = useState([])
  const [classrooms, setClassrooms] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [errors, setErrors] = useState({})
  const [creating, setCreating] = useState(false)
  const [version, setVersion] = useState(0)
  const alive = useRef(true)
  const createRequest = useRef(null)
  const submitLock = useRef(false)

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; createRequest.current?.abort() }
  }, [])
  useEffect(() => {
    setValues((current) => ({ ...current, idDeThi: requestedExamId }))
    setErrors({})
  }, [requestedExamId])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError('')
    listExams(controller.signal).then((data) => {
      if (controller.signal.aborted) return
      setExams(data)
      setValues((current) => ({ ...current, idDeThi: data.some((exam) => exam.idDeThi === current.idDeThi && exam.soLuongCauHoi > 0) ? current.idDeThi : '' }))
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadError(getRoomError(error))
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    listClassrooms(controller.signal).then((data) => {
      if (!controller.signal.aborted && Array.isArray(data)) setClassrooms(data)
    }).catch(() => {})
    return () => controller.abort()
  }, [requestedExamId, version])

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
    setError('')
  }
  async function submit(event) {
    event.preventDefault()
    if (submitLock.current) return
    const issues = validateRoomInput(values, exams)
    setErrors(issues)
    if (Object.keys(issues).length) return
    submitLock.current = true
    setCreating(true)
    setError('')
    createRequest.current = new AbortController()
    try {
      const room = await createRoom(values, createRequest.current.signal)
      if (alive.current) navigate(`/rooms/${encodeURIComponent(room.idPhongThi)}/waiting`, { replace: true })
    } catch (error) {
      if (alive.current) setError(getRoomError(error, 'create'))
    } finally {
      submitLock.current = false
      if (alive.current) setCreating(false)
    }
  }
  const selected = exams.find((exam) => exam.idDeThi === values.idDeThi)
  const hasExams = exams.some((exam) => exam.soLuongCauHoi > 0)

  return (
    <>
      <Link to="/exams" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} aria-hidden="true" /> Kho đề thi</Link>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Phòng thi</p>
      <h1 className="mb-7 mt-3 text-3xl font-bold tracking-tight">Khởi tạo phòng thi</h1>
      {loading ? <RoomLoading label="Đang tải kho đề thi" /> : loadError ? (
        <div className="space-y-4"><FormMessage>{loadError}</FormMessage><button type="button" onClick={() => setVersion((value) => value + 1)} className="button-secondary">Thử lại</button></div>
      ) : !hasExams ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center"><DoorOpen size={36} className="mx-auto text-brand-700" aria-hidden="true" /><h2 className="mt-5 text-lg font-semibold">Chưa có đề thi để tạo phòng</h2><p className="mt-3 text-sm leading-6 text-slate-500">Hãy lưu một đề thi có câu hỏi vào kho trước khi tạo phòng.</p><Link to="/create?type=exam" className="button-primary mt-6">Tạo đề thi</Link></section>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
          <form noValidate onSubmit={submit} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-busy={creating}>
            {error && <FormMessage>{error}</FormMessage>}
            <fieldset disabled={creating} className="min-w-0 space-y-6">
              <div>
                <label htmlFor="idDeThi" className="mb-2 block text-sm font-medium text-slate-700">Đề thi</label>
                <select id="idDeThi" className="input-field" value={values.idDeThi} onChange={(event) => update('idDeThi', event.target.value)} aria-invalid={Boolean(errors.idDeThi)} aria-describedby={errors.idDeThi ? 'idDeThi-error' : undefined} required>
                  <option value="">Chọn đề thi từ kho của bạn</option>
                  {exams.map((exam) => <option key={exam.idDeThi} value={exam.idDeThi} disabled={!(exam.soLuongCauHoi > 0)}>{exam.tenDeThi} · {exam.soLuongCauHoi ?? 0} câu{exam.khoi ? ` · Khối ${exam.khoi}` : ''}</option>)}
                </select>
                {errors.idDeThi && <p id="idDeThi-error" className="mt-2 text-xs text-rose-700">{errors.idDeThi}</p>}
              </div>
              {classrooms.length > 0 && (
                <div>
                  <label htmlFor="idLop" className="mb-2 block text-sm font-medium text-slate-700">Chọn nhanh từ lớp học đã lưu (tuỳ chọn)</label>
                  <select id="idLop" className="input-field" value={values.idLop} onChange={(event) => {
                    const selectedClass = classrooms.find((c) => c.idLop === event.target.value)
                    setValues((cur) => ({ ...cur, idLop: event.target.value, tenLop: selectedClass ? selectedClass.tenLop : cur.tenLop }))
                  }}>
                    <option value="">-- Nhập tên lớp thủ công --</option>
                    {classrooms.map((c) => <option key={c.idLop} value={c.idLop}>{c.tenLop} ({c.soHocSinh} HS)</option>)}
                  </select>
                </div>
              )}
              <FormField name="tenLop" label="Tên lớp / nhóm" placeholder="Ví dụ: Lớp 6A" value={values.tenLop} onChange={(event) => update('tenLop', event.target.value)} error={errors.tenLop} required />
              <FormField name="thoiGianLamBai" label="Thời gian làm bài (phút)" type="number" min="1" max="2147483647" step="1" value={values.thoiGianLamBai} onChange={(event) => update('thoiGianLamBai', event.target.value)} error={errors.thoiGianLamBai} required />
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-sm font-medium text-slate-700">Chế độ phòng thi</p>
                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                  <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="cheDo" checked={values.cheDo === 'LIVE'} onChange={() => update('cheDo', 'LIVE')} className="accent-brand-700" /><span>Thi trực tiếp (Live)</span></label>
                  <label className="flex cursor-pointer items-center gap-2"><input type="radio" name="cheDo" checked={values.cheDo === 'TU_LUYEN'} onChange={() => update('cheDo', 'TU_LUYEN')} className="accent-brand-700" /><span>Tự luyện / Bài tập về nhà</span></label>
                </div>
                {values.cheDo === 'TU_LUYEN' && (
                  <div className="mt-3">
                    <label htmlFor="hanNop" className="mb-1.5 block text-xs font-medium text-slate-600">Hạn nộp bài (tuỳ chọn)</label>
                    <input id="hanNop" type="datetime-local" className="input-field max-w-xs bg-white" value={values.hanNop} onChange={(e) => update('hanNop', e.target.value)} />
                    <p className="mt-1.5 text-xs text-slate-500">Học sinh có thể vào làm bài tự do tại đường dẫn <code>/practice/&lt;MÃ_PHÒNG&gt;</code> mà không cần phòng chờ.</p>
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-sm font-medium text-slate-700">Tuỳ chọn phòng thi</p>
                <div className="mt-3 space-y-2.5 text-sm text-slate-700">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="checkbox" checked={values.tronCauHoi} onChange={(event) => update('tronCauHoi', event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-brand-700" />
                    <span>Trộn thứ tự câu hỏi cho từng học sinh</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="checkbox" checked={values.daoDapAn} onChange={(event) => update('daoDapAn', event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-brand-700" />
                    <span>Đảo thứ tự đáp án A/B/C/D</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input type="checkbox" checked={values.canhBaoChuyenTab} onChange={(event) => update('canhBaoChuyenTab', event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-brand-700" />
                    <span>Cảnh báo chuyển tab / rời màn hình làm bài</span>
                  </label>
                </div>
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
              <button type="button" disabled={creating} onClick={() => setVersion((value) => value + 1)} className="text-sm font-medium text-slate-500 hover:text-brand-700 disabled:opacity-50"><RefreshCw size={14} className="mr-1.5 inline" aria-hidden="true" />Tải lại kho đề</button>
              <button type="submit" disabled={creating} className="button-primary">{creating ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> : <DoorOpen size={18} aria-hidden="true" />}{creating ? 'Đang tạo phòng…' : 'Tạo phòng'}</button>
            </div>
            {creating && <p role="status" className="text-sm text-slate-500">Đang khởi tạo phòng thi và cấp mã phòng…</p>}
          </form>
          <aside className="rounded-2xl border border-brand-100 bg-brand-50/70 p-6">
            <Clock3 size={24} className="text-brand-700" aria-hidden="true" /><h2 className="mt-4 font-semibold">Sẵn sàng cho buổi thi</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">Sau khi tạo, bạn sẽ nhận được mã phòng gồm 6 ký tự để chia sẻ với học sinh.</p>
            {selected && <div className="mt-5 border-t border-brand-100 pt-4"><p className="break-words text-sm font-semibold">{selected.tenDeThi}</p><p className="mt-2 text-xs text-slate-500">{selected.soLuongCauHoi} câu hỏi{selected.khoi ? ` · Khối ${selected.khoi}` : ''}</p></div>}
          </aside>
        </div>
      )}
    </>
  )
}
