export function getMaterialContentError(values, isSlide) {
  if (!values.tieuDe.trim() || (isSlide ? !values.deck?.slides?.length : !values.noiDungMarkdown.trim())) return `Vui lòng nhập tiêu đề và nội dung ${isSlide ? 'bộ slide' : 'giáo án'}.`
  if (isSlide && values.deck.slides.some((slide) => !slide.title.trim() || slide.bulletPoints.length < 3 || slide.bulletPoints.length > 5 || slide.bulletPoints.some((point) => !point.trim()))) return 'Mỗi slide cần tiêu đề và 3–5 ý không rỗng.'
  return ''
}
