import { test, expect } from '@playwright/test'

for (const width of [1440, 390, 360]) {
  test(`Ezam branding and shared SVG load at ${width}px on public routes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    for (const path of ['/login', '/register', '/join']) {
      await page.goto(path)
      await expect(page).toHaveTitle('Ezam · Thi trực tuyến')
      const logo = page.locator('img[src="/logo.svg"]:visible')
      await expect(logo).toHaveCount(1)
      await expect(logo).toHaveAttribute('alt', '')
      await expect.poll(() => logo.evaluate((element) => element.complete && element.naturalWidth)).toBe(40)
      await expect(logo).toHaveCSS('width', '40px')
      await expect(logo).toHaveCSS('height', '40px')
      await expect(page.locator('body')).not.toContainText(/Quiz AI|QuizAI|EZam/)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      if (path === '/login') {
        await expect(page.locator('aside')).toHaveCount(0)
        for (const text of ['Một nơi để bắt đầu những bài học tốt hơn', 'Mỗi câu hỏi, một khám phá', 'Học hỏi bắt đầu từ sự tò mò', 'Khơi mở kiến thức mới']) {
          await expect(page.getByText(text, { exact: false })).toHaveCount(0)
        }
        const form = await page.locator('form').boundingBox()
        expect(Math.abs(form.x + form.width / 2 - width / 2)).toBeLessThan(1)
      } else if (path === '/register' && width === 1440) {
        await expect(page.locator('aside')).toBeVisible()
      }
    }
    await expect(page.getByRole('link', { name: 'Ezam — Vào phòng thi' })).toHaveAttribute('href', '/join')
    const favicon = page.locator('link[rel="icon"]')
    await expect(favicon).toHaveAttribute('href', '/logo.svg')
    const response = await page.request.get(await favicon.getAttribute('href'))
    expect(response.ok()).toBe(true)
    const svg = await response.text()
    expect(svg).toContain('viewBox="0 0 40 40"')
    expect(svg).toContain('fill="#66FF99"')
    expect(svg).toContain('fill="#14532D"')
    expect(svg).not.toContain('#50C878')
  })
}
