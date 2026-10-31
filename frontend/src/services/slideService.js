import apiClient from './apiClient.js'
import { downloadFile } from '../utils/fileDownload.js'

function toEditableSlide(record) {
  return { ...record, khoiLop: record.khoiLop ?? null, deck: JSON.parse(record.cauTrucJson) }
}

export async function generateSlides(values, signal) {
  const { data } = await apiClient.post('/api/materials/generate-slides', {
    rawText: values.rawText.trim(), numSlides: Number(values.numSlides), tieuDe: values.tieuDe.trim() || null, khoiLop: values.khoiLop?.trim() || null,
  }, { signal, timeout: 35000 })
  return data
}

export async function listSlideDecks(signal) {
  const { data } = await apiClient.get('/api/materials/slides', { signal })
  return data.map(toEditableSlide)
}

export async function getSlideDeck(id, signal) {
  const { data } = await apiClient.get(`/api/materials/slides/${encodeURIComponent(id)}`, { signal })
  return toEditableSlide(data)
}

export async function saveSlideDeck(id, values, signal) {
  const payload = { tieuDe: values.tieuDe.trim(), khoiLop: values.khoiLop?.trim() || null, cauTrucJson: JSON.stringify({ ...values.deck, title: values.tieuDe.trim() }) }
  const { data } = id
    ? await apiClient.put(`/api/materials/slides/${encodeURIComponent(id)}`, payload, { signal })
    : await apiClient.post('/api/materials/slides', payload, { signal })
  return toEditableSlide(data)
}

export async function deleteSlideDeck(id, signal) {
  await apiClient.delete(`/api/materials/slides/${encodeURIComponent(id)}`, { signal })
}

export function exportSlideDeck(values, signal) {
  return downloadFile(apiClient.post('/api/materials/export/pptx', {
    ...values.deck, title: values.tieuDe.trim(),
  }, { signal, responseType: 'blob' }), `${values.tieuDe.trim()}.pptx`)
}
