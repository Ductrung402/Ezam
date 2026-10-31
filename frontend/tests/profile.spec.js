import { test, expect } from '@playwright/test'

const tokenKey = 'quizAi.teacherAccessToken'
const teacher = { id_gv: 'owner', email: 'owner@example.com', ho_ten: 'Giáo viên Ezam', truong: 'THPT Cũ', tinh: 'Hà Nội' }
const cors = { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-methods': 'GET,PUT,OPTIONS', 'access-control-allow-headers': 'authorization,content-type' }

async function mockApi(page, state = { teacher: { ...teacher }, calls: [], status: 200, reads: 0 }) {
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const respond = (status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) })
    if (new URL(request.url()).pathname !== '/api/auth/me') return respond(200, [])
    if (request.method() === 'GET') {
      state.reads++
      return respond(200, request.headers().authorization === 'Bearer other-token' ? { ...teacher, id_gv: 'other', ho_ten: 'Giáo viên khác' } : state.teacher)
    }
    const payload = request.postDataJSON()
    state.calls.push({ payload, authorization: request.headers().authorization })
    if (state.gate) await state.gate
    if (state.status !== 200) return respond(state.status, { detail: 'Request rejected' })
    state.teacher = { ...state.teacher, ho_ten: payload.fullName, truong: payload.school, tinh: payload.province }
    if (state.network) return route.abort('failed')
    return respond(200, state.response ?? { idGv: 'owner', email: teacher.email, ...payload })
  })
  return state
}

async function setup(page) {
  const state = await mockApi(page)
  await page.goto('/login')
  await page.evaluate((key) => localStorage.setItem(key, 'test-token'), tokenKey)
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Thông tin tài khoản' })).toBeVisible()
  return state
}

async function edit(page) {
  await page.getByRole('button', { name: 'Chỉnh sửa', exact: true }).click()
  await expect(page.getByLabel('Họ và tên', { exact: true })).toBeFocused()
}

async function fill(page, fullName = '  Nguyễn Thị Ánh  ', school = '  THPT Mới  ', province = '  Đà Nẵng  ') {
  for (const [label, value] of [['Họ và tên', fullName], ['Trường', school], ['Tỉnh / Thành phố', province]]) await page.getByLabel(label, { exact: true }).fill(value)
}

const save = (page) => page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()

test('profile save updates all visible names immediately and persists on reload without changing session or email', async ({ page }) => {
  const state = await setup(page)
  await page.evaluate(() => { localStorage.setItem('quizAi.examDraft.owner', 'keep-draft'); sessionStorage.setItem('quizAi.studentSession', 'keep-student') })
  await edit(page)
  await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('readonly', '')
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(teacher.email)
  await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toBeDisabled()
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await fill(page)
  const reads = state.reads
  await save(page)
  await expect(page.getByRole('status')).toHaveText('Đã cập nhật thông tin tài khoản.')
  await expect(page.getByRole('heading', { name: 'Xin chào, Nguyễn Thị Ánh!' })).toBeVisible()
  const account = page.getByRole('button', { name: 'Tài khoản giáo viên' })
  await expect(account).toContainText('Nguyễn Thị Ánh')
  await expect(account.locator('[aria-hidden=true]').first()).toHaveText('TÁ')
  expect(state.reads).toBe(reads)
  expect(state.calls).toEqual([{ payload: { fullName: 'Nguyễn Thị Ánh', school: 'THPT Mới', province: 'Đà Nẵng' }, authorization: 'Bearer test-token' }])
  expect(await page.evaluate(() => [localStorage.getItem('quizAi.teacherAccessToken'), localStorage.getItem('quizAi.examDraft.owner'), sessionStorage.getItem('quizAi.studentSession')])).toEqual(['test-token', 'keep-draft', 'keep-student'])
  await expect(page.getByRole('button', { name: 'Chỉnh sửa', exact: true })).toBeFocused()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Xin chào, Nguyễn Thị Ánh!' })).toBeVisible()
  for (const value of ['THPT Mới', 'Đà Nẵng', teacher.email]) await expect(page.getByText(value, { exact: true })).toBeVisible()
})

test('cancel discards edits without request, reopening restores persisted values and optional blanks save as null', async ({ page }) => {
  const state = await setup(page)
  await edit(page)
  await fill(page)
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  expect(state.calls).toHaveLength(0)
  await expect(page.getByRole('heading', { name: `Xin chào, ${teacher.ho_ten}!` })).toBeVisible()
  await edit(page)
  await expect(page.getByLabel('Họ và tên', { exact: true })).toHaveValue(teacher.ho_ten)
  await fill(page, 'Á'.repeat(255), '  ', '')
  await save(page)
  await expect(page.getByRole('status')).toBeVisible()
  expect(state.calls[0].payload).toEqual({ fullName: 'Á'.repeat(255), school: null, province: null })
  await expect(page.getByText('Chưa cung cấp', { exact: true })).toHaveCount(2)
})

test('profile validates blank name and Unicode lengths before API and links accessible field errors', async ({ page }) => {
  const state = await setup(page)
  await edit(page)
  for (const values of [['   ', '', ''], ['🙂'.repeat(256), '', ''], ['Valid', 'é'.repeat(256), ''], ['Valid', '', 'x'.repeat(256)]]) {
    await fill(page, ...values)
    await save(page)
    await expect(page.locator('input[aria-invalid=true]')).toHaveCount(1)
    expect(await page.locator('input[aria-invalid=true]').evaluate((input) => Boolean(document.getElementById(input.getAttribute('aria-describedby'))))).toBe(true)
    expect(state.calls).toHaveLength(0)
  }
  await fill(page, '🙂'.repeat(255), 'é'.repeat(255), 'Á'.repeat(255))
  await save(page)
  await expect(page.getByRole('status')).toBeVisible()
})

for (const status of [422, 503]) {
  test(`profile error ${status} keeps form and session for manual retry`, async ({ page }) => {
    const state = await setup(page)
    state.status = status
    await edit(page)
    await fill(page)
    await save(page)
    await expect(page.getByRole('alert')).toContainText(status === 422 ? 'Thông tin tài khoản chưa hợp lệ' : 'Máy chủ chưa thể lưu thông tin tài khoản')
    await expect(page.getByLabel('Họ và tên', { exact: true })).toHaveValue('  Nguyễn Thị Ánh  ')
    await expect(page.getByRole('button', { name: 'Tài khoản giáo viên' })).toContainText(teacher.ho_ten)
    expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBe('test-token')
    state.status = 200
    await save(page)
    await expect(page.getByRole('status')).toBeVisible()
    expect(state.calls).toHaveLength(2)
  })
}

for (const response of [{ idGv: 'other', email: teacher.email, fullName: 'Wrong owner', school: null, province: null }, {}]) {
  test(`malformed or foreign profile response ${response.idGv || 'empty'} cannot overwrite current identity`, async ({ page }) => {
    const state = await setup(page)
    state.response = response
    await edit(page)
    await fill(page)
    await save(page)
    await expect(page.getByRole('alert')).toContainText('Chưa xác nhận được kết quả lưu')
    await expect(page.getByRole('button', { name: 'Tài khoản giáo viên' })).toContainText(teacher.ho_ten)
    expect(state.calls).toHaveLength(1)
  })
}

test('network loss never retries automatically and manual retry is safe', async ({ page }) => {
  const state = await setup(page)
  state.network = true
  await edit(page)
  await fill(page)
  await page.clock.install()
  await save(page)
  await expect(page.getByRole('alert')).toContainText('Chưa xác nhận được kết quả lưu')
  await page.clock.fastForward(60000)
  expect(state.calls).toHaveLength(1)
  state.network = false
  await save(page)
  await expect(page.getByRole('status')).toBeVisible()
})

test('profile 401 expires session with session notice', async ({ page }) => {
  const state = await setup(page)
  state.status = 401
  await edit(page)
  await fill(page)
  await save(page)
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('alert')).toContainText('Phiên đăng nhập đã hết hạn')
  expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBeNull()
})

test('dirty profile warns on navigation, refresh and logout; confirmed discard sends no request', async ({ page }) => {
  const state = await setup(page)
  await edit(page)
  await fill(page)
  expect(await page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); dispatchEvent(event); return event.defaultPrevented })).toBe(true)
  await page.getByRole('link', { name: 'Kho đề thi', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Rời trang thông tin cá nhân?' })
  await expect(dialog).toContainText('Thông tin tài khoản đang chỉnh sửa chưa được lưu')
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
  await page.getByRole('button', { name: 'Tài khoản giáo viên' }).click()
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Đăng xuất khi chưa lưu?' })).toContainText('Thông tin tài khoản đang chỉnh sửa chưa được lưu')
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click()
  await page.getByRole('link', { name: 'Kho đề thi', exact: true }).click()
  await dialog.getByRole('button', { name: 'Rời trang', exact: true }).click()
  await expect(page).toHaveURL(/\/exams$/)
  await page.getByRole('button', { name: 'Tài khoản giáo viên' }).click()
  await page.getByRole('link', { name: 'Thông tin cá nhân', exact: true }).click()
  await edit(page)
  await fill(page)
  page.once('dialog', (native) => native.accept())
  await page.reload()
  await expect(page.getByRole('button', { name: 'Chỉnh sửa', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: `Xin chào, ${teacher.ho_ten}!` })).toBeVisible()
  expect(state.calls).toHaveLength(0)
})

for (const status of [200, 503]) {
  test(`pending profile save prevents double submit and Back until status ${status}`, async ({ page }) => {
    const state = await setup(page)
    state.status = status
    await page.getByRole('link', { name: 'Kho đề thi', exact: true }).click()
    await page.getByRole('button', { name: 'Tài khoản giáo viên' }).click()
    await page.getByRole('link', { name: 'Thông tin cá nhân', exact: true }).click()
    await edit(page)
    await fill(page)
    let release
    state.gate = new Promise((resolve) => { release = resolve })
    await save(page)
    await expect(page.getByRole('button', { name: 'Đang lưu…', exact: true })).toBeDisabled()
    await expect(page.getByLabel('Họ và tên', { exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Hủy', exact: true })).toBeDisabled()
    await page.locator('form').evaluate((form) => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await page.evaluate(() => history.back())
    const dialog = page.getByRole('dialog', { name: 'Rời trang thông tin cá nhân?' })
    await expect(dialog).toContainText('Đang lưu thông tin tài khoản')
    await expect(dialog.getByRole('button', { name: 'Hủy', exact: true })).toBeDisabled()
    await expect.poll(() => state.calls.length).toBe(1)
    release()
    if (status === 200) {
      await expect(page.getByRole('status')).toBeVisible()
      await expect(dialog).toHaveCount(0)
      await expect(page).toHaveURL(/\/dashboard$/)
      await page.getByRole('link', { name: 'Kho đề thi', exact: true }).click()
      await expect(page).toHaveURL(/\/exams$/)
    } else {
      await expect(dialog.getByRole('button', { name: 'Hủy', exact: true })).toBeEnabled()
      await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
      await expect(page.getByRole('alert')).toBeVisible()
    }
  })
}

for (const status of [200, 401]) {
  test(`late profile response ${status} cannot replace or expire a new session`, async ({ page, context }) => {
    const state = await setup(page)
    state.status = status
    let release
    state.gate = new Promise((resolve) => { release = resolve })
    await edit(page)
    await fill(page)
    await save(page)
    await expect(page.getByRole('button', { name: 'Đang lưu…', exact: true })).toBeDisabled()
    await expect.poll(() => state.calls.length).toBe(1)
    const second = await context.newPage()
    await mockApi(second, state)
    await second.goto('/login')
    await second.evaluate((key) => localStorage.setItem(key, 'other-token'), tokenKey)
    await expect(page.getByRole('button', { name: 'Tài khoản giáo viên' })).toContainText('Giáo viên khác')
    release()
    await expect(page.getByRole('button', { name: 'Chỉnh sửa', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Xin chào, Giáo viên khác!' })).toBeVisible()
    expect(await page.evaluate((key) => localStorage.getItem(key), tokenKey)).toBe('other-token')
    await second.close()
  })
}

for (const width of [1440, 390, 360]) {
  test(`profile editor fits ${width}px with mint save button and keyboard access`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await setup(page)
    await edit(page)
    await expect(page.getByRole('button', { name: 'Lưu thay đổi', exact: true })).toHaveCSS('background-color', 'rgb(102, 255, 153)')
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('Email', { exact: true })).toBeFocused()
    await fill(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: 'Hủy', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Chỉnh sửa', exact: true })).toBeFocused()
  })
}
