import { Search } from 'lucide-react'
import { useLayoutEffect, useState } from 'react'
import { grades } from '../utils/libraryFilters.js'

export default function LibraryFilters({ label, filters, onChange, count, total }) {
  // Keep typing immediate while the router updates its query in a transition.
  const [query, setQuery] = useState(filters.q)
  // Sync before the next input event so a stale URL effect cannot erase a keystroke.
  useLayoutEffect(() => { setQuery(filters.q) }, [filters.q])
  return <div className="mb-6 space-y-3">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1"><label htmlFor="library-search" className="mb-2 block text-sm font-medium">{label}</label><div className="relative"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input id="library-search" type="search" className="input-field !pl-10" placeholder={`${label}…`} value={query} onChange={(event) => { setQuery(event.target.value); onChange({ q: event.target.value }) }} /></div></div>
      <div className="sm:w-48"><label htmlFor="library-grade" className="mb-2 block text-sm font-medium">Lọc theo khối</label><select id="library-grade" className="input-field" value={filters.grade} onChange={(event) => onChange({ grade: event.target.value })}><option value="all">Tất cả khối</option>{grades.map((grade) => <option key={grade} value={grade}>Khối {grade}</option>)}<option value="none">Không phân khối</option></select></div>
      <button type="button" className="button-secondary" onClick={() => onChange({ q: '', grade: 'all' })}>Xóa bộ lọc</button>
    </div>
    {count !== undefined && <p aria-live="polite" className="text-sm text-slate-500">{count} / {total} kết quả</p>}
  </div>
}
