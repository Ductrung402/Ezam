import apiClient from './apiClient.js'

export async function uploadMaterialFile(file, signal) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await apiClient.post('/api/materials/upload', form, {
    signal, headers: { 'Content-Type': undefined },
  })
  return data
}
