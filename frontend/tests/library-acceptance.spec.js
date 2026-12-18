import { test, expect } from '@playwright/test'
import { setup, fill, generate, panel, tab, markdown } from './fixtures/teacherCreate.js'

for (const width of [1440, 390]) {
  test(`acceptance at ${width}px: create three types, update grades, filter, download/delete and capture UI`, async ({ page }) => {
    const state = await setup(page)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setViewportSize({ width, height: width > 500 ? 1000 : 844 })
    const capture = async (name) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: `../Docs/screenshots/library-search/${name}-${width}.png`, fullPage: true })
    }
    const openLibrary = async (label) => {
      if (width < 768) await page.getByRole('button', { name: 'Mở menu giáo viên', exact: true }).click()
      await page.getByRole('link', { name: label, exact: true }).click()
    }
    await page.goto('/create?type=slide')
    await fill(page, ['slide'])
    await page.getByLabel('Khối lớp', { exact: true }).selectOption('6')
    await capture('create-slide')
    await fill(page, ['lesson', 'slide', 'exam'])
    await generate(page)
    for (const [key, grade] of [['lesson', '1'], ['slide', '12'], ['exam', '6']]) {
      await tab(page, key).click()
      await panel(page, key).getByLabel('Khối lớp', { exact: true }).selectOption(grade)
      await panel(page, key).getByRole('button', { name: key === 'exam' ? 'Lưu vào kho đề' : key === 'slide' ? 'Lưu slide' : 'Lưu giáo án', exact: true }).click()
      await expect(panel(page, key).getByRole('status')).toContainText('Đã lưu')
    }
    expect(state.records.lesson.khoiLop).toBe('1')
    expect(state.records.slide.khoiLop).toBe('12')
    expect(state.records.exam.khoi).toBe('6')
    await tab(page, 'slide').click()
    await capture('preview-slide')
    await panel(page, 'slide').getByRole('link', { name: 'Mở học liệu đã lưu', exact: true }).click()
    await expect(page).toHaveURL(/\/materials\/slides\/slide-one$/)
    await expect(page.locator('select#khoi:visible')).toHaveValue('12')

    for (const [key, slug, label, contentLabel] of [
      ['slide', 'slides', 'bộ slide', 'Ý 1 — Slide 1'],
      ['lesson', 'lesson-plans', 'giáo án', 'Nội dung giáo án (Markdown)'],
    ]) {
      if (key === 'lesson') {
        await openLibrary('Kho học liệu')
        await page.getByRole('tab', { name: 'Giáo án', exact: true }).click()
        await page.getByRole('link', { name: `Mở ${label} Bài học về nước`, exact: true }).click()
      }
      await expect(page).toHaveURL(new RegExp(`/materials/${slug}/${key}-one$`))
      await page.locator('select#khoi:visible').selectOption('6')
      await page.getByLabel(contentLabel, { exact: true }).fill(key === 'lesson' ? markdown + '\nNội dung nghiệm thu' : 'Nội dung nghiệm thu')
      await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Đã lưu thay đổi' })).toBeVisible()
      await capture(`detail-${key}`)
      await page.getByRole('link', { name: 'Quay lại kho học liệu', exact: true }).click()
      await page.getByRole('searchbox', { name: 'Tìm học liệu theo tên' }).fill('nước')
      await page.getByLabel('Lọc theo khối', { exact: true }).selectOption('6')
      await expect(page.getByText('1 / 1 kết quả', { exact: true })).toBeVisible()
      await capture(`library-${key}`)
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: `Tải ${label} Bài học về nước`, exact: true }).click()
      expect((await download).suggestedFilename()).toBe(`Bài học về nước.${key === 'slide' ? 'pptx' : 'docx'}`)
      await page.getByRole('button', { name: `Xóa ${label} Bài học về nước`, exact: true }).click()
      await page.getByRole('dialog').getByRole('button', { name: `Xóa ${label}`, exact: true }).click()
      await expect(page.getByText(`Chưa có ${label} đã lưu.`, { exact: true })).toBeVisible()
      expect(state.library[key]).toHaveLength(0)
    }

    await openLibrary('Kho đề thi')
    await page.getByRole('link', { name: 'Sửa đề Bài học về nước', exact: true }).click()
    await page.locator('select#khoi:visible').selectOption('12')
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Đã lưu thay đổi' })).toBeVisible()
    await page.getByRole('link', { name: 'Kho đề thi', exact: true }).last().click()
    await page.getByRole('searchbox', { name: 'Tìm đề thi theo tên' }).fill('nước')
    await page.getByLabel('Lọc theo khối', { exact: true }).selectOption('12')
    await expect(page.getByText('1 / 1 kết quả', { exact: true })).toBeVisible()
    await capture('library-exam')
    await page.getByRole('button', { name: 'Xóa đề Bài học về nước', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Xóa đề thi', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Kho đề đang trống' })).toBeVisible()
    expect(state.library.exam).toHaveLength(0)
    expect(state.calls.filter((call) => call.method === 'POST' && ['/api/exams', '/api/materials/lesson-plans', '/api/materials/slides'].includes(call.path))).toHaveLength(3)
    expect(errors).toEqual([])
  })
}

test('switching teacher identity removes the previous filtered library and saved record content', async ({ page }) => {
  const state = await setup(page, { library: { lesson: [{ idGiaoAn: 'owned', idGv: 'owner', tieuDe: 'Tài liệu của giáo viên trước', khoiLop: '6', noiDungMarkdown: markdown, ngayTao: '2026-10-30' }], slide: [], exam: [] } })
  await page.goto('/materials?tab=lessons&grade=6')
  await expect(page.getByRole('heading', { name: 'Tài liệu của giáo viên trước', exact: true })).toBeVisible()
  state.teacher = { id_gv: 'other', email: 'other@example.com', ho_ten: 'Giáo viên khác', truong: null, tinh: null }
  state.library = { lesson: [], slide: [], exam: [] }
  await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'quizAi.teacherAccessToken' })))
  await expect(page.getByText('Chưa có giáo án đã lưu.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tài liệu của giáo viên trước', exact: true })).toHaveCount(0)
  expect(state.calls.every((call) => call.method === 'GET')).toBe(true)
})
