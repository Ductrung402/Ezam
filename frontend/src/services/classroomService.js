import apiClient from './apiClient.js'

export async function listClassrooms(signal) {
  const { data } = await apiClient.get('/api/classrooms', { signal })
  return data
}

export async function createClassroom(payload) {
  const { data } = await apiClient.post('/api/classrooms', {
    tenLop: payload.tenLop.trim(),
    khoiLop: payload.khoiLop?.trim() || null,
    namHoc: payload.namHoc?.trim() || null,
  })
  return data
}

export async function getClassroom(idLop, signal) {
  const { data } = await apiClient.get(`/api/classrooms/${encodeURIComponent(idLop)}`, { signal })
  return data
}

export async function deleteClassroom(idLop) {
  await apiClient.delete(`/api/classrooms/${encodeURIComponent(idLop)}`)
}

export async function addClassroomMember(idLop, payload) {
  const { data } = await apiClient.post(`/api/classrooms/${encodeURIComponent(idLop)}/members`, {
    hoVaTen: payload.hoVaTen.trim(),
    maHocSinh: payload.maHocSinh?.trim() || null,
    email: payload.email?.trim() || null,
  })
  return data
}

export async function deleteClassroomMember(idLop, idTv) {
  await apiClient.delete(`/api/classrooms/${encodeURIComponent(idLop)}/members/${encodeURIComponent(idTv)}`)
}

export async function importClassroomRoster(idLop, file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await apiClient.post(`/api/classrooms/${encodeURIComponent(idLop)}/import`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}
