import apiClient from './apiClient.js'

export async function listCommunityItems(params = {}, signal) {
  const { data } = await apiClient.get('/api/community/items', { params, signal })
  return data
}

export async function getPublishStatus(kind, id, signal) {
  const { data } = await apiClient.get('/api/community/status', { params: { kind, id }, signal })
  return data
}

export async function togglePublish(kind, id, congKhai) {
  const { data } = await apiClient.patch('/api/community/publish', { kind, id, congKhai })
  return data
}

export async function cloneCommunityItem(kind, id) {
  const { data } = await apiClient.post('/api/community/clone', { kind, id })
  return data
}
