import { expect } from '@playwright/test'

export const source = 'Nước có công thức H2O. Nước sôi ở 100 độ C ở áp suất tiêu chuẩn.'
export const markdown = '# I. MỤC TIÊU\n- Hiểu **cấu tạo nước**\n# II. THIẾT BỊ\nSách giáo khoa\n# III. TIẾN TRÌNH\n## Hoạt động 1: Khởi động\n## Hoạt động 2: Hình thành kiến thức\n## Hoạt động 3: Luyện tập\n## Hoạt động 4: Vận dụng'
export const labels = { lesson: 'Giáo án', slide: 'Slide bài giảng', exam: 'Đề trắc nghiệm' }
export const paths = { lesson: '/api/materials/generate-lesson-plan', slide: '/api/materials/generate-slides', exam: '/api/exams/preview-ai' }
export const question = { noiDung: 'Công thức nước là gì?', dapAnA: 'H2O', dapAnB: 'O2', dapAnC: 'CO2', dapAnD: 'NaCl', dapAnDung: 'A' }
export const draft = { tenDeThi: 'Bản nháp đề cũ', khoi: '6', kieuTaiLieu: 'TEXT', noiDungTaiLieu: source, cauHoiList: [question] }
const headers = { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-allow-headers': 'authorization,content-type' }
const respond = (route, status, body) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) })

export async function setup(page, options = {}) {
  const state = { calls: [], statuses: {}, gates: {}, records: {}, library: { lesson: [], slide: [], exam: [] }, getStatuses: {}, getGates: {}, listStatus: 200, saveStatus: 200, deleteStatus: 204, uploadStatus: 200, exportStatus: 200, ...options }
  await page.addInitScript(() => localStorage.setItem('quizAi.teacherAccessToken', 'valid-test-token'))
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const path = new URL(request.url()).pathname
    if (path === '/api/auth/me') return respond(route, 200, state.teacher || { id_gv: 'owner', email: 'owner@example.com', ho_ten: 'Nguyễn Văn An', truong: null, tinh: null })
    expect(request.headers().authorization).toBe('Bearer valid-test-token')
    const payload = path.endsWith('/upload') ? null : request.postDataJSON()
    state.calls.push({ method: request.method(), path, payload })
    const type = Object.keys(paths).find((key) => paths[key] === path)
    if (type) {
      if (state.gates[type]) await state.gates[type]
      const status = state.statuses[type] || 200
      if (status !== 200) return respond(route, status, { detail: 'Dịch vụ AI tạm thời không khả dụng.' })
      const body = type === 'lesson' ? { noiDungMarkdown: markdown } : type === 'exam'
        ? { tenDeThi: payload.tenDeThi, khoi: payload.khoi, kieuTaiLieu: 'TEXT', noiDungTaiLieu: payload.rawText, cauHoiList: Array.from({ length: payload.numQuestions }, () => ({ ...question })) }
        : { title: payload.tieuDe || 'Bài học về nước', slides: Array.from({ length: payload.numSlides }, (_, index) => ({ slideNumber: index + 1, title: `Nội dung ${index + 1}`, layoutType: index % 2 ? 'TWO_COLUMN' : 'TITLE_CONTENT', bulletPoints: ['Nước là H2O', 'Ba trạng thái của nước', 'Nước cần cho sự sống', 'Nước bay hơi', 'Giữ gìn nguồn nước'], speakerNotes: 'Lời giảng', visualSuggestion: 'Sơ đồ nước' })) }
      return respond(route, 200, body)
    }
    if (path.endsWith('/upload')) {
      if (state.uploadGate) await state.uploadGate
      return respond(route, state.uploadStatus, state.uploadStatus === 200 ? { rawText: source, fileName: 'material.txt', characterCount: source.length } : { detail: 'Không thể đọc tệp.' })
    }
    if (path.includes('/export/')) {
      if (state.exportJson || state.exportStatus !== 200) return respond(route, state.exportStatus, { detail: 'Không thể xuất tệp.' })
      return route.fulfill({ status: 200, headers, contentType: path.endsWith('docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation', body: Buffer.from('PK\x03\x04test') })
    }
    const key = path.includes('lesson-plans') ? 'lesson' : path.includes('/slides') ? 'slide' : 'exam'
    const idField = key === 'lesson' ? 'idGiaoAn' : key === 'slide' ? 'idSlide' : 'idDeThi'
    const collection = path === '/api/exams' || path === '/api/materials/lesson-plans' || path === '/api/materials/slides'
    const id = collection ? state.library[key].length ? `${key}-${state.library[key].length + 1}` : `${key}-one` : decodeURIComponent(path.split('/').at(-1))
    if (state.getGates[path]) await state.getGates[path]
    if (state.getStatuses[path]) return respond(route, state.getStatuses[path], { detail: state.getStatuses[path] === 403 ? 'Bạn không có quyền truy cập học liệu này.' : 'Không tìm thấy học liệu.' })
    const existing = state.library[key].find((item) => item[idField] === id)
    if (request.method() === 'GET') return collection
      ? respond(route, state.listStatus, state.listStatus === 200 ? state.library[key] : { detail: 'Không thể tải danh sách học liệu.' })
      : respond(route, existing ? 200 : 404, existing || { detail: 'Không tìm thấy học liệu.' })
    if (request.method() === 'DELETE') {
      if (state.deleteStatus !== 204) return respond(route, state.deleteStatus, { detail: 'Không thể xóa học liệu.' })
      state.library[key] = state.library[key].filter((item) => item[idField] !== id)
      return route.fulfill({ status: 204, headers })
    }
    if (state.saveStatus !== 200) return respond(route, state.saveStatus, { detail: 'Không thể lưu tài liệu.' })
    const record = { ...existing, ...payload, idGv: 'owner', ngayTao: '2026-10-30', [idField]: id, ...(key === 'slide' ? { tongSoSlide: JSON.parse(payload.cauTrucJson).slides.length } : key === 'exam' ? { soLuongCauHoi: payload.cauHoiList.length } : {}) }
    state.library[key] = [record, ...state.library[key].filter((item) => item[idField] !== id)]
    state.records[key] = record
    return respond(route, request.method() === 'POST' ? 201 : 200, record)
  })
  return state
}

export async function fill(page, selected = ['lesson']) {
  await page.getByLabel('Tiêu đề tài liệu', { exact: true }).fill('Bài học về nước')
  await page.getByLabel('Tài liệu nguồn', { exact: true }).fill(source)
  for (const [key, label] of Object.entries(labels)) await page.getByRole('checkbox', { name: label, exact: true }).setChecked(selected.includes(key))
  if (selected.includes('exam')) await page.getByLabel('Số câu hỏi', { exact: true }).fill('2')
  if (selected.includes('slide')) await page.getByLabel('Số slide', { exact: true }).fill('2')
}

export const panel = (page, key) => page.locator(`#create-panel-${key}`)
export const tab = (page, key) => page.getByRole('tab', { name: new RegExp(`^${labels[key]}`) })
export const generate = (page) => page.getByRole('button', { name: 'Bắt đầu tạo bằng AI', exact: true }).click()
