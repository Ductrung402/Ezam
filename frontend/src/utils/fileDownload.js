export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  // Intentionally strip ASCII control characters from download filenames.
  // eslint-disable-next-line no-control-regex
  link.download = filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
  document.body.append(link)
  try { link.click() } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}

async function checkJsonError(blob) {
  if (!(blob instanceof Blob) || !blob.type.includes('json')) return
  let message = 'Không thể tải tệp. Vui lòng thử lại.'
  try {
    const body = JSON.parse(await blob.text())
    if (typeof body.detail === 'string') message = body.detail
  } catch { /* An unreadable error response still must not become a downloaded file. */ }
  throw new Error(message)
}

export async function downloadFile(responsePromise, filename) {
  let response
  try { response = await responsePromise } catch (error) {
    await checkJsonError(error.response?.data)
    throw error
  }
  await checkJsonError(response.data)
  if (!(response.data instanceof Blob) || response.data.size === 0) throw new Error('Máy chủ trả về tệp rỗng hoặc không hợp lệ.')
  downloadBlob(response.data, filename)
}
