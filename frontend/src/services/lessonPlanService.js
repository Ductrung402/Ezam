import apiClient from './apiClient.js'
import { downloadFile } from '../utils/fileDownload.js'

export async function generateLessonPlan(values, signal) {
  const { data } = await apiClient.post('/api/materials/generate-lesson-plan', {
    rawText: values.rawText, tieuDe: values.tieuDe.trim() || null, khoiLop: values.khoiLop || null,
  }, { signal, timeout: 35000 })
  return data
}

export async function listLessonPlans(signal) {
  const { data } = await apiClient.get('/api/materials/lesson-plans', { signal })
  return data
}

export async function getLessonPlan(id, signal) {
  const { data } = await apiClient.get(`/api/materials/lesson-plans/${encodeURIComponent(id)}`, { signal })
  return data
}

export async function saveLessonPlan(id, values, signal) {
  const payload = { tieuDe: values.tieuDe.trim(), khoiLop: values.khoiLop || null, noiDungMarkdown: values.noiDungMarkdown.trim() }
  const { data } = id
    ? await apiClient.put(`/api/materials/lesson-plans/${encodeURIComponent(id)}`, payload, { signal })
    : await apiClient.post('/api/materials/lesson-plans', payload, { signal })
  return data
}

export async function deleteLessonPlan(id, signal) {
  await apiClient.delete(`/api/materials/lesson-plans/${encodeURIComponent(id)}`, { signal })
}

export function exportLessonPlan(values, signal) {
  return downloadFile(apiClient.post('/api/materials/export/docx', {
    title: values.tieuDe.trim(), markdownContent: values.noiDungMarkdown.trim(), grade: values.khoiLop || null,
  }, { signal, responseType: 'blob' }), `${values.tieuDe.trim()}.docx`)
}
