import { useEffect, useState } from 'react'
import { LoaderCircle, Plus, Trash2, Upload, UserPlus, UsersRound } from 'lucide-react'
import FormMessage from '../components/FormMessage.jsx'
import {
  addClassroomMember, createClassroom, deleteClassroom, deleteClassroomMember,
  getClassroom, importClassroomRoster, listClassrooms,
} from '../services/classroomService.js'

export default function ClassroomsPage() {
  const [classrooms, setClassrooms] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [newClass, setNewClass] = useState({ tenLop: '', khoiLop: '', namHoc: '2026-2027' })
  const [newMember, setNewMember] = useState({ hoVaTen: '', maHocSinh: '', email: '' })
  const [busy, setBusy] = useState(false)

  async function refreshList(keepSelection = true) {
    setLoading(true)
    setError('')
    try {
      const data = await listClassrooms()
      setClassrooms(data)
      const nextId = keepSelection && data.some((c) => c.idLop === selectedId) ? selectedId : (data[0]?.idLop || '')
      setSelectedId(nextId)
      if (!nextId) setDetail(null)
    } catch {
      setError('Không thể tải danh sách lớp học.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refreshList(false) }, [])

  useEffect(() => {
    if (!selectedId) { setDetail(null); return }
    const controller = new AbortController()
    getClassroom(selectedId, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setDetail(data) })
      .catch(() => { if (!controller.signal.aborted) setError('Không thể tải danh sách học sinh của lớp.') })
    return () => controller.abort()
  }, [selectedId])

  async function handleCreateClass(event) {
    event.preventDefault()
    if (!newClass.tenLop.trim() || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const created = await createClassroom(newClass)
      setNewClass({ tenLop: '', khoiLop: '', namHoc: '2026-2027' })
      setSelectedId(created.idLop)
      setDetail(created)
      await refreshList(true)
      setNotice(`Đã tạo lớp ${created.tenLop}.`)
    } catch {
      setError('Không thể tạo lớp học mới.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteClass(idLop) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await deleteClassroom(idLop)
      await refreshList(false)
      setNotice('Đã xóa lớp học.')
    } catch {
      setError('Không thể xóa lớp học.')
    } finally {
      setBusy(false)
    }
  }

  async function handleAddMember(event) {
    event.preventDefault()
    if (!selectedId || !newMember.hoVaTen.trim() || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await addClassroomMember(selectedId, newMember)
      setNewMember({ hoVaTen: '', maHocSinh: '', email: '' })
      const updated = await getClassroom(selectedId)
      setDetail(updated)
      await refreshList(true)
      setNotice('Đã thêm học sinh vào lớp.')
    } catch {
      setError('Không thể thêm học sinh.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteMember(idTv) {
    if (!selectedId || busy) return
    setBusy(true)
    try {
      await deleteClassroomMember(selectedId, idTv)
      setDetail(await getClassroom(selectedId))
      await refreshList(true)
    } catch {
      setError('Không thể xóa học sinh khỏi lớp.')
    } finally {
      setBusy(false)
    }
  }

  async function handleImport(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !selectedId || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await importClassroomRoster(selectedId, file)
      setDetail(await getClassroom(selectedId))
      await refreshList(true)
      setNotice(`Đã nhập thành công ${res.importedCount} học sinh từ file ${file.name}.`)
    } catch (err) {
      setError(err.response?.data?.detail || 'Không thể nhập danh sách học sinh từ file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">Quản lý lớp học</p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Lớp học & Danh sách học sinh</h1>
      <p className="mt-2 text-sm text-slate-500">Tạo lớp cố định, nhập nhanh danh sách từ Excel/CSV và dùng lại khi tạo phòng thi.</p>

      {error && <div className="mt-5"><FormMessage>{error}</FormMessage></div>}
      {notice && <div className="mt-5"><FormMessage success>{notice}</FormMessage></div>}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-5">
          <form onSubmit={handleCreateClass} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-800">Tạo lớp học mới</h2>
            <input className="input-field" placeholder="Tên lớp (VD: Lớp 9A1)" value={newClass.tenLop} onChange={(e) => setNewClass({ ...newClass, tenLop: e.target.value })} required />
            <div className="grid grid-cols-2 gap-2.5">
              <input className="input-field" placeholder="Khối (VD: 9)" value={newClass.khoiLop} onChange={(e) => setNewClass({ ...newClass, khoiLop: e.target.value })} />
              <input className="input-field" placeholder="Năm học" value={newClass.namHoc} onChange={(e) => setNewClass({ ...newClass, namHoc: e.target.value })} />
            </div>
            <button type="submit" disabled={busy} className="button-primary w-full"><Plus size={16} aria-hidden="true" />Tạo lớp học</button>
          </form>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Danh sách lớp ({classrooms.length})</h2></div>
            {loading ? <div className="p-6 text-center text-sm text-slate-500"><LoaderCircle size={20} className="mx-auto animate-spin" /></div> : !classrooms.length ? (
              <p className="p-6 text-center text-sm text-slate-500">Chưa có lớp học nào.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {classrooms.map((c) => (
                  <li key={c.idLop} className={`flex items-center justify-between gap-2 px-4 py-3 ${c.idLop === selectedId ? 'bg-brand-50/80' : 'hover:bg-slate-50'}`}>
                    <button type="button" onClick={() => setSelectedId(c.idLop)} className="min-w-0 flex-1 text-left">
                      <p className="truncate text-sm font-semibold text-slate-800">{c.tenLop}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{c.soHocSinh} học sinh{c.khoiLop ? ` · Khối ${c.khoiLop}` : ''}</p>
                    </button>
                    <button type="button" aria-label={`Xóa lớp ${c.tenLop}`} onClick={() => handleDeleteClass(c.idLop)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          {!detail ? (
            <div className="py-12 text-center text-sm text-slate-500"><UsersRound size={36} className="mx-auto mb-3 text-slate-300" />Chọn hoặc tạo một lớp học để quản lý danh sách học sinh.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{detail.tenLop}</h2>
                  <p className="mt-1 text-xs text-slate-500">{detail.soHocSinh} học sinh{detail.khoiLop ? ` · Khối ${detail.khoiLop}` : ''}{detail.namHoc ? ` · Năm học ${detail.namHoc}` : ''}</p>
                </div>
                <label className="button-secondary cursor-pointer">
                  <Upload size={16} aria-hidden="true" />
                  <span>Import Excel / CSV</span>
                  <input type="file" accept=".xlsx,.csv" onChange={handleImport} className="sr-only" disabled={busy} />
                </label>
              </div>

              <form onSubmit={handleAddMember} className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto]">
                <input className="input-field" placeholder="Họ và tên học sinh *" value={newMember.hoVaTen} onChange={(e) => setNewMember({ ...newMember, hoVaTen: e.target.value })} required />
                <input className="input-field" placeholder="Mã HS" value={newMember.maHocSinh} onChange={(e) => setNewMember({ ...newMember, maHocSinh: e.target.value })} />
                <input className="input-field" placeholder="Email (tuỳ chọn)" value={newMember.email} onChange={(e) => setNewMember({ ...newMember, email: e.target.value })} />
                <button type="submit" disabled={busy} className="button-primary"><UserPlus size={16} aria-hidden="true" />Thêm</button>
              </form>

              <p className="mt-3 text-xs text-slate-500">File import (.xlsx / .csv) gồm các cột theo thứ tự: <strong>Họ và tên</strong>, <strong>Mã HS</strong> (tuỳ chọn), <strong>Email</strong> (tuỳ chọn).</p>

              <div className="mt-5 overflow-x-auto">
                {!detail.thanhVienList.length ? (
                  <p className="py-8 text-center text-sm text-slate-500">Lớp chưa có học sinh nào. Hãy thêm thủ công hoặc import từ Excel/CSV.</p>
                ) : (
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-medium">STT</th>
                        <th className="px-4 py-3 font-medium">Họ và tên</th>
                        <th className="px-4 py-3 font-medium">Mã HS</th>
                        <th className="px-4 py-3 font-medium">Email</th>
                        <th className="px-4 py-3 text-right font-medium">Xóa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.thanhVienList.map((m, idx) => (
                        <tr key={m.idTv}>
                          <td className="px-4 py-3 tabular-nums text-slate-400">{idx + 1}</td>
                          <td className="px-4 py-3 font-medium text-slate-800">{m.hoVaTen}</td>
                          <td className="px-4 py-3 text-slate-600">{m.maHocSinh || '—'}</td>
                          <td className="px-4 py-3 text-slate-600">{m.email || '—'}</td>
                          <td className="px-4 py-3 text-right">
                            <button type="button" onClick={() => handleDeleteMember(m.idTv)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label={`Xóa ${m.hoVaTen}`}><Trash2 size={15} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  )
}
