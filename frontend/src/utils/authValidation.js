function passwordError(password) {
  if (Array.from(password).length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.'
  if (new TextEncoder().encode(password).length > 72 || password.includes('\0')) return 'Mật khẩu quá dài hoặc chứa ký tự không hợp lệ. Vui lòng nhập lại.'
  return ''
}

export function validateAuthForm(values, isRegister = false) {
  const errors = {}
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Vui lòng nhập địa chỉ email hợp lệ.'
  }
  const issue = passwordError(values.password)
  if (issue) errors.password = issue
  if (isRegister && !values.fullName.trim()) errors.fullName = 'Vui lòng nhập họ và tên.'
  return errors
}

export function validatePasswordChange(values) {
  const errors = {}
  for (const field of ['currentPassword', 'newPassword']) {
    const issue = passwordError(values[field])
    if (issue) errors[field] = issue
  }
  if (values.newPassword && values.newPassword === values.currentPassword) errors.newPassword = 'Mật khẩu mới phải khác mật khẩu hiện tại.'
  if (!values.confirmPassword || values.confirmPassword !== values.newPassword) errors.confirmPassword = 'Xác nhận mật khẩu không khớp.'
  return errors
}

export function getChangePasswordError(error) {
  const status = error.response?.status
  if (status === 400 || status === 409) return typeof error.response.data?.detail === 'string' ? error.response.data.detail : 'Không thể đổi mật khẩu. Vui lòng kiểm tra lại.'
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
  if (status === 422) return 'Thông tin đổi mật khẩu chưa hợp lệ. Vui lòng kiểm tra lại.'
  if (status >= 500) return 'Máy chủ chưa thể lưu mật khẩu. Vui lòng thử lại sau.'
  return 'Chưa xác nhận được kết quả đổi mật khẩu. Hãy đăng xuất và đăng nhập lại để kiểm tra trước khi gửi lại.'
}

export function getAuthError(error) {
  if (error.response?.status === 401) return 'Email hoặc mật khẩu không chính xác.'
  if (error.response?.status === 409) return 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.'
  if (error.response?.status === 422) return 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại các trường trong biểu mẫu.'
  if (error.response?.status >= 500) return 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
  if (error.isAxiosError) return 'Không thể kết nối tới máy chủ. Vui lòng kiểm tra kết nối và thử lại.'
  return error.message || 'Đã có lỗi xảy ra. Vui lòng thử lại.'
}
