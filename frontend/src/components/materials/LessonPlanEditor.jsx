function inline(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part)
}

// shortcut: preview supports headings, bold, bullets and tables, use a Markdown renderer when richer syntax is needed.
function MarkdownPreview({ content }) {
  const lines = content.split('\n')
  const blocks = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim()
    if (!line) continue
    const heading = /^(#{1,3})\s+(.+)$/.exec(line)
    if (heading) {
      const Heading = `h${heading[1].length + 1}`
      blocks.push(<Heading key={index} className="mt-5 text-lg font-semibold">{inline(heading[2])}</Heading>)
    } else if (/^\|.*\|$/.test(line)) {
      const rows = []
      const key = index
      while (index < lines.length && /^\|.*\|$/.test(lines[index].trim())) {
        const cells = lines[index].trim().slice(1, -1).split('|').map((cell) => cell.trim())
        if (!cells.every((cell) => /^:?-+:?$/.test(cell))) rows.push(cells)
        index += 1
      }
      index -= 1
      blocks.push(<div key={key} className="my-3 overflow-x-auto"><table className="w-full border-collapse text-sm"><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex} className="border border-slate-200 p-2 align-top">{inline(cell)}</td>)}</tr>)}</tbody></table></div>)
    } else if (/^[-*+]\s+/.test(line)) {
      const key = index
      const items = []
      while (index < lines.length && /^[-*+]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*+]\s+/, ''))
        index += 1
      }
      index -= 1
      blocks.push(<ul key={key} className="my-2 list-disc space-y-1 pl-5">{items.map((item, itemIndex) => <li key={itemIndex}>{inline(item)}</li>)}</ul>)
    } else {
      blocks.push(<p key={index} className="my-2 whitespace-pre-wrap break-words">{inline(line)}</p>)
    }
  }
  return blocks
}

export default function LessonPlanEditor({ value, onChange, disabled }) {
  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-2">
      <div className="min-w-0">
        <label htmlFor="lesson-markdown" className="mb-2 block text-sm font-medium">Nội dung giáo án (Markdown)</label>
        <textarea id="lesson-markdown" rows={22} className="input-field font-mono text-sm leading-6" value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} />
      </div>
      <section aria-label="Xem trước giáo án" className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-5 text-sm leading-7">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Xem trước giáo án</h2>
        {value.trim() ? <MarkdownPreview content={value} /> : <p className="mt-4 text-slate-500">Nhập hoặc sinh giáo án để xem trước.</p>}
      </section>
    </div>
  )
}
