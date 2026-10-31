import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const cors = { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-allow-headers': 'authorization,content-type' }
const respond = (route, status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) })
const room = { idPhongThi: 'closed-one', maCodePhongThi: 'AB12CD', tenLop: 'Lớp 6A', tenDeThi: 'Ôn tập về nước', thoiGianLamBai: 30, ngayTaoPhong: '2026-10-28', trangThaiPhong: 'DA_DONG', tongThiSinh: 7, soBaiNop: 5, hocSinhList: [], ketQuaList: [] }
const students = [2, 4, 6, 8, 10].map((diemSo, index) => ({ idHs: `student-${index}`, hoVaTen: index === 3 ? '=SUM(1,2) "Bình"' : `Học sinh ${index}`, maCodePhongThi: 'AB12CD', diemSo, trangThai: 'HOAN_THANH' }))
const statistics = { tongThiSinh: 7, soBaiHoanThanh: 5, soHocSinhMatKetNoi: 1, diemTrungBinh: 6, diemCaoNhat: 10, diemThapNhat: 2,
  distribution: { scoreRanges: { '0-2': 0, '2-4': 1, '4-6': 1, '6-8': 1, '8-10': 2 }, performanceLevels: { yeu: 2, trungBinh: 1, kha: 0, gioi: 2 } },
  students: [...students, { idHs: 'offline', hoVaTen: 'Mất kết nối', maCodePhongThi: 'AB12CD', diemSo: null, trangThai: 'MAT_KET_NOI' }, { idHs: 'waiting', hoVaTen: 'Chưa nộp', maCodePhongThi: 'AB12CD', diemSo: null, trangThai: 'DANG_THI' }],
}
const zero = { tongThiSinh: 0, soBaiHoanThanh: 0, soHocSinhMatKetNoi: 0, diemTrungBinh: 0, diemCaoNhat: 0, diemThapNhat: 0, distribution: { scoreRanges: { '0-2': 0, '2-4': 0, '4-6': 0, '6-8': 0, '8-10': 0 }, performanceLevels: { yeu: 0, trungBinh: 0, kha: 0, gioi: 0 } }, students: [] }

async function setup(page, options = {}) {
  const state = { history: structuredClone([room]), stats: structuredClone(statistics), rooms: { 'closed-one': structuredClone(room) }, listStatus: 200, statsStatus: 200, calls: [], ...options }
  await page.route('**/api/rooms/**', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    expect(request.headers().authorization).toBe('Bearer valid-test-token')
    const path = new URL(request.url()).pathname
    state.calls.push(path)
    if (path.endsWith('/history')) return respond(route, state.listStatus, state.listStatus === 200 ? state.history : { detail: 'Không thể tải lịch sử.' })
    const id = path.split('/')[3]
    if (path.endsWith('/statistics')) {
      if (id === 'closed-one' && state.firstGate) await state.firstGate
      return respond(route, state.statsStatus, state.statsStatus === 200 ? state.stats : { detail: 'Không thể xem thống kê.' })
    }
    return respond(route, state.rooms[id] ? 200 : 404, state.rooms[id] || { detail: 'Không tìm thấy phòng.' })
  })
  return state
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('quizAi.teacherAccessToken', 'valid-test-token'))
  await page.route('**/api/auth/me', (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: cors }) : respond(route, 200, { id_gv: 'owner', email: 'owner@example.com', ho_ten: 'Giáo viên', truong: null, tinh: null }))
})

test('history menu opens correct statistics, six indicators, score chart, ranking and safe UTF-8 CSV', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/dashboard')
  await page.getByRole('link', { name: 'Lịch sử phòng thi', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Lớp 6A', exact: true })).toBeVisible()
  await expect(page.getByText('28/10/2026', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Xem thống kê Lớp 6A', exact: true }).click()
  await expect(page).toHaveURL(/\/rooms\/closed-one\/statistics$/)
  for (const [key, value] of [['total', '7'], ['submitted', '5'], ['disconnected', '1'], ['average', '6'], ['max', '10'], ['min', '2']]) await expect(page.getByTestId(`stat-${key}`)).toHaveText(value)
  await expect(page.getByRole('img', { name: /^Phổ điểm:/ })).toHaveAttribute('aria-label', /8-10: 2 bài/)
  await expect(page.getByRole('img', { name: /^Phổ điểm:/ }).locator('rect').nth(1)).toHaveCSS('fill', 'rgb(102, 255, 153)')
  await expect(page.getByRole('img', { name: /^Phổ điểm:/ }).locator('rect').nth(1)).toHaveCSS('stroke', 'rgb(22, 101, 52)')
  const table = page.getByRole('table', { name: 'Bảng điểm thí sinh', exact: true })
  await expect(table.locator('tbody tr').first()).toContainText('Học sinh 4')
  await expect(table.getByRole('row', { name: /Chưa nộp/ })).toContainText('—')
  const nav = page.getByRole('navigation', { name: 'Điều hướng giáo viên' })
  await expect(nav.getByRole('link', { name: 'Lịch sử phòng thi', exact: true })).toHaveClass(/bg-brand-100/)
  await expect(nav.getByRole('link', { name: 'Tạo phòng thi', exact: true })).not.toHaveClass(/bg-brand-100/)
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất bảng điểm CSV', exact: true }).click()
  const download = await event
  expect(download.suggestedFilename()).toBe('bang-diem-AB12CD.csv')
  const content = await readFile(await download.path(), 'utf8')
  expect(content.startsWith('\ufeff')).toBe(true)
  expect(content).toContain("'=SUM(1,2) " + '""Bình""')
  expect(content.indexOf('Học sinh 4')).toBeLessThan(content.indexOf('Bình'))
  expect(content).toContain('CHƯA HOÀN THÀNH')
  expect(state.calls).toContain('/api/rooms/closed-one/statistics')
})

test('empty history and zero submissions render empty states while a completed zero remains a real score', async ({ page }) => {
  const state = await setup(page, { history: [], stats: structuredClone(zero) })
  await page.goto('/rooms/history')
  await expect(page.getByRole('heading', { name: 'Chưa có phòng thi đã đóng.', exact: true })).toBeVisible()
  await page.goto('/rooms/closed-one/statistics')
  await expect(page.getByTestId('stat-total')).toHaveText('0')
  for (const key of ['average', 'max', 'min']) await expect(page.getByTestId(`stat-${key}`)).toHaveText('—')
  await expect(page.getByText('Chưa có thí sinh tham gia phòng thi.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Xuất bảng điểm CSV' })).toBeDisabled()
  state.stats = { ...structuredClone(zero), tongThiSinh: 1, students: [{ ...students[0], trangThai: 'DANG_THI', diemSo: null }] }
  await page.reload()
  await expect(page.getByTestId('stat-total')).toHaveText('1')
  await expect(page.getByTestId('stat-average')).toHaveText('—')
  state.stats = { ...structuredClone(zero), tongThiSinh: 1, soBaiHoanThanh: 1, students: [{ ...students[0], diemSo: 0 }] }
  state.stats.distribution.scoreRanges['0-2'] = 1
  state.stats.distribution.performanceLevels.yeu = 1
  await page.reload()
  await expect(page.getByTestId('stat-average')).toHaveText('0')
  await expect(page.getByTestId('stat-min')).toHaveText('0')
  await expect(page.getByRole('table').locator('tbody tr').first()).toContainText('Đã hoàn thành')
})

test('history and statistics failures can retry; forbidden statistics expose no old rows or export action', async ({ page }) => {
  const state = await setup(page, { listStatus: 503 })
  await page.goto('/rooms/history')
  await expect(page.getByRole('alert')).toContainText('Máy chủ tạm thời chưa sẵn sàng')
  state.listStatus = 200
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await page.getByRole('link', { name: 'Xem thống kê Lớp 6A', exact: true }).click()
  await expect(page.getByTestId('stat-total')).toHaveText('7')
  state.statsStatus = 503
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Máy chủ tạm thời chưa sẵn sàng')
  state.statsStatus = 200
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await expect(page.getByTestId('stat-total')).toHaveText('7')
  state.statsStatus = 403
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('không có quyền')
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Xuất bảng điểm CSV' })).toHaveCount(0)
})

test('anonymous users cannot open history or statistics', async ({ page }) => {
  const state = await setup(page)
  await page.addInitScript(() => localStorage.removeItem('quizAi.teacherAccessToken'))
  for (const path of ['/rooms/history', '/rooms/closed-one/statistics']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login$/)
  }
  expect(state.calls).toHaveLength(0)
})

test('mobile history, chart and long student names do not overflow the page', async ({ page }) => {
  const state = await setup(page)
  state.stats.students[0].hoVaTen = 'NguyễnThịHoàngAnh'.repeat(8)
  state.history[0].tenLop = 'NhómÔnTập'.repeat(12)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/rooms/history')
  await expect(page.getByRole('heading', { name: state.history[0].tenLop, exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('link', { name: `Xem thống kê ${state.history[0].tenLop}`, exact: true }).click()
  await expect(page.getByTestId('stat-total')).toHaveText('7')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: '../Docs/screenshots/statistics/mobile.png', fullPage: true })
})

test('leaving a pending report prevents its late response from replacing another room', async ({ page }) => {
  let release
  const other = { ...room, idPhongThi: 'closed-two', maCodePhongThi: 'QR34ST', tenLop: 'Lớp 6B' }
  const state = await setup(page, { history: [room, other], rooms: { 'closed-one': room, 'closed-two': other }, firstGate: new Promise((resolve) => { release = resolve }) })
  await page.goto('/rooms/closed-one/statistics')
  await expect(page.getByRole('status', { name: 'Đang tải thống kê phòng thi' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Điều hướng giáo viên' }).getByRole('link', { name: 'Lịch sử phòng thi', exact: true }).click()
  await page.getByRole('link', { name: 'Xem thống kê Lớp 6B', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Lớp 6B', exact: true })).toBeVisible()
  release()
  await expect(page.getByRole('heading', { name: 'Lớp 6A', exact: true })).toHaveCount(0)
  expect(state.calls).toContain('/api/rooms/closed-two/statistics')
})
