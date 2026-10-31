import { test, expect } from '@playwright/test'
import { setup as setupCreate, fill, generate } from './fixtures/teacherCreate.js'
import { setup as setupExam, makeRun } from './fixtures/examFlow.js'

const primary = 'rgb(102, 255, 153)'
const ink = 'rgb(20, 83, 45)'
const focus = 'rgb(22, 101, 52)'

test('auth, student, teacher and 404 use one readable primary, hover and keyboard focus', async ({ page }) => {
  for (const [path, label] of [['/login', 'Đăng nhập'], ['/register', 'Tạo tài khoản'], ['/join', 'Vào phòng thi']]) {
    await page.goto(path)
    const button = page.getByRole('button', { name: label, exact: true })
    await expect(button).toHaveCSS('background-color', primary)
    await expect(button).toHaveCSS('color', ink)
    await button.hover()
    await expect(button).toHaveCSS('background-color', 'rgb(87, 230, 138)')
    await page.keyboard.press('Tab')
    await button.focus()
    await expect(button).toHaveCSS('outline-color', focus)
    await expect(button).toHaveCSS('outline-style', 'solid')
  }
  await page.getByLabel('Mã phòng thi', { exact: true }).focus()
  await expect(page.getByLabel('Mã phòng thi', { exact: true })).toHaveCSS('border-color', focus)
  await expect(page.getByLabel('Mã phòng thi', { exact: true })).toHaveCSS('box-shadow', /217, 255, 230/)
  await setupCreate(page)
  await page.goto('/dashboard')
  await expect(page.getByRole('link', { name: 'Tạo mới', exact: true })).toHaveCSS('background-color', primary)
  await expect(page.getByRole('link', { name: 'Tạo mới', exact: true })).toHaveCSS('color', ink)
  await expect(page.locator('.teacher-ui').first()).toHaveCSS('background-color', 'rgb(246, 251, 248)')
  await page.goto('/missing-theme-page')
  await expect(page.getByRole('link', { name: 'Về trang chính' })).toHaveCSS('background-color', primary)
  await expect(page.locator('main')).toHaveCSS('background-color', 'rgb(246, 251, 248)')
})

test('creation checkboxes and slide preview share palette without changing preview contents', async ({ page }) => {
  const state = await setupCreate(page)
  await page.goto('/create')
  const checkbox = page.getByRole('checkbox', { name: 'Giáo án', exact: true })
  await expect(checkbox).toBeChecked()
  const tick = checkbox.locator('..').locator('span').last()
  await expect(tick).toHaveCSS('background-color', primary)
  await expect(tick).toHaveCSS('color', ink)
  await fill(page, ['lesson', 'slide', 'exam'])
  await generate(page)
  await page.getByRole('tab', { name: /^Slide bài giảng/ }).click()
  const canvas = page.getByTestId('slide-canvas')
  await expect(canvas).toHaveCSS('background-color', ink)
  await expect(canvas.locator('li > span').first()).toHaveCSS('color', primary)
  await expect(canvas.getByLabel('Tiêu đề slide 1')).toHaveValue('Nội dung 1')
  expect(state.calls.filter((call) => call.method === 'POST' && !call.path.includes('/generate-') && !call.path.endsWith('/preview-ai'))).toHaveLength(0)
})

test('room code uses deep green while waiting warnings and close confirmation retain meaning', async ({ page }) => {
  await setupExam(page, { teacher: true })
  await page.goto('/rooms/room-one/waiting')
  await expect(page.getByTestId('socket-status')).toContainText('Đã kết nối')
  await expect(page.locator('[aria-labelledby="room-code-title"]')).toHaveCSS('background-color', ink)
  await expect(page.getByTestId('room-code')).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(page.getByText('Đang chờ học sinh', { exact: true })).toHaveCSS('background-color', 'rgb(255, 251, 235)')
  await page.getByRole('button', { name: 'Đóng phòng thi', exact: true }).click()
  const close = page.getByRole('dialog', { name: 'Đóng phòng thi?' }).getByRole('button', { name: 'Xác nhận đóng phòng' })
  await expect(close).toHaveCSS('background-color', 'rgb(225, 29, 72)')
  await expect(close).toHaveCSS('color', 'rgb(255, 255, 255)')
})

test('student radio selection uses brand focus and background while short countdown stays red', async ({ page }) => {
  await setupExam(page, { run: makeRun() })
  await page.goto('/exam-room/AB12CD/taking')
  const answer = page.getByRole('radio').first()
  await answer.check()
  await expect(answer).toHaveCSS('accent-color', focus)
  await expect(answer.locator('..')).toHaveCSS('background-color', 'rgb(240, 255, 245)')
  await expect(answer.locator('..')).toHaveCSS('color', focus)
  await expect(page.getByTestId('exam-countdown')).toHaveCSS('color', 'rgb(159, 18, 57)')
})
