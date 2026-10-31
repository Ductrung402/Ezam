export function validateProfile(values) {
  const errors = {}
  for (const [field, label] of [['fullName', 'Họ và tên'], ['school', 'Trường'], ['province', 'Tỉnh / Thành phố']]) {
    const value = values[field].trim()
    if (Array.from(value).length > 255 || value.includes('\0')) errors[field] = `${label} tối đa 255 ký tự và không chứa ký tự không hợp lệ.`
  }
  if (!values.fullName.trim()) errors.fullName = 'Vui lòng nhập họ và tên.'
  return errors
}

export function getProfileError(error) {
  const status = error.response?.status
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
  if (status === 422) return 'Thông tin tài khoản chưa hợp lệ. Vui lòng kiểm tra lại.'
  if (status >= 500) return 'Máy chủ chưa thể lưu thông tin tài khoản. Vui lòng thử lại sau.'
  return 'Chưa xác nhận được kết quả lưu. Hãy tải lại trang để kiểm tra hoặc thử lưu lại.'
}
