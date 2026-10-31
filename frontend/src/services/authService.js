import apiClient from './apiClient.js'

function toTeacher(data) {
  return {
    idGv: data.id_gv,
    email: data.email,
    fullName: data.ho_ten,
    school: data.truong,
    province: data.tinh,
  }
}

export async function loginTeacher({ email, password }) {
  const { data } = await apiClient.post(
    '/api/auth/login',
    { email: email.trim(), mat_khau: password },
    { skipAuth: true },
  )
  return data
}

export async function registerTeacher({ email, password, fullName, school, province }) {
  const { data } = await apiClient.post('/api/auth/register', {
    email: email.trim(),
    mat_khau: password,
    ho_ten: fullName.trim(),
    truong: school.trim() || null,
    tinh: province.trim() || null,
  }, { skipAuth: true })
  return toTeacher(data)
}

export async function getCurrentTeacher() {
  const { data } = await apiClient.get('/api/auth/me')
  return toTeacher(data)
}

export async function changeTeacherPassword({ currentPassword, newPassword }, signal) {
  const response = await apiClient.post('/api/auth/change-password', { currentPassword, newPassword }, { signal })
  if (response.status !== 204) throw new Error('Unexpected password change response.')
}

export async function updateTeacherProfile({ fullName, school, province }, signal) {
  const { status, data } = await apiClient.put('/api/auth/me', {
    fullName: fullName.trim(), school: school.trim() || null, province: province.trim() || null,
  }, { signal })
  if (status !== 200 || !data || typeof data.idGv !== 'string' || typeof data.email !== 'string'
    || typeof data.fullName !== 'string' || !data.fullName.trim()
    || !['school', 'province'].every((key) => data[key] === null || typeof data[key] === 'string')) {
    throw new Error('Unexpected profile response.')
  }
  return { idGv: data.idGv, email: data.email, fullName: data.fullName, school: data.school, province: data.province }
}
