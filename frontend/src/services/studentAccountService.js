import axios from 'axios'

const baseURL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')
const TOKEN_KEY = 'quizAi.studentAccountToken'
const PROFILE_KEY = 'quizAi.studentAccountProfile'

const studentApi = axios.create({ baseURL, timeout: 15000 })

export function getStudentToken() {
  try { return localStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
}

export function getStoredStudentAccount() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

export function saveStudentAccount(token, student) {
  try {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(PROFILE_KEY, JSON.stringify(student))
  } catch { /* ignore storage errors */ }
}

export function clearStudentAccount() {
  try {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(PROFILE_KEY)
  } catch { /* ignore storage errors */ }
}

export async function registerStudentAccount(payload) {
  const { data } = await studentApi.post('/api/student-auth/register', payload)
  saveStudentAccount(data.accessToken, data.student)
  return data
}

export async function loginStudentAccount(payload) {
  const { data } = await studentApi.post('/api/student-auth/login', payload)
  saveStudentAccount(data.accessToken, data.student)
  return data
}

export async function getStudentHistory() {
  const token = getStudentToken()
  const { data } = await studentApi.get('/api/student-auth/history', {
    headers: { Authorization: `Bearer ${token}` },
  })
  return data
}

export async function getStudentProfile() {
  const token = getStudentToken()
  const { data } = await studentApi.get('/api/student-auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
  return data
}
