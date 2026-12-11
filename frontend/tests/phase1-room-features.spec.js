import { test, expect } from '@playwright/test'
import { setup, student, makeRun, BASE } from './fixtures/examFlow.js'

const teacher = { id_gv: 'teacher-test-id', email: 'teacher@example.com', ho_ten: 'Nguyễn Văn A', truong: 'THPT A', tinh: 'TP HCM' }
const exam = { idDeThi: 'exam-one', idGv: teacher.id_gv, tenDeThi: 'Kiến thức về nước', khoi: '6', soLuongCauHoi: 10, ngayTao: '2026-10-13', kieuTaiLieu: 'TEXT' }
const room = { idPhongThi: 'room-one', maCodePhongThi: 'AB12CD', tenLop: 'Lớp 6A', thoiGianLamBai: 30, trangThaiPhong: 'DANG_CHO', ngayTaoPhong: '2026-10-13', hocSinhList: [] }
const cors = { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'authorization,content-type' }
const respond = (route, status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) })

test('room create sends selected shuffle/anti-cheat options and waiting room renders QR code', async ({ page }) => {
  const calls = []
  await page.addInitScript(() => localStorage.setItem('quizAi.teacherAccessToken', 'valid-test-token'))
  await page.route('**/api/auth/me', (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: cors }) : respond(route, 200, teacher))
  await page.route('**/api/exams**', (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: cors }) : respond(route, 200, [exam]))
  await page.route('**/api/rooms**', async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const path = new URL(req.url()).pathname
    if (req.method() === 'POST' && path === '/api/rooms') {
      const payload = req.postDataJSON()
      calls.push(payload)
      const { hocSinhList, ...created } = room
      return respond(route, 201, created)
    }
    return respond(route, 200, room)
  })

  await page.goto('/rooms/create')
  await page.getByLabel('Đề thi', { exact: true }).selectOption('exam-one')
  await page.getByLabel('Tên lớp / nhóm', { exact: true }).fill('Lớp 6A')
  await page.getByLabel('Trộn thứ tự câu hỏi cho từng học sinh').check()
  await page.getByLabel('Đảo thứ tự đáp án A/B/C/D').check()
  await page.getByLabel('Cảnh báo chuyển tab / rời màn hình làm bài').check()
  await page.getByRole('button', { name: 'Tạo phòng', exact: true }).click()

  await expect(page).toHaveURL(/\/rooms\/room-one\/waiting$/)
  expect(calls).toEqual([{ idDeThi: 'exam-one', tenLop: 'Lớp 6A', thoiGianLamBai: 30, tronCauHoi: true, daoDapAn: true, canhBaoChuyenTab: true }])
  await expect(page.getByTestId('room-qr')).toBeVisible()
  await expect(page.getByTestId('room-qr').locator('svg')).toBeVisible()
})

test('/join?code= prefills normalized room code from QR URL', async ({ page }) => {
  await page.goto('/join?code=ab12cd')
  await expect(page.getByLabel('Mã phòng thi', { exact: true })).toHaveValue('AB12CD')
})

test('student violation triggers warning + socket report and teacher leaderboard displays badge', async ({ page }) => {
  const studentState = await setup(page, { run: { ...makeRun(BASE), canhBaoChuyenTab: true } })
  await page.goto('/exam-room/AB12CD/taking')
  await expect(page.getByRole('heading', { name: 'Kiến thức về nước', exact: true })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.getByTestId('violation-warning')).toContainText('Cảnh báo giám sát (Lần 1)')
  expect(studentState.calls.some((call) => call.event === 'report_violation' && call.payload.loaiViPham === 'WINDOW_BLUR')).toBe(true)
  await page.clock.fastForward(1600)
  await page.evaluate(() => document.dispatchEvent(new Event('paste', { cancelable: true })))
  await expect(page.getByTestId('violation-warning')).toContainText('Lần 2')
  expect(studentState.calls.some((call) => call.event === 'report_violation' && call.payload.loaiViPham === 'COPY_PASTE')).toBe(true)

  const teacherPage = await page.context().newPage()
  const teacherState = await setup(teacherPage, { teacher: true, run: { ...makeRun(BASE), canhBaoChuyenTab: true } })
  await teacherPage.goto('/rooms/room-one/waiting')
  await expect(teacherPage.getByTestId('student-student-one')).toBeVisible()
  teacherState.sockets.at(-1).send('42' + JSON.stringify(['student_violation_updated', {
    idHs: student.idHs, hoVaTen: student.hoVaTen, maCodePhongThi: 'AB12CD',
    soLanViPham: 2, loaiViPhamGanNhat: 'TAB_SWITCH', lanCuoiLuc: BASE + 5000,
  }]))
  await expect(teacherPage.getByTestId(`violation-${student.idHs}`)).toHaveText('2 cảnh báo')
  await teacherPage.close()
})
