import axios from 'axios'

const baseURL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')
const practiceApi = axios.create({ baseURL, timeout: 15000 })

export async function getPracticeExam(code, signal) {
  const { data } = await practiceApi.get(`/api/practice/${encodeURIComponent(code)}`, { signal })
  return data
}

export async function submitPracticeExam(code, payload) {
  const { data } = await practiceApi.post(`/api/practice/${encodeURIComponent(code)}/submit`, payload)
  return data
}
