import { useCallback, useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { useBeforeUnload, useBlocker, useOutletContext } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import { getProfileError, validateProfile } from '../utils/profileValidation.js'
import { getAccessToken } from '../utils/tokenStorage.js'
import ConfirmDialog from './ConfirmDialog.jsx'
import FormField from './FormField.jsx'
import FormMessage from './FormMessage.jsx'

const discardMessage = 'Thông tin tài khoản đang chỉnh sửa chưa được lưu sẽ bị mất.'

export default function ProfileForm({ onClose }) {
  const { teacher, updateProfile } = useAuth()
  const { setUnsaved } = useOutletContext()
  const [initial] = useState(() => ({ fullName: teacher.fullName, school: teacher.school || '', province: teacher.province || '' }))
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(null)
  const dirty = Object.keys(initial).some((key) => values[key] !== initial[key])
  const unsafe = busy || dirty
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsafe && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search))
  const latestBlocker = useRef(blocker)
  latestBlocker.current = blocker

  useBeforeUnload(useCallback((event) => { if (unsafe) { event.preventDefault(); event.returnValue = '' } }, [unsafe]))
  useEffect(() => { setUnsaved(unsafe ? discardMessage : false); return () => setUnsaved(false) }, [unsafe, setUnsaved])
  useEffect(() => () => request.current?.abort(), [])

  function change(event) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '' }))
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (request.current || !dirty) return
    const issues = validateProfile(values)
    setErrors(issues)
    setError('')
    if (Object.keys(issues).length) return
    const controller = new AbortController()
    const token = getAccessToken()
    request.current = controller
    setBusy(true)
    try {
      const updated = await updateProfile(values, controller.signal)
      if (!updated || controller.signal.aborted || token !== getAccessToken()) return
      if (latestBlocker.current.state === 'blocked') latestBlocker.current.reset()
      setUnsaved(false)
      onClose(true)
    } catch (failure) {
      if (!controller.signal.aborted && token === getAccessToken()) setError(getProfileError(failure))
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return <>
    <form noValidate onSubmit={submit} aria-label="Chỉnh sửa thông tin tài khoản" aria-busy={busy} className="space-y-5 p-6 sm:p-8">
      <FormMessage>{error}</FormMessage>
      <fieldset disabled={busy} className="grid min-w-0 gap-5 sm:grid-cols-2">
        <FormField name="fullName" label="Họ và tên" autoComplete="name" required autoFocus value={values.fullName} onChange={change} error={errors.fullName} />
        <FormField name="email" label="Email" type="email" readOnly value={teacher.email} />
        <FormField name="school" label="Trường" autoComplete="organization" value={values.school} onChange={change} error={errors.school} hint="Không bắt buộc." />
        <FormField name="province" label="Tỉnh / Thành phố" autoComplete="address-level1" value={values.province} onChange={change} error={errors.province} hint="Không bắt buộc." />
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button-primary" disabled={busy || !dirty}>{busy && <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />}{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
        <button type="button" className="button-secondary" disabled={busy} onClick={() => onClose(false)}>Hủy</button>
      </div>
    </form>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Rời trang thông tin cá nhân?" confirmLabel="Rời trang" busy={busy} onClose={() => blocker.reset()} onConfirm={() => blocker.proceed()}>
      {busy ? 'Đang lưu thông tin tài khoản. Vui lòng đợi kết quả trước khi rời trang.' : discardMessage}
    </ConfirmDialog>
  </>
}
