/** Marca do Bolicho Serrano: o telhado do bolicho desenhado com a linha da serra. */
export function SeloBolicho({ tamanho = 28, className = "" }: { tamanho?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={tamanho} height={tamanho} className={className} aria-hidden="true">
      <path d="M4 23 14 11l6 7 9-12 15 17" fill="none" stroke="currentColor" strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 23v19h30V23" fill="none" stroke="currentColor" strokeWidth={4} strokeLinejoin="round" />
      <path d="M20 42V32h8v10" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinejoin="round" />
    </svg>
  );
}

export function MarcaBolicho({ tamanho = 24, className = "", compacta = false }: { tamanho?: number; className?: string; compacta?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} aria-label="Bolicho Serrano">
      <SeloBolicho tamanho={tamanho * 1.3} className="text-broto-400" />
      <span className="flex flex-col leading-none">
        <span className="font-marca font-extrabold tracking-[-0.02em] text-folha-950" style={{ fontSize: tamanho * 0.95 }}>Bolicho</span>
        {!compacta && (
          <span className="mt-1 font-semibold uppercase tracking-[0.24em] text-broto-400" style={{ fontSize: tamanho * 0.42 }}>Serrano</span>
        )}
      </span>
    </span>
  );
}
