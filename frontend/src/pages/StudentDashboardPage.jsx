import { useEffect, useState } from 'react'
import { ArrowRight, BookOpenCheck, LogOut, Trophy } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import FormMessage from '../components/FormMessage.jsx'
import {
  clearStudentAccount, getStoredStudentAccount, getStudentHistory, getStudentToken,
} from '../services/studentAccountService.js'
import { formatScore } from '../utils/results.js'
import { normalizeRoomCode } from '../utils/studentValidation.js'

export default function StudentDashboardPage() {
  const navigate = useNavigate()
  const token = getStudentToken()
  const profile = getStoredStudentAccount()
  const [history, setHistory] = useState(null)
  const [error, setError] = useState('')
  const [practiceCode, setPracticeCode] = useState('')

  useEffect(() => {
    if (!token) return
    getStudentHistory()
      .then(setHistory)
      .catch(() => setError('Không thể tải lịch sử bài thi. Vui lòng đăng nhập lại.'))
  }, [token])

  if (!token || !profile) return <Navigate to="/student/login" replace />

  function handleLogout() {
    clearStudentAccount()
    navigate('/join', { replace: true })
  }

  function openPractice(event) {
    event.preventDefault()
    const code = normalizeRoomCode(practiceCode)
    if (/^[A-Z0-9]{6}$/.test(code)) navigate(`/practice/${code}`)
  }

  const completedItems = (history?.lichSu || []).filter((item) => item.diemSo != null).slice(0, 8).reverse()

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Hồ sơ học sinh</p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">Xin chào, {profile.hoTen}!</h1>
          <p className="mt-1 text-sm text-slate-500">{profile.email}{profile.lop ? ` · Lớp ${profile.lop}` : ''}{profile.truong ? ` · ${profile.truong}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/join" className="button-primary">Vào phòng thi Live <ArrowRight size={16} /></Link>
          <button type="button" onClick={handleLogout} className="button-secondary !text-rose-700"><LogOut size={16} />Đăng xuất</button>
        </div>
      </div>

      {error && <FormMessage>{error}</FormMessage>}

      <form onSubmit={openPractice} className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50/70 p-4">
        <BookOpenCheck size={20} className="text-brand-700" aria-hidden="true" />
        <span className="text-sm font-medium text-slate-700">Làm bài Tự luyện / Bài tập về nhà:</span>
        <input className="input-field !w-40 bg-white font-mono uppercase" maxLength={6} placeholder="Mã 6 ký tự" value={practiceCode} onChange={(e) => setPracticeCode(normalizeRoomCode(e.target.value))} />
        <button type="submit" className="button-primary !py-2">Bắt đầu làm bài</button>
      </form>

      {history && (
        <>
          <dl className="grid grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><dt className="text-xs text-slate-500">Số bài đã hoàn thành</dt><dd className="mt-2 text-3xl font-bold text-brand-700">{history.tongSoBai}</dd></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><dt className="text-xs text-slate-500">Điểm trung bình</dt><dd className="mt-2 text-3xl font-bold text-emerald-700">{history.tongSoBai ? formatScore(history.diemTrungBinh) : '—'}</dd></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><dt className="text-xs text-slate-500">Điểm cao nhất</dt><dd className="mt-2 text-3xl font-bold text-amber-600">{history.tongSoBai ? formatScore(history.diemCaoNhat) : '—'}</dd></div>
          </dl>

          {completedItems.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800"><Trophy size={18} className="text-brand-700" />Biểu đồ tiến bộ gần đây</h2>
              <div className="mt-4 flex h-40 items-end gap-3">
                {completedItems.map((item) => (
                  <div key={item.idKq} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                    <span className="text-xs font-semibold tabular-nums text-brand-700">{formatScore(item.diemSo)}</span>
                    <div className="w-full max-w-[44px] rounded-t-lg border border-brand-700/30 bg-brand-600 transition-all" style={{ height: `${Math.max(10, Math.round((item.diemSo / 10) * 108))}px` }} />
                    <span className="max-w-[70px] truncate text-[11px] text-slate-500" title={item.tenDeThi}>{item.tenDeThi}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-100 p-5 text-base font-semibold">Lịch sử làm bài</h2>
            {!history.lichSu.length ? (
              <p className="p-6 text-sm text-slate-500">Bạn chưa có bài thi nào được lưu.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-5 py-3 font-medium">Đề thi</th>
                      <th className="px-5 py-3 font-medium">Lớp / Mã</th>
                      <th className="px-5 py-3 font-medium">Chế độ</th>
                      <th className="px-5 py-3 font-medium">Ngày</th>
                      <th className="px-5 py-3 font-medium">Điểm / 10</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.lichSu.map((row) => (
                      <tr key={row.idKq}>
                        <td className="px-5 py-3.5 font-medium text-slate-800">{row.tenDeThi}</td>
                        <td className="px-5 py-3.5 text-slate-600">{row.tenLop} · {row.maCodePhongThi}</td>
                        <td className="px-5 py-3.5"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{row.cheDo === 'TU_LUYEN' ? 'Tự luyện' : 'Thi Live'}</span></td>
                        <td className="px-5 py-3.5 text-slate-500">{row.ngayThi || '—'}</td>
                        <td className="px-5 py-3.5 font-bold tabular-nums text-emerald-700">{row.diemSo != null ? formatScore(row.diemSo) : 'Chưa nộp'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
