import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronDown, DoorOpen, Globe, History, KeyRound, Library, LogOut, Menu, Plus, UserRound, UsersRound, X } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import Brand from '../components/Brand.jsx'

export default function TeacherLayout() {
  const { teacher, logout } = useAuth()
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [unsaved, setUnsaved] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const mobileDialog = useRef(null)
  const menuButton = useRef(null)
  const account = useRef(null)
  const accountButton = useRef(null)

  useEffect(() => { setMobileOpen(false); setAccountOpen(false) }, [location.pathname, location.search])
  useEffect(() => {
    const dialog = mobileDialog.current
    if (mobileOpen && !dialog.open) dialog.showModal()
    if (!mobileOpen && dialog.open) dialog.close()
  }, [mobileOpen])
  useEffect(() => {
    if (!accountOpen) return
    function dismiss(event) {
      if (event.type === 'keydown' && event.key === 'Escape') { setAccountOpen(false); accountButton.current?.focus() }
      if (event.type === 'pointerdown' && !account.current?.contains(event.target)) setAccountOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', dismiss) }
  }, [accountOpen])
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    const close = () => { if (media.matches) setMobileOpen(false) }
    media.addEventListener('change', close)
    return () => media.removeEventListener('change', close)
  }, [])
  const navItems = [
    { to: '/exams', label: 'Kho đề thi', icon: Library },
    { to: '/materials', label: 'Kho học liệu', icon: BookOpen },
    { to: '/classrooms', label: 'Lớp học', icon: UsersRound },
    { to: '/community', label: 'Kho cộng đồng', icon: Globe },
    { to: '/rooms/create', label: 'Tạo phòng thi', icon: DoorOpen },
    { to: '/rooms/history', label: 'Lịch sử phòng thi', icon: History },
  ]
  const initials = teacher.fullName.trim().split(/\s+/).slice(-2).map((word) => Array.from(word)[0]).join('').toUpperCase()
  const navigation = <nav aria-label="Điều hướng giáo viên" className="flex min-h-0 flex-1 flex-col px-3 pb-5">
    <Link to="/create" aria-current={location.pathname === '/create' ? 'page' : undefined} className="button-primary mx-2 mb-6 !rounded-full !py-3" onClick={() => setMobileOpen(false)}><Plus size={19} aria-hidden="true" />Tạo mới</Link>
    <div className="space-y-1 overflow-y-auto">
      {navItems.map(({ to, label, icon: Icon }) => <div key={to}>
        {to === '/rooms/create' && <p className="mb-2 mt-6 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Phòng thi</p>}
        <NavLink to={to} onClick={() => setMobileOpen(false)} className={({ isActive }) =>
          `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${isActive || (to === '/rooms/create' && /^\/rooms\/[^/]+\/waiting$/.test(location.pathname)) || (to === '/rooms/history' && /^\/rooms\/[^/]+\/statistics$/.test(location.pathname)) ? 'bg-brand-100/70 text-brand-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}`
        }><Icon size={19} aria-hidden="true" />{label}</NavLink>
      </div>)}
    </div>
    <p className="mt-auto px-3 pt-8 text-xs text-slate-400">Không gian giáo viên Ezam</p>
  </nav>
  return (
    <div className="teacher-ui min-h-screen bg-brand-page text-slate-800">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-4">Chuyển đến nội dung chính</a>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button ref={menuButton} type="button" aria-label="Mở menu giáo viên" aria-haspopup="dialog" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-50 md:hidden"><Menu size={22} aria-hidden="true" /></button>
          <Link to="/dashboard" aria-label="Ezam — Tổng quan" className="inline-flex text-brand-700"><Brand /></Link>
        </div>
        <div ref={account} className="relative">
          <button ref={accountButton} type="button" aria-label="Tài khoản giáo viên" aria-expanded={accountOpen} aria-controls="teacher-account" onClick={() => setAccountOpen(!accountOpen)} className="flex items-center gap-3 rounded-full p-1.5 hover:bg-slate-50">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-brand-100 bg-brand-50 text-xs font-semibold text-brand-700" aria-hidden="true">{initials}</span>
            <span className="hidden max-w-48 truncate text-sm font-medium sm:block">{teacher.fullName}</span><ChevronDown size={15} className="text-slate-400" aria-hidden="true" />
          </button>
          {accountOpen && <div id="teacher-account" className="absolute right-0 mt-3 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
            <div className="mb-1 border-b border-slate-100 px-3 py-3"><p className="truncate text-sm font-semibold">{teacher.fullName}</p><p className="mt-1 truncate text-xs text-slate-500">{teacher.email}</p></div>
            <Link to="/dashboard" onClick={() => setAccountOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm hover:bg-slate-50"><UserRound size={17} aria-hidden="true" />Thông tin cá nhân</Link>
            <Link to="/change-password" onClick={() => setAccountOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm hover:bg-slate-50"><KeyRound size={17} aria-hidden="true" />Đổi mật khẩu</Link>
            <button type="button" onClick={() => { if (unsaved) { setAccountOpen(false); setConfirmLogout(true) } else logout() }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-rose-700 hover:bg-rose-50"><LogOut size={17} aria-hidden="true" />Đăng xuất</button>
          </div>}
        </div>
      </header>
      <aside className="fixed bottom-0 left-0 top-16 hidden w-64 flex-col border-r border-slate-200 bg-white pt-5 md:flex">{navigation}</aside>
      <dialog ref={mobileDialog} aria-label="Menu giáo viên" onKeyDown={(event) => {
        if (event.key !== 'Tab') return
        const items = event.currentTarget.querySelectorAll('button, a[href]')
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
      }} onCancel={(event) => { event.preventDefault(); setMobileOpen(false) }} onClose={() => { setMobileOpen(false); menuButton.current?.focus() }} onClick={(event) => { if (event.target === event.currentTarget) setMobileOpen(false) }} className="teacher-ui fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-transparent p-0 backdrop:bg-slate-900/40">
        <div className="flex h-full w-72 max-w-[85vw] flex-col bg-white pt-4 shadow-xl">
          <div className="mb-5 flex items-center justify-between px-5"><Brand compact /><button type="button" autoFocus aria-label="Đóng menu giáo viên" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 text-slate-500"><X size={21} aria-hidden="true" /></button></div>
          {mobileOpen && navigation}
        </div>
      </dialog>
      <main id="main-content" className="min-w-0 md:ml-64"><div className="mx-auto max-w-[1500px] p-4 py-7 sm:p-7 lg:p-9"><Outlet context={{ setUnsaved }} /></div></main>
      <ConfirmDialog open={confirmLogout} title="Đăng xuất khi chưa lưu?" confirmLabel="Đăng xuất" onClose={() => setConfirmLogout(false)} onConfirm={logout}>{typeof unsaved === 'string' ? unsaved : 'Giáo án và slide chưa lưu sẽ bị mất. Bản nháp đề thi đã lưu trên trình duyệt vẫn được giữ theo tài khoản.'}</ConfirmDialog>
    </div>
  )
}
