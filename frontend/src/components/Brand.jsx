export default function Brand({ compact = false }) {
  return (
    <span className="inline-flex items-center gap-3">
      <img src="/logo.svg" width={compact ? 32 : 40} height={compact ? 32 : 40} alt="" aria-hidden="true" className="shrink-0" />
      <span className="text-xl font-bold tracking-tight text-brand-700">Ezam</span>
    </span>
  )
}
