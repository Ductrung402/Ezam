import apiClient from './apiClient.js'
import { normalizeRoomCode } from '../utils/studentValidation.js'

export async function joinStudentRoom(values, signal) {
  const payload = {
    hoVaTen: values.hoVaTen.trim(),
    maCodePhongThi: normalizeRoomCode(values.maCodePhongThi),
  }
  if (values.idTkHs) payload.idTkHs = values.idTkHs
  const { data } = await apiClient.post('/api/rooms/join', payload, { signal, skipAuth: true })
  return data
}
