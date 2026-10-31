import { test, expect } from '@playwright/test'

const tokenKey = 'quizAi.teacherAccessToken'
const oldPassword = 'TeacherPass123!'
const newPassword = '  Mật khẩu mới!  '
const teacher = { id_gv: 'owner', email: 'owner@example.com', ho_ten: 'Giáo viên Ezam', truong: null, tinh: null }
const cors = { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'authorization,content-type' }

async function mockApi(page, state = { status: 204, calls: [], password: oldPassword }) {
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const path = new URL(request.url()).pathname
    const respond = (status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: status === 204 ? undefined : JSON.stringify(body) })
    if (path === '/api/auth/login') return respond(request.postDataJSON().mat_khau === state.password ? 200 : 401, request.postDataJSON().mat_khau === state.password ? { access_token: 'test-token', token_type: 'bearer' } : { detail: 'Wrong password' })
    if (path === '/api/auth/me') return respond(200, request.headers().authorization === 'Bearer other-token' ? { ...teacher, id_gv: 'other', ho_ten: 'Giáo viên khác' } : teacher)
    if (path === '/api/auth/change-password') {
      state.calls.push({ payload: request.postDataJSON(), authorization: request.headers().authorization })
      if (state.gate) await state.gate
      if (state.network) return route.abort('failed')
      if (state.status === 204) state.password = request.postDataJSON().newPassword
      return respond(state.status, { detail: state.status === 400 ? 'Mật khẩu hiện tại không chính xác.' : 'Yêu cầu không được chấp nhận.' })
    }
    return respond(200, [])
  })
  return state
}

async function openPassword(page) {
  await page.getByRole('button', { name: 'Tài khoản giáo viên' }).click()
  await page.getByRole('link', { name: 'Đổi mật khẩu', exact: true }).click()
  await expect(page).toHaveURL(/\/change-password$/)
}

async function setup(page) {
  const state = await mockApi(page)
  await page.goto('/login')
  await page.evaluate((key) => localStorage.setItem(key, 'test-token'), tokenKey)
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Thông tin tài khoản' })).toBeVisible()
  await expect(page.locator('input[type="password"]')).toHaveCount(0)
  await openPassword(page)
  return state
}

async function fill(page, current = oldPassword, next = newPassword, confirmation = next) {
  await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill(current)
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(next)
  await page.getByLabel('Xác nhận mật khẩu mới', { exact: true }).fill(confirmation)
}

async function confirm(page) {
  await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Xác nhận đổi mật khẩu?' })).toContainText('các tab giáo viên cùng trình duyệt')
  await page.getByRole('button', { name: 'Đổi mật khẩu và đăng xuất', exact: true }).click()
}

test('separate password page validates boundaries without API or storage and supports 72-byte Unicode', async ({ page }) => {
  const state = await setup(page)
  expect(state.calls).toEqual([])
  await expect(page.getByRole('heading', { name: 'Đổi mật khẩu', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Thông tin tài khoản' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Thông tin cá nhân', exact: true })).toHaveAttribute('href', '/dashboard')
  await expect(page.locator('#newPassword-hint')).toHaveText('Ít nhất 8 ký tự.')
  await expect(page.locator('body')).not.toContainText('72 byte')
  for (const [label, autocomplete] of [['Mật khẩu hiện tại', 'current-password'], ['Mật khẩu mới', 'new-password'], ['Xác nhận mật khẩu mới', 'new-password']]) {
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('type', 'password')
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('autocomplete', autocomplete)
  }
  for (const [current, next, repeated] of [['', '', ''], [oldPassword, 'short', 'short'], [oldPassword, oldPassword, oldPassword], [oldPassword, 'x'.repeat(73), 'x'.repeat(73)], [oldPassword, 'é'.repeat(37), 'é'.repeat(37)], ['é'.repeat(37), newPassword, newPassword], [oldPassword, 'abcdefg\0h', 'abcdefg\0h'], [oldPassword, newPassword, 'DifferentPass!']]) {
    await fill(page, current, next, repeated)
    await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible()
    expect(await page.locator('input[aria-describedby]').evaluateAll((inputs) => inputs.every((input) => document.getElementById(input.getAttribute('aria-describedby'))))).toBe(true)
  }
  await fill(page, oldPassword, '🙂'.repeat(18))
  await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Đổi mật khẩu và đăng xuất', exact: true })).toHaveCSS('background-color', 'rgb(102, 255, 153)')
  await expect(page.getByRole('button', { name: 'Đổi mật khẩu và đăng xuất', exact: true })).toHaveCSS('color', 'rgb(20, 83, 45)')
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  expect(state.calls).toHaveLength(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(oldPassword)
})

test('confirmed success sends only two secrets once, logs out all tabs, preserves drafts/student data and relogs in', async ({ page, context }) => {
  const state = await setup(page)
  await page.evaluate(() => {
    localStorage.setItem('quizAi.examDraft.owner', 'keep-draft')
    sessionStorage.setItem('quizAi.studentSession', 'keep-student')
    sessionStorage.setItem('quizAi.studentAnswers.student.run', 'keep-answers')
  })
  const second = await context.newPage()
  await mockApi(second, state)
  await second.goto('/dashboard')
  await expect(second.getByRole('heading', { name: 'Thông tin tài khoản' })).toBeVisible()
  let release
  state.gate = new Promise((resolve) => { release = resolve })
  await fill(page)
  await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click()
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  expect(state.calls).toHaveLength(0)
  await confirm(page)
  await expect(page.getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled()
  await page.locator('form').evaluate((form) => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(state.calls).toEqual([{ payload: { currentPassword: oldPassword, newPassword }, authorization: 'Bearer test-token' }])
  expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBe('test-token')
  release()
  await expect(page).toHaveURL(/\/login$/)
  await expect(second).toHaveURL(/\/login$/)
  await expect(page.getByRole('status')).toContainText('Đổi mật khẩu thành công')
  expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBeNull()
  expect(await page.evaluate(() => [localStorage.getItem('quizAi.examDraft.owner'), sessionStorage.getItem('quizAi.studentSession'), sessionStorage.getItem('quizAi.studentAnswers.student.run')])).toEqual(['keep-draft', 'keep-student', 'keep-answers'])
  await page.getByLabel('Email', { exact: true }).fill(teacher.email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(oldPassword)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu không chính xác')
  await page.getByLabel('Mật khẩu', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.locator('input[type="password"]')).toHaveCount(0)
  await openPassword(page)
  for (const field of ['Mật khẩu hiện tại', 'Mật khẩu mới', 'Xác nhận mật khẩu mới']) await expect(page.getByLabel(field, { exact: true })).toHaveValue('')
  await second.close()
})

for (const [status, message] of [[400, 'Mật khẩu hiện tại không chính xác.'], [409, 'Yêu cầu không được chấp nhận.'], [422, 'Thông tin đổi mật khẩu chưa hợp lệ.'], [503, 'Máy chủ chưa thể lưu mật khẩu.']]) {
  test(`password failure ${status} preserves token and fields, then supports manual retry`, async ({ page }) => {
    const state = await setup(page)
    state.status = status
    await fill(page)
    await confirm(page)
    await expect(page.getByRole('alert')).toContainText(message)
    await expect(page).toHaveURL(/\/change-password$/)
    expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBe('test-token')
    await expect(page.getByLabel('Mật khẩu mới', { exact: true })).toHaveValue(newPassword)
    expect(state.calls).toHaveLength(1)
    state.status = 204
    await confirm(page)
    await expect(page).toHaveURL(/\/login$/)
    expect(state.calls).toHaveLength(2)
  })
}

test('lost response reports unknown outcome and never retries automatically', async ({ page }) => {
  const state = await setup(page)
  state.network = true
  await page.clock.install()
  await fill(page)
  await confirm(page)
  await expect(page.getByRole('alert')).toContainText('Chưa xác nhận được kết quả đổi mật khẩu')
  await expect(page.getByRole('alert')).toContainText('đăng xuất và đăng nhập lại')
  await page.clock.fastForward(60000)
  expect(state.calls).toHaveLength(1)
  expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBe('test-token')
})

test('real session rejection logs out rather than reporting wrong credentials', async ({ page }) => {
  const state = await setup(page)
  state.status = 401
  await fill(page)
  await confirm(page)
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('alert')).toContainText('Phiên đăng nhập đã hết hạn')
  expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBeNull()
})

test('dirty navigation, logout and refresh warn without submitting or persisting passwords', async ({ page }) => {
  const state = await setup(page)
  await fill(page)
  expect(await page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); dispatchEvent(event); return event.defaultPrevented })).toBe(true)
  await page.getByRole('link', { name: 'Kho đề thi', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Rời trang đổi mật khẩu?' })).toBeVisible()
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(page.getByLabel('Mật khẩu hiện tại', { exact: true })).toHaveValue(oldPassword)
  await page.getByRole('button', { name: 'Tài khoản giáo viên' }).click()
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('Mật khẩu đang nhập chưa được gửi sẽ bị xóa')
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  await page.getByRole('link', { name: 'Kho đề thi', exact: true }).click()
  await page.getByRole('button', { name: 'Rời trang', exact: true }).click()
  await expect(page).toHaveURL(/\/exams$/)
  await openPassword(page)
  await expect(page.getByLabel('Mật khẩu hiện tại', { exact: true })).toHaveValue('')
  await fill(page)
  page.once('dialog', (dialog) => dialog.accept())
  await page.reload()
  await expect(page.getByLabel('Mật khẩu hiện tại', { exact: true })).toHaveValue('')
  expect(state.calls).toHaveLength(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(oldPassword)
})

test('pending password request blocks Back until its result is known', async ({ page }) => {
  const state = await setup(page)
  await page.getByRole('link', { name: 'Kho đề thi', exact: true }).click()
  await openPassword(page)
  let release
  state.status = 503
  state.gate = new Promise((resolve) => { release = resolve })
  await fill(page)
  await confirm(page)
  await expect(page.getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled()
  await page.evaluate(() => history.back())
  const dialog = page.getByRole('dialog', { name: 'Rời trang đổi mật khẩu?' })
  await expect(dialog).toContainText('Yêu cầu đổi mật khẩu đang chạy')
  await expect(dialog.getByRole('button', { name: 'Hủy', exact: true })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled()
  release()
  await expect(dialog.getByRole('button', { name: 'Hủy', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Máy chủ chưa thể lưu mật khẩu')
  expect(state.calls).toHaveLength(1)
})

test('late response for a replaced identity never logs out the new teacher', async ({ page, context }) => {
  const state = await setup(page)
  let release
  state.gate = new Promise((resolve) => { release = resolve })
  await fill(page)
  await confirm(page)
  await expect(page.getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled()
  const second = await context.newPage()
  await mockApi(second, state)
  await second.goto('/login')
  await second.evaluate((key) => localStorage.setItem(key, 'other-token'), tokenKey)
  await expect(page.getByRole('button', { name: 'Tài khoản giáo viên' })).toContainText('Giáo viên khác')
  release()
  await expect(page.getByLabel('Mật khẩu hiện tại', { exact: true })).toHaveValue('')
  expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBe('other-token')
  await expect(page).toHaveURL(/\/change-password$/)
  await second.close()
})

for (const width of [1440, 390, 360]) {
  test(`password form and confirmation fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await setup(page)
    await fill(page)
    await page.getByRole('button', { name: 'Đổi mật khẩu', exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await page.getByRole('dialog').evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
  })
}
