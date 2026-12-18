import { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock3, LoaderCircle, Send, XCircle } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import FormMessage from '../components/FormMessage.jsx'
import { getPracticeExam, submitPracticeExam } from '../services/practiceService.js'
import { getStoredStudentAccount } from '../services/studentAccountService.js'
import { formatCountdown } from '../utils/examRun.js'
import { formatScore } from '../utils/results.js'

export default function StudentPracticePage() {
  const { code } = useParams()
  const account = getStoredStudentAccount()
  const [exam, setExam] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [studentName, setStudentName] = useState(account?.hoTen || '')
  const [answers, setAnswers] = useState({})
  const [secondsLeft, setSecondsLeft] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    getPracticeExam(code, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setExam(data)
          setSecondsLeft(data.thoiGianLamBai * 60)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.response?.data?.detail || 'Không thể tải bài tự luyện.')
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [code])

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0 || result) return
    const timer = window.setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000)
    return () => window.clearInterval(timer)
  }, [secondsLeft, result])

  async function handleSubmit() {
    if (submitting || result || !exam) return
    if (!studentName.trim()) {
      setError('Vui lòng nhập họ và tên trước khi nộp bài.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const res = await submitPracticeExam(code, {
        hoVaTen: studentName.trim(),
        answers,
        idTkHs: account?.idTkHs || null,
      })
      setResult(res)
    } catch (err) {
      setError(err.response?.data?.detail || 'Không thể nộp bài. Vui lòng thử lại.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <Link to={account ? '/student/dashboard' : '/join'} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} />Quay lại</Link>
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500"><LoaderCircle size={24} className="mx-auto animate-spin text-brand-700" /></div>
      ) : error && !exam ? (
        <FormMessage>{error}</FormMessage>
      ) : exam && (
        <>
          <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Chế độ tự luyện · {exam.maCodePhongThi}</p>
              <h1 className="mt-2 text-2xl font-bold text-slate-900">{exam.tenDeThi}</h1>
              <p className="mt-1 text-sm text-slate-500">{exam.tenLop}{exam.hanNop ? ` · Hạn nộp: ${exam.hanNop.replace('T', ' ').slice(0, 16)}` : ''}</p>
            </div>
            {!result && (
              <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-4 py-3 font-mono text-xl font-bold text-brand-700">
                <Clock3 size={20} />{formatCountdown(secondsLeft)}
              </div>
            )}
          </header>

          {error && <FormMessage>{error}</FormMessage>}

          {result ? (
            <section className="space-y-5">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                <p className="text-sm font-semibold text-emerald-700">Đã hoàn thành bài tự luyện</p>
                <p className="mt-2 text-5xl font-bold text-emerald-800">{formatScore(result.diemSo)} / 10</p>
                <p className="mt-2 text-sm text-emerald-700">Đúng {result.soCauDung} / {result.tongSoCau} câu</p>
              </div>
              <div className="space-y-3">
                {result.chiTiet.map((item, idx) => (
                  <div key={item.idCauHoi} className={`rounded-2xl border p-5 ${item.dung ? 'border-emerald-200 bg-white' : 'border-rose-200 bg-rose-50/40'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-900"><span className="text-brand-700">Câu {idx + 1}. </span>{item.noiDung}</p>
                      {item.dung ? <CheckCircle2 size={20} className="shrink-0 text-emerald-600" /> : <XCircle size={20} className="shrink-0 text-rose-600" />}
                    </div>
                    <p className="mt-2 text-sm text-slate-600">
                      Bạn chọn: <strong>{item.dapAnChon || 'Chưa chọn'}</strong> · Đáp án đúng: <strong className="text-emerald-700">{item.dapAnDung}</strong>
                    </p>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Họ và tên học sinh *</label>
                <input className="input-field max-w-md" placeholder="Nhập họ và tên của bạn" value={studentName} onChange={(e) => setStudentName(e.target.value)} required />
              </div>
              <div className="space-y-4">
                {exam.cauHoiList.map((q, index) => (
                  <fieldset key={q.idCauHoi} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-4 font-semibold leading-7"><span className="text-brand-700">Câu {index + 1}. </span>{q.noiDung}</h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {['A', 'B', 'C', 'D'].map((opt) => {
                        const selected = answers[q.idCauHoi] === opt
                        return (
                          <label key={opt} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm ${selected ? 'border-brand-400 bg-brand-50 text-brand-800' : 'border-slate-200 hover:border-brand-300'}`}>
                            <input type="radio" name={`practice-${q.idCauHoi}`} checked={selected} onChange={() => setAnswers((cur) => ({ ...cur, [q.idCauHoi]: opt }))} className="mt-1 accent-brand-700" />
                            <span><strong>{opt}.</strong> {q[`dapAn${opt}`]}</span>
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm text-slate-600">Đã chọn {Object.keys(answers).length}/{exam.cauHoiList.length} câu</p>
                <button type="button" onClick={handleSubmit} disabled={submitting} className="button-primary">
                  {submitting ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}Nộp bài & Xem đáp án
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
