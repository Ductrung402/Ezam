import { test, expect } from '@playwright/test'
import { setup, markdown, question } from './fixtures/teacherCreate.js'

const rows = [['Nước cơ bản', '6'], ['Ôn tập NƯỚC', '6'], ['Nước nâng cao', '12'], ['Nước tự do', null], ['Không phân loại', ''], ['Không phân loại trắng', '   '], ['Nước cũ', 'legacy'], ['Nước khởi đầu', '1']]
const deck = (title) => ({ title, slides: [{ slideNumber: 1, title, layoutType: 'TITLE_CONTENT', bulletPoints: ['Nước là H2O', 'Nước có ba trạng thái', 'Nước cần cho sự sống'] }] })
export function searchLibrary() {
  return Object.fromEntries(['exam', 'lesson', 'slide'].map((key) => [key, rows.map(([title, grade], index) => ({
    idGv: 'owner', ngayTao: '2026-10-30',
    ...(key === 'exam' ? { idDeThi: `${key}-${index}`, tenDeThi: title, khoi: grade, soLuongCauHoi: 1, kieuTaiLieu: 'TEXT', noiDungTaiLieu: 'Tài liệu nguồn', cauHoiList: [question] }
      : key === 'lesson' ? { idGiaoAn: `${key}-${index}`, tieuDe: title, khoiLop: grade, noiDungMarkdown: markdown }
        : { idSlide: `${key}-${index}`, tieuDe: title, khoiLop: grade, tongSoSlide: 1, cauTrucJson: JSON.stringify(deck(title)) }),
  }))]))
}

const configs = [
  { key: 'exam', path: '/exams', label: 'đề', nameLabel: 'Tìm đề thi theo tên', deleteLabel: 'Xóa đề thi' },
  { key: 'lesson', path: '/materials?tab=lessons', label: 'giáo án', nameLabel: 'Tìm học liệu theo tên', deleteLabel: 'Xóa giáo án' },
  { key: 'slide', path: '/materials?tab=slides', label: 'bộ slide', nameLabel: 'Tìm học liệu theo tên', deleteLabel: 'Xóa bộ slide' },
]
const filteredPath = (config) => `${config.path}${config.path.includes('?') ? '&' : '?'}q=N%C6%B0%E1%BB%9Bc&grade=6`
const count = (page, n, total = 8) => expect(page.getByText(`${n} / ${total} kết quả`, { exact: true })).toBeVisible()

for (const config of configs) {
  test(`${config.key}: name, grade, AND, unclassified, legacy and reset filter locally without extra requests`, async ({ page }) => {
    const state = await setup(page, { library: searchLibrary() })
    await page.goto(config.path)
    await expect(page.getByText(config.key === 'exam' ? 'Những câu hỏi và đề thi do bạn xây dựng.' : 'Giáo án và slide bạn đã lưu, sẵn sàng để xem, chỉnh sửa và sử dụng.')).toHaveCount(0)
    await count(page, 8)
    const requests = state.calls.length
    const search = page.getByRole('searchbox', { name: config.nameLabel })
    const grade = page.getByLabel('Lọc theo khối', { exact: true })
    await search.fill('  nƯỚc ')
    await count(page, 6)
    await grade.selectOption('6')
    await count(page, 2)
    await grade.selectOption('12')
    await count(page, 1)
    await expect(page.getByRole('heading', { name: 'Nước nâng cao', exact: true })).toBeVisible()
    await grade.selectOption('none')
    await count(page, 1)
    await search.fill('')
    await count(page, 3)
    await grade.selectOption('1')
    await count(page, 1)
    await grade.selectOption('all')
    await count(page, 8)
    await expect(page.getByRole('heading', { name: 'Nước cũ', exact: true })).toBeVisible()
    await search.fill('nuoc')
    await count(page, 0)
    await expect(page.getByText(config.key === 'exam' ? 'Không có đề thi phù hợp.' : 'Không có học liệu phù hợp.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click()
    await count(page, 8)
    expect(new URL(page.url()).searchParams.get('tab')).toBe(config.key === 'exam' ? null : config.key === 'slide' ? 'slides' : 'lessons')
    expect(state.calls).toHaveLength(requests)
    expect(state.library[config.key][6][config.key === 'exam' ? 'khoi' : 'khoiLop']).toBe('legacy')
    expect(state.library[config.key][5][config.key === 'exam' ? 'khoi' : 'khoiLop']).toBe('   ')
  })

  test(`${config.key}: bookmarked filters reload, survive detail/update/back and recompute after deletion`, async ({ page }) => {
    const state = await setup(page, { library: searchLibrary() })
    await page.goto(filteredPath(config))
    await count(page, 2)
    await page.reload()
    await count(page, 2)
    await page.getByRole('link', { name: `${config.key === 'exam' ? 'Xem đề' : `Mở ${config.label}`} Nước cơ bản`, exact: true }).click()
    if (config.key === 'exam') await page.getByRole('link', { name: 'Chỉnh sửa đề', exact: true }).click()
    await page.getByLabel('Khối lớp', { exact: true }).selectOption('12')
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Đã lưu thay đổi' })).toBeVisible()
    await page.reload()
    await page.getByRole('link', { name: config.key === 'exam' ? 'Kho đề thi' : 'Quay lại kho học liệu', exact: true }).last().click()
    await count(page, 1)
    expect(new URL(page.url()).searchParams.get('q')).toBe('Nước')
    expect(new URL(page.url()).searchParams.get('grade')).toBe('6')
    await expect(page.getByRole('heading', { name: 'Nước cơ bản', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: `Xóa ${config.label} Ôn tập NƯỚC`, exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: config.deleteLabel, exact: true }).click()
    await count(page, 0, 7)
    await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click()
    await count(page, 7, 7)
    expect(state.calls.filter((call) => call.path.includes('/generate-') || call.path.includes('/preview-ai'))).toHaveLength(0)
  })

  test(`${config.key}: typing replaces history and browser Back restores the preceding page`, async ({ page }) => {
    const state = await setup(page, { library: searchLibrary() })
    await page.goto('/dashboard')
    await page.getByRole('link', { name: config.key === 'exam' ? 'Kho đề thi' : 'Kho học liệu', exact: true }).click()
    if (config.key === 'slide') await page.getByRole('tab', { name: 'Slide', exact: true }).click()
    await count(page, 8)
    const before = await page.evaluate(() => history.length)
    const requests = state.calls.length
    await page.getByRole('searchbox', { name: config.nameLabel }).pressSequentially('Nước')
    await expect(page.getByRole('searchbox', { name: config.nameLabel })).toHaveValue('Nước')
    await count(page, 6)
    expect(await page.evaluate(() => history.length)).toBe(before)
    expect(state.calls).toHaveLength(requests)
    await page.getByRole('link', { name: `${config.key === 'exam' ? 'Xem đề' : `Mở ${config.label}`} Nước cơ bản`, exact: true }).click()
    await page.goBack()
    await count(page, 6)
    await expect(page.getByRole('searchbox', { name: config.nameLabel })).toHaveValue('Nước')
    await page.goBack()
    await expect(page).toHaveURL(config.key === 'slide' ? /\/materials$/ : /\/dashboard$/)
  })
}

test('material tabs keep both filters, reset keeps tab, invalid URL values have safe defaults', async ({ page }) => {
  const state = await setup(page, { library: searchLibrary() })
  await page.goto('/materials?tab=lessons&q=N%C6%B0%E1%BB%9Bc&grade=12')
  await count(page, 1)
  await page.getByRole('tab', { name: 'Slide', exact: true }).click()
  await count(page, 1)
  await expect(page.getByRole('searchbox')).toHaveValue('Nước')
  await expect(page.getByLabel('Lọc theo khối', { exact: true })).toHaveValue('12')
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click()
  await count(page, 8)
  await expect(page.getByRole('tab', { name: 'Slide', exact: true })).toHaveAttribute('aria-selected', 'true')
  await page.goto('/materials?tab=unknown&grade=06')
  await count(page, 8)
  await expect(page.getByRole('tab', { name: 'Giáo án', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByLabel('Lọc theo khối', { exact: true })).toHaveValue('all')
  await page.goto('/exams?grade=not-a-grade')
  await count(page, 8)
  await expect(page.getByLabel('Lọc theo khối', { exact: true })).toHaveValue('all')
  expect(state.calls.every((call) => call.method === 'GET')).toBe(true)
})

test('failed list retries keep filters and never show empty or no-match states as loading errors', async ({ page }) => {
  const state = await setup(page, { library: searchLibrary(), listStatus: 503 })
  for (const path of ['/exams?q=Nước&grade=6', '/materials?tab=slides&q=Nước&grade=6']) {
    state.listStatus = 503
    await page.goto(path)
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByText('0 / 0 kết quả', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Không có học liệu phù hợp.', { exact: true })).toHaveCount(0)
    state.listStatus = 200
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click()
    await count(page, 2)
    await expect(page.getByRole('searchbox')).toHaveValue('Nước')
    await expect(page.getByLabel('Lọc theo khối', { exact: true })).toHaveValue('6')
  }
})

for (const width of [360, 390]) {
  test(`filters at ${width}px support long names and keyboard without horizontal overflow`, async ({ page }) => {
    const library = searchLibrary()
    library.slide[0].tieuDe = 'NướcVàĐờiSống'.repeat(20)
    await setup(page, { library })
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/materials?tab=slides')
    await count(page, 8)
    const grade = page.getByLabel('Lọc theo khối', { exact: true })
    await grade.focus()
    await grade.press('Home')
    await grade.press('ArrowDown')
    await expect(grade).toHaveValue('1')
    await count(page, 1)
    await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click()
    await count(page, 8)
    await page.getByRole('tab', { name: 'Slide', exact: true }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('tab', { name: 'Giáo án', exact: true })).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.goto('/exams?grade=12')
    await count(page, 1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

test('detail return links reject destinations outside their own library', async ({ page }) => {
  await setup(page, { library: searchLibrary() })
  for (const [path, expected] of [['/materials/slides/slide-0', '/materials?tab=slides'], ['/exams/exam-0', '/exams']]) {
    await page.goto(path)
    await page.evaluate(() => history.replaceState({ ...history.state, usr: { returnTo: 'https://example.com/elsewhere' } }, ''))
    await page.reload()
    await expect(page.getByRole('link', { name: path.startsWith('/materials') ? 'Quay lại kho học liệu' : 'Kho đề thi', exact: true }).last()).toHaveAttribute('href', expected)
  }
})
