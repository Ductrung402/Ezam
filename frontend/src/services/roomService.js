import apiClient from './apiClient.js'

export async function createRoom(values, signal) {
  const payload = {
    idDeThi: values.idDeThi,
    tenLop: values.tenLop.trim(),
    thoiGianLamBai: Number(values.thoiGianLamBai),
  }
  if (values.tronCauHoi) payload.tronCauHoi = true
  if (values.daoDapAn) payload.daoDapAn = true
  if (values.canhBaoChuyenTab) payload.canhBaoChuyenTab = true
  if (values.cheDo === 'TU_LUYEN') payload.cheDo = 'TU_LUYEN'
  if (values.hanNop) payload.hanNop = values.hanNop
  if (values.idLop) payload.idLop = values.idLop
  const { data } = await apiClient.post('/api/rooms', payload, { signal })
  return data
}

export async function getRoomSettings(roomId, signal) {
  const { data } = await apiClient.get(`/api/rooms/${encodeURIComponent(roomId)}/settings`, { signal })
  return data
}

export async function updateRoomSettings(roomId, settings, signal) {
  const { data } = await apiClient.put(`/api/rooms/${encodeURIComponent(roomId)}/settings`, {
    tronCauHoi: Boolean(settings.tronCauHoi),
    daoDapAn: Boolean(settings.daoDapAn),
    canhBaoChuyenTab: Boolean(settings.canhBaoChuyenTab),
  }, { signal })
  return data
}

export async function getRoom(roomId, signal) {
  const { data } = await apiClient.get(`/api/rooms/${encodeURIComponent(roomId)}`, { signal })
  return data
}

export async function getRoomHistory(signal) {
  const { data } = await apiClient.get('/api/rooms/history', { signal })
  return data
}

export async function getRoomStatistics(roomId, signal) {
  const { data } = await apiClient.get(`/api/rooms/${encodeURIComponent(roomId)}/statistics`, { signal })
  return data
}

export async function exportRoomStatisticsXlsx(roomId) {
  const { data } = await apiClient.get(`/api/rooms/${encodeURIComponent(roomId)}/statistics/export/xlsx`, { responseType: 'blob' })
  return data
}
