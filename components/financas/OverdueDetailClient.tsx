'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, ExternalLink } from 'lucide-react'
import { fmt } from '@/lib/financas'
import { formatDateBR } from '@/lib/dashboard-period'
import { OVERDUE_RANGES, type OverdueEntry, type OverdueRangeKey } from '@/lib/financas-overdue'
import { useOverdue } from './OverdueCard'

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

type CancelFilter = 'todos' | 'ativos' | 'cancelados'

const selectClass = 'h-9 rounded-md border border-gray-200 bg-white px-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-300'

function monthLabel(key: string) {
  const [y, m] = key.split('-')
  return `${MONTHS[Number(m) - 1]} ${y}`
}

function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function filterOverdueEntries(
  entries: OverdueEntry[],
  f: { search: string; category: string; month: string; range: '' | OverdueRangeKey; cancel: CancelFilter },
): OverdueEntry[] {
  const q = normalize(f.search.trim())
  const range = OVERDUE_RANGES.find(r => r.key === f.range)
  return entries.filter(e => {
    if (q && !normalize(`${e.eventName} ${e.payee ?? ''} ${e.label}`).includes(q)) return false
    if (f.category && e.category !== f.category) return false
    if (f.month && !e.eventDate.startsWith(f.month)) return false
    if (range && (e.daysOverdue < range.min || e.daysOverdue > range.max)) return false
    if (f.cancel === 'ativos' && e.cancelled) return false
    if (f.cancel === 'cancelados' && !e.cancelled) return false
    return true
  })
}

export function OverdueDetailClient({ bandSlug }: { bandSlug: string }) {
  const { data, isLoading, isError, refetch, isFetching } = useOverdue()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [month, setMonth] = useState('')
  const [range, setRange] = useState<'' | OverdueRangeKey>('')
  const [cancel, setCancel] = useState<CancelFilter>('todos')

  const entries = data?.entries ?? []
  const categories = useMemo(
    () => [...new Map(entries.map(e => [e.category, e.categoryLabel])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')),
    [entries],
  )
  const months = useMemo(() => [...new Set(entries.map(e => e.eventDate.slice(0, 7)))].sort(), [entries])
  const filtered = useMemo(
    () => filterOverdueEntries(entries, { search, category, month, range, cancel }),
    [entries, search, category, month, range, cancel],
  )
  const filteredTotal = filtered.reduce((s, e) => s + e.pending, 0)
  const hasFilter = !!(search || category || month || range || cancel !== 'todos')

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Pagamentos em atraso</h1>
          <p className="text-gray-500 text-sm">
            Despesas não pagas com evento já realizado — todos os períodos
            {isFetching && !isLoading && <span className="ml-2 text-gray-400">· atualizando…</span>}
          </p>
        </div>
        <a href={`/${bandSlug}/financas`} className="text-sm text-gray-600 hover:text-gray-900 underline">
          Ir para o Financeiro Geral
        </a>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-48 text-gray-400 text-sm animate-pulse">Carregando...</div>
      ) : isError || !data ? (
        <div className="flex flex-col items-center justify-center h-48 gap-2 text-sm text-gray-500 border rounded-lg bg-white">
          Não foi possível carregar os pagamentos em atraso.
          <button onClick={() => refetch()} className="underline hover:text-gray-700">Tentar novamente</button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border p-4 bg-red-50 border-red-200">
              <p className="text-xs text-gray-500 mb-1 flex items-center gap-1">
                <AlertTriangle size={12} className="text-red-500" aria-hidden /> Total em atraso
              </p>
              <p className="text-lg font-bold text-red-700 tabular-nums">R$ {fmt(data.summary.total)}</p>
              <p className="text-[11px] text-red-600/80">
                {data.summary.count === 0
                  ? 'Nenhuma pendência vencida'
                  : `${data.summary.count} ${data.summary.count === 1 ? 'pagamento pendente' : 'pagamentos pendentes'}`}
              </p>
            </div>
            {hasFilter && (
              <div className="rounded-lg border p-4 bg-white">
                <p className="text-xs text-gray-500 mb-1">Total filtrado</p>
                <p className="text-lg font-bold text-gray-900 tabular-nums">R$ {fmt(filteredTotal)}</p>
                <p className="text-[11px] text-gray-500">{filtered.length} de {entries.length} pagamentos</p>
              </div>
            )}
            {data.summary.cancelledCount > 0 && (
              <div className="rounded-lg border p-4 bg-white">
                <p className="text-xs text-gray-500 mb-1">De eventos cancelados</p>
                <p className="text-lg font-bold text-gray-900 tabular-nums">R$ {fmt(data.summary.cancelledTotal)}</p>
                <p className="text-[11px] text-gray-500">
                  {data.summary.cancelledCount} pendente(s). O cancelamento não altera despesas: para dispensar, zere o valor no financeiro do evento ou retire o músico da Formação.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar evento, músico ou fornecedor"
              aria-label="Buscar evento, músico ou fornecedor"
              className={`${selectClass} w-full sm:w-72`}
            />
            <select aria-label="Categoria" value={category} onChange={e => setCategory(e.target.value)} className={selectClass}>
              <option value="">Todas as categorias</option>
              {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <select aria-label="Mês do evento" value={month} onChange={e => setMonth(e.target.value)} className={selectClass}>
              <option value="">Todos os meses</option>
              {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
            <select aria-label="Período de atraso" value={range} onChange={e => setRange(e.target.value as '' | OverdueRangeKey)} className={selectClass}>
              <option value="">Qualquer atraso</option>
              {OVERDUE_RANGES.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
            <select aria-label="Situação do evento" value={cancel} onChange={e => setCancel(e.target.value as CancelFilter)} className={selectClass}>
              <option value="todos">Todos os eventos</option>
              <option value="ativos">Só eventos ativos</option>
              <option value="cancelados">Só eventos cancelados</option>
            </select>
            {hasFilter && (
              <button
                onClick={() => { setSearch(''); setCategory(''); setMonth(''); setRange(''); setCancel('todos') }}
                className="text-sm text-gray-500 hover:text-gray-800 underline"
              >
                Limpar filtros
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="flex items-center justify-center h-40 text-gray-400 text-sm border rounded-lg bg-white">
              {entries.length === 0 ? 'Nenhuma despesa vencida em aberto. 🎉' : 'Nenhum pagamento corresponde aos filtros.'}
            </div>
          ) : (
            <div className="relative border rounded-lg bg-white overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Evento</th>
                    <th className="text-left font-medium px-3 py-2 whitespace-nowrap">Data do evento</th>
                    <th className="text-left font-medium px-3 py-2">Categoria</th>
                    <th className="text-left font-medium px-3 py-2">Músico / fornecedor</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Valor original</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Valor pago</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Saldo pendente</th>
                    <th className="text-left font-medium px-3 py-2 whitespace-nowrap">Vencimento</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Dias em atraso</th>
                    <th className="text-left font-medium px-3 py-2">Status</th>
                    <th className="px-3 py-2"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map(e => (
                    <tr key={e.itemId} className="hover:bg-gray-50">
                      <td className="px-3 py-2 text-gray-900">
                        {e.eventName}
                        {e.cancelled && (
                          <span className="ml-2 inline-block rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-gray-600">
                            Evento cancelado
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">{formatDateBR(e.eventDate)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{e.categoryLabel}</td>
                      <td className="px-3 py-2">{e.payee ?? <span className="text-gray-400">—</span>}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(e.amount)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-gray-500">{fmt(e.paidAmount)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-red-700">{fmt(e.pending)}</td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap" title="Data do evento (as despesas não têm vencimento próprio)">
                        {formatDateBR(e.referenceDate)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{e.daysOverdue}</td>
                      <td className="px-3 py-2">
                        <span className="inline-block rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Pendente</span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {e.eventId && (
                          <a
                            href={`/${bandSlug}/producao/${e.eventId}?tab=financeiro`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-blue-700 hover:underline"
                          >
                            Abrir financeiro <ExternalLink size={12} aria-hidden />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-gray-50 text-sm">
                  <tr>
                    <td colSpan={6} className="px-3 py-2 text-gray-500">{filtered.length} pagamento(s)</td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold text-red-700">{fmt(filteredTotal)}</td>
                    <td colSpan={4} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
