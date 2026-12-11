import { useEffect, useState } from 'react'
import { ArrowLeft, Download, FileSpreadsheet, LoaderCircle, RefreshCw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import FormMessage from '../components/FormMessage.jsx'
import RoomLoading from '../components/rooms/RoomLoading.jsx'
import { exportRoomStatisticsXlsx, getRoom, getRoomStatistics } from '../services/roomService.js'
import { downloadBlob } from '../utils/fileDownload.js'
import { formatScore, rankStudents, resultsCsv } from '../utils/results.js'
import { getRoomError } from '../utils/roomValidation.js'

const levelLabels = { yeu: 'Yếu [0, 5)', trungBinh: 'Trung bình [5, 6.5)', kha: 'Khá [6.5, 8)', gioi: 'Giỏi/Xuất sắc [8, 10]' }

export default function RoomStatisticsPage() {
  const { id } = useParams()
  const [data, setData] = useState(null)
  const [room, setRoom] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exportingXlsx, setExportingXlsx] = useState(false)
  const [exportError, setExportError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setData(null)
    setRoom(null)
    Promise.all([getRoom(id, controller.signal), getRoomStatistics(id, controller.signal)]).then(([details, statistics]) => {
      if (!controller.signal.aborted) { setRoom(details); setData(statistics) }
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(getRoomError(failure))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id, attempt])

  const rows = data ? rankStudents(data.students) : []
  const ranges = data ? Object.entries(data.distribution.scoreRanges) : []
  const maxCount = Math.max(1, ...ranges.map(([, count]) => count))
  const indicators = data ? [
    ['total', 'Tổng sĩ số', data.tongThiSinh], ['submitted', 'Đã nộp', data.soBaiHoanThanh],
    ['disconnected', 'Mất kết nối', data.soHocSinhMatKetNoi],
    ['average', 'Điểm trung bình', formatScore(data.soBaiHoanThanh ? data.diemTrungBinh : null)],
    ['max', 'Điểm cao nhất', formatScore(data.soBaiHoanThanh ? data.diemCaoNhat : null)],
    ['min', 'Điểm thấp nhất', formatScore(data.soBaiHoanThanh ? data.diemThapNhat : null)],
  ] : []

  const questionAnalysis = data?.questionAnalysis || []
  async function handleExportXlsx() {
    if (exportingXlsx || !room) return
    setExportingXlsx(true)
    setExportError('')
    try {
      const blob = await exportRoomStatisticsXlsx(id)
      downloadBlob(blob, `bang-diem-${room.maCodePhongThi}.xlsx`)
    } catch {
      setExportError('Không thể xuất file Excel. Vui lòng thử lại.')
    } finally {
      setExportingXlsx(false)
    }
  }

  return (
    <>
      <Link to="/rooms/history" className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-brand-700"><ArrowLeft size={16} aria-hidden="true" />Lịch sử phòng thi</Link>
      <h1 className="text-3xl font-bold tracking-tight">Thống kê phòng thi</h1>
      {loading ? <div className="mt-6"><RoomLoading label="Đang tải thống kê phòng thi" /></div> : error ? <div className="mt-6 space-y-4"><FormMessage>{error}</FormMessage><button type="button" className="button-secondary" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={16} aria-hidden="true" />Thử lại</button></div> : data && room && <div className="mt-6 space-y-6">
        {exportError && <FormMessage>{exportError}</FormMessage>}
        <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="break-words text-lg font-semibold">{room.tenLop}</h2><p className="mt-2 text-sm text-slate-500">Mã phòng: {room.maCodePhongThi}</p></div><div className="flex flex-wrap gap-2.5"><button type="button" className="button-secondary" disabled={!rows.length} onClick={() => downloadBlob(new Blob([resultsCsv(data.students, true)], { type: 'text/csv;charset=utf-8' }), `bang-diem-${room.maCodePhongThi}.csv`)}><Download size={16} aria-hidden="true" />Xuất bảng điểm CSV</button><button type="button" className="button-primary" disabled={!rows.length || exportingXlsx} onClick={handleExportXlsx}>{exportingXlsx ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <FileSpreadsheet size={16} aria-hidden="true" />}Xuất Excel (.xlsx)</button></div></div>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">{indicators.map(([key, label, value]) => <div key={key} className="rounded-2xl border border-slate-200 bg-white p-5"><dt className="text-sm text-slate-500">{label}</dt><dd data-testid={`stat-${key}`} className="mt-3 text-3xl font-bold tabular-nums text-brand-700">{value}</dd></div>)}</dl>
        <section aria-label="Phổ điểm" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><h2 className="text-lg font-semibold">Phổ điểm các bài đã hoàn thành</h2><p className="mt-2 text-xs leading-5 text-slate-500">Các dải lấy cận dưới, không lấy cận trên; dải cuối gồm điểm 10. Bài chưa hoàn thành không được tính điểm 0.</p>
          <svg viewBox="0 0 560 230" role="img" aria-label={`Phổ điểm: ${ranges.map(([label, count]) => `${label}: ${count} bài`).join(', ')}`} className="mt-5 w-full">
            <line x1="25" y1="190" x2="535" y2="190" stroke="#cbd5e1" />
            {ranges.map(([label, count], index) => { const height = 140 * count / maxCount; const x = 45 + index * 102; return <g key={label}><rect x={x} y={190 - height} width="64" height={height} rx="5" className="fill-brand-500 stroke-brand-700" strokeWidth="1.5" /><text x={x + 32} y={180 - height} textAnchor="middle" fontSize="15" className="fill-brand-700">{count}</text><text x={x + 32} y="215" textAnchor="middle" fontSize="14" fill="#475569">{label}</text></g> })}
          </svg>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">{Object.entries(data.distribution.performanceLevels).map(([key, count]) => <div key={key} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><dt>{levelLabels[key] || key}</dt><dd className="font-semibold tabular-nums">{count} bài</dd></div>)}</dl>
          <p className="mt-4 text-xs text-slate-500">Nhóm điểm của bài thi không thay thế đánh giá học lực chính thức.</p>
        </section>
        <section aria-label="Bảng điểm thí sinh" className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><h2 className="p-5 text-lg font-semibold">Bảng điểm thí sinh</h2>{rows.length === 0 ? <p className="px-5 pb-7 text-sm text-slate-500">Chưa có thí sinh tham gia phòng thi.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><caption className="sr-only">Bảng điểm thí sinh</caption><thead className="bg-slate-50 text-slate-600"><tr>{['Hạng', 'Họ và tên', 'Trạng thái', 'Điểm / 10'].map((label) => <th key={label} scope="col" className="px-5 py-3 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map((student) => <tr key={student.idHs}><td className="px-5 py-4 tabular-nums">{student.rank ?? '—'}</td><th scope="row" className="max-w-72 break-words px-5 py-4 font-medium">{student.hoVaTen}</th><td className="px-5 py-4">{student.trangThai === 'HOAN_THANH' ? 'Đã hoàn thành' : student.trangThai === 'MAT_KET_NOI' ? 'Mất kết nối' : 'Chưa hoàn thành'}</td><td className="px-5 py-4 font-semibold tabular-nums">{student.trangThai === 'HOAN_THANH' ? formatScore(student.diemSo) : '—'}</td></tr>)}</tbody></table></div>}</section>
        {questionAnalysis.length > 0 && (
          <section aria-label="Phân tích từng câu hỏi" data-testid="question-analysis" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 p-5">
              <h2 className="text-lg font-semibold">Phân tích theo từng câu hỏi</h2>
              <p className="mt-1 text-xs text-slate-500">Thống kê tỉ lệ trả lời đúng và phân bố lựa chọn A/B/C/D để nhận diện câu hỏi khó.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-medium">Câu</th>
                    <th scope="col" className="px-5 py-3 font-medium">Nội dung</th>
                    <th scope="col" className="px-5 py-3 font-medium">Đáp án</th>
                    <th scope="col" className="px-5 py-3 font-medium">Tỉ lệ đúng</th>
                    <th scope="col" className="px-5 py-3 font-medium">Phân bố (A / B / C / D)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {questionAnalysis.map((item, idx) => {
                    const rate = item.tyLeDung ?? 0
                    const badge = item.soLuotTraLoi === 0 ? 'bg-slate-100 text-slate-600' : rate >= 70 ? 'bg-emerald-100 text-emerald-800' : rate >= 50 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                    return (
                      <tr key={item.idCauHoi}>
                        <td className="px-5 py-4 font-semibold tabular-nums text-slate-500">Câu {idx + 1}</td>
                        <td className="max-w-md break-words px-5 py-4 font-medium text-slate-800">{item.noiDung}</td>
                        <td className="px-5 py-4 font-bold text-brand-700">{item.dapAnDung}</td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${badge}`}>
                            {item.soLuotTraLoi ? `${rate}% (${item.soLuotDung}/${item.soLuotTraLoi})` : 'Chưa có dữ liệu'}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap gap-1.5 text-xs tabular-nums">
                            {['A', 'B', 'C', 'D'].map((opt) => (
                              <span key={opt} className={`rounded-md px-2 py-0.5 font-medium ${opt === item.dapAnDung ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200' : 'bg-slate-100 text-slate-600'}`}>
                                {opt}: {item.phanBoDapAn?.[opt] ?? 0}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>}
    </>
  )
}
