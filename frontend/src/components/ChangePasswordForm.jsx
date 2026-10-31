import { useCallback, useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { useBeforeUnload, useBlocker, useOutletContext } from 'react-router-dom'
import { PASSWORD_CHANGED_NOTICE, useAuth } from '../contexts/AuthContext.jsx'
import { changeTeacherPassword } from '../services/authService.js'
import { getChangePasswordError, validatePasswordChange } from '../utils/authValidation.js'
import { getAccessToken } from '../utils/tokenStorage.js'
import ConfirmDialog from './ConfirmDialog.jsx'
import FormField from './FormField.jsx'
import FormMessage from './FormMessage.jsx'

const emptyValues = { currentPassword: '', newPassword: '', confirmPassword: '' }
const discardMessage = 'Mật khẩu đang nhập chưa được gửi sẽ bị xóa. Bản nháp đề thi và phiên học sinh vẫn được giữ.'

export default function ChangePasswordForm() {
  const { logout } = useAuth()
  const { setUnsaved } = useOutletContext()
  const [values, setValues] = useState(emptyValues)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = useRef(null)
  const allowLeave = useRef(false)
  const unsafe = busy || Object.values(values).some(Boolean)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => !allowLeave.current && unsafe && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  const blocked = blocker.state === 'blocked'

  useBeforeUnload(useCallback((event) => { if (unsafe && !allowLeave.current) { event.preventDefault(); event.returnValue = '' } }, [unsafe]))
  useEffect(() => { setUnsaved(unsafe ? discardMessage : false); return () => setUnsaved(false) }, [unsafe, setUnsaved])
  useEffect(() => () => request.current?.abort(), [])

  function change(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '' }))
    setError('')
  }

  function submit(event) {
    event.preventDefault()
    if (request.current || confirming) return
    const issues = validatePasswordChange(values)
    setErrors(issues)
    setError('')
    if (!Object.keys(issues).length) setConfirming(true)
  }

  async function confirm() {
    if (request.current) return
    const controller = new AbortController()
    const token = getAccessToken()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      await changeTeacherPassword(values, controller.signal)
      if (controller.signal.aborted || token !== getAccessToken()) return
      allowLeave.current = true
      setValues(emptyValues)
      setUnsaved(false)
      if (blocked) blocker.reset()
      logout(PASSWORD_CHANGED_NOTICE)
    } catch (failure) {
      if (!controller.signal.aborted && token === getAccessToken()) {
        setConfirming(false)
        setError(getChangePasswordError(failure))
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return <section aria-labelledby="change-password-title" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
    <form noValidate onSubmit={submit} className="max-w-lg space-y-5" aria-busy={busy}>
      <FormMessage>{error}</FormMessage>
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <FormField name="currentPassword" label="Mật khẩu hiện tại" type="password" autoComplete="current-password" required value={values.currentPassword} onChange={change} error={errors.currentPassword} />
        <FormField name="newPassword" label="Mật khẩu mới" type="password" autoComplete="new-password" required value={values.newPassword} onChange={change} error={errors.newPassword} hint="Ít nhất 8 ký tự." />
        <FormField name="confirmPassword" label="Xác nhận mật khẩu mới" type="password" autoComplete="new-password" required value={values.confirmPassword} onChange={change} error={errors.confirmPassword} />
      </fieldset>
      <button type="submit" disabled={busy} className="button-primary">{busy && <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />}{busy ? 'Đang đổi mật khẩu…' : 'Đổi mật khẩu'}</button>
    </form>
    <ConfirmDialog open={confirming && !blocked} title="Xác nhận đổi mật khẩu?" confirmLabel="Đổi mật khẩu và đăng xuất" danger={false} busy={busy} onClose={() => setConfirming(false)} onConfirm={confirm}>
      Sau khi lưu thành công, trình duyệt này và các tab giáo viên cùng trình duyệt sẽ đăng xuất. Phòng thi không tự đóng, bài thi và kết quả được giữ nguyên. Phiên ở thiết bị khác vẫn dùng được đến khi hết hạn.
    </ConfirmDialog>
    <ConfirmDialog open={blocked} title="Rời trang đổi mật khẩu?" confirmLabel="Rời trang" busy={busy} onClose={() => blocker.reset()} onConfirm={() => blocker.proceed()}>
      {busy ? 'Yêu cầu đổi mật khẩu đang chạy. Vui lòng đợi kết quả trước khi rời trang.' : discardMessage}
    </ConfirmDialog>
  </section>
}
