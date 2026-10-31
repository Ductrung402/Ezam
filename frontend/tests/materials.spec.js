import { test, expect } from '@playwright/test'
import { setup, fill, generate, panel, tab, markdown, paths } from './fixtures/teacherCreate.js'

const lesson = { idGiaoAn: 'lesson-one', idGv: 'owner', tieuDe: 'Giáo án nước', khoiLop: null, noiDungMarkdown: markdown, ngayTao: '2026-10-30' }
const deck = { title: 'Slide nước', slides: [1, 2].map((slideNumber) => ({ slideNumber, title: `Nội dung ${slideNumber}`, layoutType: 'TITLE_CONTENT', bulletPoints: ['Nước là H2O', 'Nước có ba trạng thái', 'Nước cần cho sự sống', 'Nước bay hơi', 'Giữ gìn nguồn nước'], speakerNotes: `Lời giảng ${slideNumber}`, visualSuggestion: `Sơ đồ ${slideNumber}` })) }
const slide = { idSlide: 'slide-one', idGv: 'owner', tieuDe: 'Slide nước', khoiLop: null, tongSoSlide: 2, cauTrucJson: JSON.stringify(deck), ngayTao: '2026-10-30' }
const seeded = () => ({ library: { lesson: [structuredClone(lesson)], slide: [structuredClone(slide)], exam: [] } })
const leave = async (page) => page.getByRole('dialog', { name: 'Rời trang khi chưa lưu?' }).getByRole('button', { name: 'Tiếp tục', exact: true }).click()

test('library is saved records only; empty state opens creation without generating or persisting previews', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/materials')
  await expect(page.getByText('Chưa có giáo án đã lưu.')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(page.getByRole('searchbox', { name: 'Tìm học liệu theo tên' })).toBeVisible()
  await expect(page.getByLabel('Tệp tài liệu (PDF, DOCX, TXT)', { exact: true })).toHaveCount(0)
  expect(state.calls.every((call) => call.method === 'GET')).toBe(true)
  await page.getByRole('link', { name: 'Tạo mới học liệu', exact: true }).click()
  await fill(page)
  await generate(page)
  await expect(panel(page, 'lesson').getByLabel('Nội dung giáo án (Markdown)', { exact: true })).toHaveValue(markdown)
  await page.getByRole('link', { name: 'Kho học liệu', exact: true }).click()
  await leave(page)
  await expect(page.getByText('Chưa có giáo án đã lưu.')).toBeVisible()
  expect(state.library.lesson).toHaveLength(0)
})

for (const key of ['lesson', 'slide']) {
  const isSlide = key === 'slide'
  const slug = isSlide ? 'slides' : 'lesson-plans'
  const label = isSlide ? 'bộ slide' : 'giáo án'
  test(`${key}: create then detail PUT, reopen, download and confirmed delete use the same saved ID`, async ({ page }) => {
    const state = await setup(page)
    await page.goto(`/create?type=${key}`)
    await fill(page, [key])
    await page.getByLabel('Khối lớp', { exact: true }).selectOption('6')
    await generate(page)
    await panel(page, key).getByRole('button', { name: isSlide ? 'Lưu slide' : 'Lưu giáo án', exact: true }).click()
    await panel(page, key).getByRole('link', { name: 'Mở học liệu đã lưu', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/materials/${slug}/${key}-one$`))
    await expect(page.getByLabel('Khối lớp', { exact: true })).toHaveValue('6')
    await expect(page.getByLabel('Tài liệu nguồn', { exact: true })).toHaveCount(0)
    await page.getByLabel(`Tiêu đề ${label}`, { exact: true }).fill('Học liệu đã cập nhật')
    await page.getByLabel('Khối lớp', { exact: true }).selectOption('12')
    if (isSlide) {
      const canvas = await page.getByTestId('slide-canvas').boundingBox()
      expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 2)
      await page.getByRole('button', { name: 'Slide sau', exact: true }).click()
      await page.getByLabel('Tiêu đề slide 2', { exact: true }).fill('Trang hai đã sửa')
      await expect(page.getByRole('tabpanel', { name: 'Lời giảng', exact: true })).toHaveText('Lời giảng')
      await page.getByRole('tab', { name: 'Gợi ý hình ảnh', exact: true }).click()
      await expect(page.getByRole('tabpanel', { name: 'Gợi ý hình ảnh', exact: true })).toHaveText('Sơ đồ nước')
    } else await page.getByLabel('Nội dung giáo án (Markdown)', { exact: true }).fill(markdown + '\nNội dung đã sửa')
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Đã lưu thay đổi')
    await page.reload()
    await expect(page.getByLabel('Khối lớp', { exact: true })).toHaveValue('12')
    if (isSlide) {
      await page.getByRole('button', { name: 'Slide sau', exact: true }).click()
      await expect(page.getByLabel('Tiêu đề slide 2', { exact: true })).toHaveValue('Trang hai đã sửa')
    } else await expect(page.getByLabel('Nội dung giáo án (Markdown)', { exact: true })).toHaveValue(/Nội dung đã sửa/)
    await page.getByRole('link', { name: 'Quay lại kho học liệu', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Học liệu đã cập nhật', exact: true })).toBeVisible()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: `Tải ${label} Học liệu đã cập nhật`, exact: true }).click()
    expect((await download).suggestedFilename()).toBe(`Học liệu đã cập nhật.${isSlide ? 'pptx' : 'docx'}`)
    await page.getByRole('button', { name: `Xóa ${label} Học liệu đã cập nhật`, exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click()
    expect(state.library[key]).toHaveLength(1)
    await page.getByRole('button', { name: `Xóa ${label} Học liệu đã cập nhật`, exact: true }).click()
    state.deleteStatus = 503
    await page.getByRole('dialog').getByRole('button', { name: `Xóa ${label}`, exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Không thể xóa')
    expect(state.library[key]).toHaveLength(1)
    state.deleteStatus = 204
    await page.getByRole('dialog').getByRole('button', { name: `Xóa ${label}`, exact: true }).click()
    await expect(page.getByText(`Chưa có ${label} đã lưu.`)).toBeVisible()
    expect(state.calls.filter((call) => call.method === 'POST' && call.path === `/api/materials/${slug}`)).toHaveLength(1)
    expect(state.calls.filter((call) => call.method === 'PUT').map((call) => call.path)).toEqual([`/api/materials/${slug}/${key}-one`])
    expect(state.library[isSlide ? 'lesson' : 'slide']).toHaveLength(0)
  })

  test(`${key}: validation and save/export failures retain edits; unsaved download never updates storage`, async ({ page }) => {
    await page.addInitScript(() => {
      window.revokedDownloads = []
      const revoke = URL.revokeObjectURL.bind(URL)
      URL.revokeObjectURL = (url) => { window.revokedDownloads.push(url); return revoke(url) }
    })
    const state = await setup(page, seeded())
    await page.goto(`/materials/${slug}/${key}-one`)
    const editor = page.getByLabel(isSlide ? 'Ý 1 — Slide 1' : 'Nội dung giáo án (Markdown)', { exact: true })
    await editor.fill(' ')
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText(isSlide ? '3–5 ý không rỗng' : 'Vui lòng nhập tiêu đề và nội dung')
    expect(state.calls.filter((call) => call.method === 'PUT')).toHaveLength(0)
    await editor.fill('Chỉnh sửa chưa lưu')
    state.saveStatus = 503
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Không thể lưu')
    await expect(editor).toHaveValue('Chỉnh sửa chưa lưu')
    for (const status of [200, 503]) {
      state.exportJson = true
      state.exportStatus = status
      await page.getByRole('button', { name: isSlide ? 'Tải PPTX' : 'Tải DOCX', exact: true }).click()
      await expect(page.getByRole('alert')).toContainText('Không thể xuất tệp')
      await expect(editor).toHaveValue('Chỉnh sửa chưa lưu')
    }
    state.exportJson = false
    state.exportStatus = 200
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: isSlide ? 'Tải PPTX' : 'Tải DOCX', exact: true }).click()
    await download
    await expect.poll(() => page.evaluate(() => window.revokedDownloads.length)).toBe(1)
    const exported = state.calls.filter((call) => call.path.includes('/export/')).at(-1).payload
    expect(isSlide ? exported.slides[0].bulletPoints[0] : exported.markdownContent).toBe('Chỉnh sửa chưa lưu')
    expect(exported).not.toHaveProperty('khoiLop')
    expect(isSlide ? JSON.parse(state.library.slide[0].cauTrucJson).slides[0].bulletPoints[0] : state.library.lesson[0].noiDungMarkdown).not.toBe('Chỉnh sửa chưa lưu')
    expect(state.calls.filter((call) => call.method === 'POST' && !call.path.includes('/export/'))).toHaveLength(0)
  })
}

test('safe Markdown preview and mobile detail keep headings, lists, tables and cancelled edits', async ({ page }) => {
  await setup(page, seeded())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/materials/lesson-plans/lesson-one')
  const content = '# Tiêu đề\n- **Ý chính**\n\n| Cột A | Cột B |\n| --- | --- |\n| Một | Hai |\n<img src=x onerror="window.injected=true">'
  await page.getByLabel('Nội dung giáo án (Markdown)', { exact: true }).fill(content)
  const preview = page.getByRole('region', { name: 'Xem trước giáo án' })
  await expect(preview.getByRole('heading', { name: 'Tiêu đề', exact: true })).toBeVisible()
  await expect(preview.getByRole('listitem')).toHaveText('Ý chính')
  await expect(preview.getByRole('table')).toContainText('Một')
  await expect(preview.locator('img')).toHaveCount(0)
  expect(await page.evaluate(() => window.injected)).toBeUndefined()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('link', { name: 'Quay lại kho học liệu', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(page.getByLabel('Nội dung giáo án (Markdown)', { exact: true })).toHaveValue(content)
})

test('detail protects Back, logout and refresh without creating material drafts', async ({ page }) => {
  await setup(page, seeded())
  await page.goto('/materials')
  await page.getByRole('link', { name: 'Mở giáo án Giáo án nước', exact: true }).click()
  await page.getByLabel('Tiêu đề giáo án', { exact: true }).fill('Thay đổi cần giữ')
  await page.goBack()
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(page.getByLabel('Tiêu đề giáo án', { exact: true })).toHaveValue('Thay đổi cần giữ')
  await page.getByRole('button', { name: 'Tài khoản giáo viên' }).click()
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await page.getByRole('dialog', { name: 'Đăng xuất khi chưa lưu?' }).getByRole('button', { name: 'Hủy', exact: true }).click()
  const warning = page.waitForEvent('dialog')
  const reload = page.reload()
  const dialog = await warning
  expect(dialog.type()).toBe('beforeunload')
  await dialog.accept()
  await reload
  await expect(page.getByLabel('Tiêu đề giáo án', { exact: true })).toHaveValue('Giáo án nước')
  expect(await page.evaluate(() => JSON.stringify({ local: localStorage, session: sessionStorage }))).not.toContain('Thay đổi cần giữ')
  await page.getByLabel('Tiêu đề giáo án', { exact: true }).fill('Thay đổi trước đăng xuất')
  await page.getByRole('button', { name: 'Tài khoản giáo viên' }).click()
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await page.getByRole('dialog', { name: 'Đăng xuất khi chưa lưu?' }).getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
})

test('loading, retry, forbidden/missing records and anonymous material routes expose no stale editor', async ({ page }) => {
  const state = await setup(page, { ...seeded(), listStatus: 503 })
  await page.goto('/materials')
  await expect(page.getByRole('alert')).toContainText('Không thể tải danh sách')
  await expect(page.getByText('Chưa có giáo án đã lưu.')).toHaveCount(0)
  state.listStatus = 200
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Giáo án nước', exact: true })).toBeVisible()
  for (const [path, label] of [['lesson-plans/lesson-one', 'Nội dung giáo án (Markdown)'], ['slides/slide-one', 'Tiêu đề slide 1']]) {
    for (const status of [403, 404]) {
      state.getStatuses[`/api/materials/${path}`] = status
      await page.goto(`/materials/${path}`)
      await expect(page.getByRole('alert')).toContainText(status === 403 ? 'không có quyền' : 'Không tìm thấy')
      await expect(page.getByLabel(label, { exact: true })).toHaveCount(0)
    }
  }
  await page.addInitScript(() => localStorage.removeItem('quizAi.teacherAccessToken'))
  for (const path of ['/materials', '/materials/lesson-plans/lesson-one', '/materials/slides/slide-one']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login$/)
  }
})

test('changing record during a pending GET aborts it and cannot reveal the old response', async ({ page }) => {
  let release
  const state = await setup(page, { ...seeded(), getGates: { '/api/materials/lesson-plans/lesson-one': new Promise((resolve) => { release = resolve }) } })
  await page.goto('/materials/lesson-plans/lesson-one')
  await expect(page.getByRole('status')).toContainText('Đang tải học liệu')
  const aborted = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/lesson-one'))
  await page.getByRole('link', { name: 'Quay lại kho học liệu', exact: true }).click()
  await aborted
  await page.getByRole('tab', { name: 'Slide', exact: true }).click()
  await page.getByRole('link', { name: 'Mở bộ slide Slide nước', exact: true }).click()
  release()
  await expect(page.getByLabel('Tiêu đề bộ slide', { exact: true })).toHaveValue('Slide nước')
  await expect(page.getByLabel('Nội dung giáo án (Markdown)', { exact: true })).toHaveCount(0)
  expect(state.calls.filter((call) => call.path.includes('/generate-'))).toHaveLength(0)
})

test('saved result link keeps the guard when another result has unsaved changes', async ({ page }) => {
  await setup(page)
  await page.goto('/create')
  await fill(page, ['lesson', 'slide'])
  await generate(page)
  await panel(page, 'lesson').getByRole('button', { name: 'Lưu giáo án', exact: true }).click()
  await panel(page, 'lesson').getByRole('link', { name: 'Mở học liệu đã lưu', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click()
  await tab(page, 'slide').click()
  await expect(panel(page, 'slide').getByLabel('Tiêu đề slide 1', { exact: true })).toHaveValue('Nội dung 1')
  await tab(page, 'lesson').click()
  await panel(page, 'lesson').getByRole('link', { name: 'Mở học liệu đã lưu', exact: true }).click()
  await leave(page)
  await expect(page).toHaveURL(/\/materials\/lesson-plans\/lesson-one$/)
})

test('creation retains upload validation, generation failure, retry and edited content on failed save', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/create')
  await generate(page)
  await expect(page.getByRole('alert')).toContainText('Vui lòng nhập tài liệu')
  await page.getByLabel('Tệp tài liệu (PDF, DOCX, TXT)', { exact: true }).setInputFiles('tests/fixtures/material.pdf')
  await expect(page.getByLabel('Tiêu đề tài liệu', { exact: true })).toHaveValue('material')
  await generate(page)
  await panel(page, 'lesson').getByLabel('Nội dung giáo án (Markdown)', { exact: true }).fill('Nội dung cần giữ')
  state.saveStatus = 503
  await panel(page, 'lesson').getByRole('button', { name: 'Lưu giáo án', exact: true }).click()
  await expect(panel(page, 'lesson').getByRole('alert')).toContainText('Không thể lưu')
  state.statuses.lesson = 503
  await panel(page, 'lesson').getByRole('button', { name: 'Tạo lại giáo án', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await expect(panel(page, 'lesson').getByRole('alert')).toContainText('Dịch vụ AI')
  await expect(panel(page, 'lesson').getByLabel('Nội dung giáo án (Markdown)', { exact: true })).toHaveValue('Nội dung cần giữ')
  expect(state.calls.filter((call) => call.path === paths.lesson)).toHaveLength(2)
})

test('slide creation validates 0/30 counts, keeps the 35s timeout and fits five bullets on mobile', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    window.materialTimeouts = []
    const send = XMLHttpRequest.prototype.send
    XMLHttpRequest.prototype.send = function (...args) { window.materialTimeouts.push(this.timeout); return send.apply(this, args) }
  })
  let release
  const state = await setup(page, { gates: { slide: new Promise((resolve) => { release = resolve }) } })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/create?type=slide')
  await fill(page, ['slide'])
  await page.getByLabel('Số slide', { exact: true }).fill('0')
  await generate(page)
  await expect(page.getByRole('alert')).toContainText('từ 1 đến 30')
  expect(state.calls).toHaveLength(0)
  await page.getByLabel('Số slide', { exact: true }).fill('30')
  await generate(page)
  await expect(panel(page, 'slide').getByRole('status')).toContainText('AI đang tạo')
  await page.clock.fastForward(20000)
  await expect(panel(page, 'slide').getByRole('status')).toContainText('AI đang tạo')
  expect(await page.evaluate(() => window.materialTimeouts)).toContain(35000)
  expect(state.calls.filter((call) => call.path === paths.slide)).toHaveLength(1)
  release()
  await expect(page.getByText('Slide 1 / 30', { exact: true })).toBeVisible()
  const canvas = await page.getByTestId('slide-canvas').boundingBox()
  expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 2)
  const lastPoint = await page.getByLabel('Ý 5 — Slide 1', { exact: true }).boundingBox()
  expect(lastPoint.y + lastPoint.height).toBeLessThanOrEqual(canvas.y + canvas.height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByLabel('Ý 3 — Slide 1', { exact: true }).fill('Ý sửa trên điện thoại')
  await page.getByRole('button', { name: 'Slide sau', exact: true }).click()
  await page.getByRole('button', { name: 'Slide trước', exact: true }).click()
  await expect(page.getByLabel('Ý 3 — Slide 1', { exact: true })).toHaveValue('Ý sửa trên điện thoại')
})
