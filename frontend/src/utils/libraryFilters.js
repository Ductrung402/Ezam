export const grades = Array.from({ length: 12 }, (_, index) => String(index + 1))

export function readLibraryFilters(params) {
  const grade = params.get('grade')
  return { q: params.get('q') || '', grade: ['all', 'none', ...grades].includes(grade) ? grade : 'all' }
}

export function withLibraryFilters(params, changes) {
  const next = new URLSearchParams(params)
  for (const [key, value] of Object.entries(changes)) {
    if (!value || (key === 'grade' && value === 'all')) next.delete(key)
    else next.set(key, value)
  }
  return next
}

export function matchesLibraryItem(title, grade, filters) {
  const value = grade?.trim() || ''
  return title.toLocaleLowerCase().includes(filters.q.trim().toLocaleLowerCase())
    && (filters.grade === 'all' || (filters.grade === 'none' ? !value : value === filters.grade))
}

export const gradeLabel = (value) => value?.trim() ? `Khối ${value.trim()}` : 'Không phân khối'

export function libraryReturnTo(value, path, fallback = path) {
  return typeof value === 'string' && (value === path || value.startsWith(`${path}?`)) ? value : fallback
}
