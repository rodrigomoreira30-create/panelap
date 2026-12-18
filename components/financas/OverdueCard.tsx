'use client'

import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { fmt } from '@/lib/financas'
import { OVERDUE_QUERY_KEY, type OverdueEntry, type OverdueSummary } from '@/lib/financas-overdue'

export type OverdueResponse = { today: string; summary: OverdueSummary; entries: OverdueEntry[] }

export async function fetchOverdue(): Promise<OverdueResponse> {
  const res = await fetch('/api/financas/atrasados')
  if (!res.ok) throw new Error('Falha ao carregar pagamentos em atraso')
  return (await res.json()).data
}

/** Mesma consulta no card e no detalhamento. Sempre "stale": ao voltar para a aba
 *  (depois de marcar pagamentos no Financeiro do evento em outra aba) o valor é
 *  recarregado sozinho, sem recarregar a página — o mês e a rolagem ficam como estavam. */
export function useOverdue() {
  return useQuery({
    queryKey: OVERDUE_QUERY_KEY,
    queryFn: fetchOverdue,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
}

export function OverdueCard({ bandSlug }: { bandSlug: string }) {
  const { data, isLoading, isError } = useOverdue()
  const summary = data?.summary

  return (
    <a
      href={`/${bandSlug}/financas/atrasados`}
      target="_blank"
      rel="noopener noreferrer"
      title="Abrir detalhamento dos pagamentos em atraso em nova aba"
      className="block rounded-lg border p-4 bg-red-50 border-red-200 hover:border-red-300 hover:bg-red-100/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
    >
      <p className="text-xs text-gray-500 mb-1 flex items-center gap-1">
        <AlertTriangle size={12} className="text-red-500 shrink-0" aria-hidden />
        Pagamentos em atraso
      </p>
      {isLoading ? (
        <p className="text-sm font-bold leading-snug text-red-300 animate-pulse">R$ …</p>
      ) : isError || !summary ? (
        <p className="text-xs text-red-600">Não foi possível carregar</p>
      ) : (
        <>
          <p className="text-sm font-bold leading-snug text-red-700 tabular-nums">R$ {fmt(summary.total)}</p>
          <p className="text-[11px] text-red-600/80 mt-0.5">
            {summary.count === 0
              ? 'Nenhuma pendência vencida'
              : `${summary.count} ${summary.count === 1 ? 'pagamento pendente' : 'pagamentos pendentes'}`}
          </p>
        </>
      )}
      <p className="text-[10px] uppercase tracking-wide text-gray-400 mt-1">Todos os períodos</p>
    </a>
  )
}
