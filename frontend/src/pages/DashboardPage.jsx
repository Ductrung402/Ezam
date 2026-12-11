import { useEffect, useRef, useState } from 'react'
import { DoorOpen, Globe, GraduationCap, Library, Mail, MapPin, Pencil, School, UserRound, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import FormMessage from '../components/FormMessage.jsx'
import ProfileForm from '../components/ProfileForm.jsx'

export default function DashboardPage() {
  const { teacher } = useAuth()
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const editButton = useRef(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      editButton.current?.focus()
      restoreFocus.current = false
    }
  }, [editing])
  function closeEditor(success) {
    restoreFocus.current = true
    setEditing(false)
    setSaved(success)
  }
  const fields = [
    { label: 'Họ và tên', value: teacher.fullName, icon: UserRound },
    { label: 'Email', value: teacher.email, icon: Mail },
    { label: 'Trường', value: teacher.school || 'Chưa cung cấp', icon: School },
    { label: 'Tỉnh / Thành phố', value: teacher.province || 'Chưa cung cấp', icon: MapPin },
  ]
  const shortcuts = [
    { to: '/rooms/create', title: 'Tạo phòng thi', desc: 'Mở phòng Live có QR, trộn đề hoặc giao bài Tự luyện', icon: DoorOpen },
    { to: '/classrooms', title: 'Quản lý lớp học', desc: 'Tạo lớp cố định và import danh sách học sinh Excel/CSV', icon: UsersRound },
    { to: '/exams', title: 'Kho đề thi', desc: 'Quản lý đề thi AI, chỉnh sửa và xuất file Word (.docx)', icon: Library },
    { to: '/community', title: 'Kho cộng đồng', desc: 'Khám phá và nhân bản đề thi, giáo án, slide công khai', icon: Globe },
  ]
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Xin chào, {teacher.fullName}!</h1>
      <section aria-label="Lối tắt nhanh" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {shortcuts.map(({ to, title, desc, icon: Icon }) => (
          <Link key={to} to={to} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-brand-300 hover:bg-brand-50/40">
            <span className="inline-flex rounded-xl bg-brand-50 p-2.5 text-brand-700 group-hover:bg-brand-100"><Icon size={20} aria-hidden="true" /></span>
            <h2 className="mt-3 text-sm font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">{desc}</p>
          </Link>
        ))}
      </section>
      <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="profile-title">
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-6 py-6 sm:px-8">
          <span className="rounded-xl bg-brand-50 p-3 text-brand-700"><GraduationCap size={24} aria-hidden="true" /></span>
          <div><h2 id="profile-title" className="text-lg font-semibold">Thông tin tài khoản</h2><p className="mt-1 text-sm text-slate-500">Hồ sơ giáo viên của bạn</p></div>
          {!editing && <button ref={editButton} type="button" className="button-secondary sm:ml-auto" onClick={() => { setSaved(false); setEditing(true) }}><Pencil size={16} aria-hidden="true" />Chỉnh sửa</button>}
        </div>
        {saved && <div className="px-6 pt-6 sm:px-8"><FormMessage success>Đã cập nhật thông tin tài khoản.</FormMessage></div>}
        {editing ? <ProfileForm key={teacher.idGv} onClose={closeEditor} /> : (
        <dl className="grid gap-7 p-6 sm:grid-cols-2 sm:p-8">
          {fields.map(({ label, value, icon: Icon }) => (
            <div key={label} className="min-w-0">
              <dt className="flex items-center gap-2 text-xs font-medium text-slate-500"><Icon size={15} aria-hidden="true" /> {label}</dt>
              <dd className="mt-3 break-words text-sm font-medium text-slate-800">{value}</dd>
            </div>
          ))}
        </dl>
        )}
      </section>
    </>
  )
}
