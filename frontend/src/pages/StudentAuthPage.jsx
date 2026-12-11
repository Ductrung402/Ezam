import { useState } from 'react'
import { ArrowLeft, GraduationCap, LoaderCircle, LogIn, UserPlus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import FormMessage from '../components/FormMessage.jsx'
import { loginStudentAccount, registerStudentAccount } from '../services/studentAccountService.js'

export default function StudentAuthPage({ mode = 'login' }) {
  const navigate = useNavigate()
  const isRegister = mode === 'register'
  const [values, setValues] = useState({ email: '', matKhau: '', hoTen: '', lop: '', truong: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (isRegister) {
        await registerStudentAccount(values)
      } else {
        await loginStudentAccount({ email: values.email, matKhau: values.matKhau })
      }
      navigate('/student/dashboard', { replace: true })
    } catch (err) {
      setError(err.response?.data?.detail || 'Không thể xác thực tài khoản học sinh.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <Link to="/join" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} aria-hidden="true" /> Quay lại vào phòng thi</Link>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <span className="inline-flex rounded-xl bg-brand-50 p-3 text-brand-700"><GraduationCap size={24} aria-hidden="true" /></span>
        <h1 className="mt-4 text-2xl font-bold text-slate-900">{isRegister ? 'Đăng ký tài khoản học sinh' : 'Đăng nhập học sinh'}</h1>
        <p className="mt-2 text-sm text-slate-500">Lưu lịch sử làm bài và theo dõi tiến bộ điểm số qua các buổi thi.</p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          {error && <FormMessage>{error}</FormMessage>}
          {isRegister && (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Họ và tên *</label>
                <input className="input-field" value={values.hoTen} onChange={(e) => setValues({ ...values, hoTen: e.target.value })} required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Lớp</label>
                  <input className="input-field" placeholder="VD: 9A1" value={values.lop} onChange={(e) => setValues({ ...values, lop: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Trường</label>
                  <input className="input-field" placeholder="THCS..." value={values.truong} onChange={(e) => setValues({ ...values, truong: e.target.value })} />
                </div>
              </div>
            </>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Email *</label>
            <input type="email" className="input-field" value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} required />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">Mật khẩu *</label>
            <input type="password" minLength={6} className="input-field" value={values.matKhau} onChange={(e) => setValues({ ...values, matKhau: e.target.value })} required />
          </div>
          <button type="submit" disabled={busy} className="button-primary w-full !py-3">
            {busy ? <LoaderCircle size={17} className="animate-spin" /> : isRegister ? <UserPlus size={17} /> : <LogIn size={17} />}
            {isRegister ? 'Tạo tài khoản' : 'Đăng nhập'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-500">
          {isRegister ? (
            <>Đã có tài khoản? <Link to="/student/login" className="font-semibold text-brand-700">Đăng nhập</Link></>
          ) : (
            <>Chưa có tài khoản? <Link to="/student/register" className="font-semibold text-brand-700">Đăng ký ngay</Link></>
          )}
        </p>
      </section>
    </div>
  )
}
