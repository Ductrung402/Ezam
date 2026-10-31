import { ArrowLeft, KeyRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import ChangePasswordForm from '../components/ChangePasswordForm.jsx'
import { useAuth } from '../contexts/AuthContext.jsx'

export default function ChangePasswordPage() {
  const { teacher } = useAuth()
  return <>
    <Link to="/dashboard" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} aria-hidden="true" />Thông tin cá nhân</Link>
    <h1 id="change-password-title" className="flex items-center gap-3 text-3xl font-bold tracking-tight"><KeyRound size={25} className="text-brand-700" aria-hidden="true" />Đổi mật khẩu</h1>
    <ChangePasswordForm key={teacher.idGv} />
  </>
}
