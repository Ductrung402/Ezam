import { useEffect, useState } from 'react'
import { ArrowLeft, CalendarDays, DoorOpen, FileDown, Globe, LoaderCircle, Lock, Pencil } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import FormMessage from '../components/FormMessage.jsx'
import ExamLoading from '../components/exams/ExamLoading.jsx'
import QuestionCard from '../components/exams/QuestionCard.jsx'
import useExamDetail from '../hooks/useExamDetail.js'
import { getPublishStatus, togglePublish } from '../services/communityService.js'
import { exportExamDocx } from '../services/examService.js'
import { formatExamDate } from '../utils/examValidation.js'
import { downloadBlob } from '../utils/fileDownload.js'
import { gradeLabel, libraryReturnTo } from '../utils/libraryFilters.js'

export default function ExamDetailPage() {
  const { examId } = useParams()
  const location = useLocation()
  const returnTo = libraryReturnTo(location.state?.returnTo, '/exams')
  const { exam, loading, error, retry } = useExamDetail(examId)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [togglingPublic, setTogglingPublic] = useState(false)
  useEffect(() => {
    if (!exam?.idDeThi) return
    const controller = new AbortController()
    getPublishStatus('exam', exam.idDeThi, controller.signal)
      .then((res) => { if (!controller.signal.aborted) setIsPublic(Boolean(res?.congKhai)) })
      .catch(() => {})
    return () => controller.abort()
  }, [exam?.idDeThi])
  async function handleTogglePublic() {
    if (togglingPublic || !exam) return
    setTogglingPublic(true)
    setExportError('')
    try {
      const res = await togglePublish('exam', exam.idDeThi, !isPublic)
      setIsPublic(Boolean(res.congKhai))
    } catch {
      setExportError('Không thể cập nhật trạng thái chia sẻ công khai.')
    } finally {
      setTogglingPublic(false)
    }
  }
  async function handleExportDocx() {
    if (exporting || !exam) return
    setExporting(true)
    setExportError('')
    try {
      const blob = await exportExamDocx(exam.idDeThi, true)
      downloadBlob(blob, `${exam.tenDeThi}.docx`)
    } catch {
      setExportError('Không thể xuất đề thi ra Word. Vui lòng thử lại.')
    } finally {
      setExporting(false)
    }
  }
  return (
    <>
      <Link to={returnTo} className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} aria-hidden="true" /> Kho đề thi</Link>
      {location.state?.notice && <div className="mb-5"><FormMessage success>{location.state.notice}</FormMessage></div>}
      {exportError && <div className="mb-5"><FormMessage>{exportError}</FormMessage></div>}
      {loading ? <ExamLoading /> : error ? <div className="space-y-4"><FormMessage>{error}</FormMessage><button type="button" onClick={retry} className="button-secondary">Thử lại</button></div> : exam && (
        <>
          <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Chi tiết đề thi</p><h1 className="mt-3 break-words text-3xl font-bold tracking-tight">{exam.tenDeThi}</h1><div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-500"><span>{gradeLabel(exam.khoi)}</span><span>{exam.cauHoiList.length} câu hỏi</span><span className="inline-flex items-center gap-2"><CalendarDays size={15} aria-hidden="true" />{formatExamDate(exam.ngayTao)}</span></div></div>
            <div className="flex flex-wrap gap-3"><Link to={`/rooms/create?examId=${encodeURIComponent(exam.idDeThi)}`} className="button-primary"><DoorOpen size={16} aria-hidden="true" /> Tạo phòng thi</Link><button type="button" onClick={handleTogglePublic} disabled={togglingPublic} className="button-secondary">{isPublic ? <Globe size={16} className="text-emerald-700" aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />}{isPublic ? 'Đang công khai' : 'Chia sẻ công khai'}</button><button type="button" onClick={handleExportDocx} disabled={exporting || !exam.cauHoiList.length} className="button-secondary">{exporting ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <FileDown size={16} aria-hidden="true" />}Xuất Word (.docx)</button><Link to={`/exams/${encodeURIComponent(exam.idDeThi)}/edit`} state={{ returnTo }} className="button-secondary"><Pencil size={16} aria-hidden="true" /> Chỉnh sửa đề</Link></div>
          </div>
          {exam.noiDungTaiLieu && <details className="mb-6 rounded-xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer text-sm font-semibold text-slate-700">Xem tài liệu nguồn</summary><p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">{exam.noiDungTaiLieu}</p></details>}
          <div className="space-y-5">{exam.cauHoiList.map((question, index) => <QuestionCard key={question.idCauHoi} question={question} index={index} />)}</div>
        </>
      )}
    </>
  )
}
