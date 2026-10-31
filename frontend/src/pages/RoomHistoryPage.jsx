import { useEffect, useState } from 'react'
import { ArrowRight, History, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import FormMessage from '../components/FormMessage.jsx'
import RoomLoading from '../components/rooms/RoomLoading.jsx'
import { getRoomHistory } from '../services/roomService.js'
import { getRoomError } from '../utils/roomValidation.js'

export default function RoomHistoryPage() {
  const [rooms, setRooms] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    getRoomHistory(controller.signal).then((data) => { if (!controller.signal.aborted) setRooms(data) }).catch((failure) => {
      if (!controller.signal.aborted) setError(getRoomError(failure))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [attempt])

  return (
    <>
      <h1 className="mb-7 flex items-center gap-3 text-3xl font-bold tracking-tight"><History className="shrink-0 text-brand-700" aria-hidden="true" />Lịch sử phòng thi</h1>
      {loading ? <RoomLoading label="Đang tải lịch sử phòng thi" /> : error ? <div className="space-y-4"><FormMessage>{error}</FormMessage><button type="button" className="button-secondary" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={16} aria-hidden="true" />Thử lại</button></div> : rooms.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><h2 className="text-lg font-semibold">Chưa có phòng thi đã đóng.</h2><p className="mt-3 text-sm text-slate-500">Sau khi đóng phòng, bạn có thể xem lại kết quả tại đây.</p><Link className="button-primary mt-5" to="/rooms/create">Tạo phòng thi</Link></div> : <ul className="grid gap-5 lg:grid-cols-2">{rooms.map((room) => <li key={room.idPhongThi} className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="min-w-0 break-words text-lg font-semibold">{room.tenLop}</h2><span className="rounded-lg bg-slate-100 px-3 py-1 font-mono text-sm tracking-wider">{room.maCodePhongThi}</span></div>
        <p className="break-words text-sm text-slate-600">{room.tenDeThi}</p>
        <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-slate-500">Ngày tạo</dt><dd className="mt-1 font-medium">{room.ngayTaoPhong ? room.ngayTaoPhong.split('-').reverse().join('/') : '—'}</dd></div><div><dt className="text-slate-500">Thời gian</dt><dd className="mt-1 font-medium">{room.thoiGianLamBai} phút</dd></div><div><dt className="text-slate-500">Thí sinh</dt><dd className="mt-1 font-medium">{room.tongThiSinh}</dd></div><div><dt className="text-slate-500">Đã nộp</dt><dd className="mt-1 font-medium">{room.soBaiNop}</dd></div></dl>
        <Link to={`/rooms/${encodeURIComponent(room.idPhongThi)}/statistics`} aria-label={`Xem thống kê ${room.tenLop}`} className="button-secondary">Xem thống kê<ArrowRight size={16} aria-hidden="true" /></Link>
      </li>)}</ul>}
    </>
  )
}
