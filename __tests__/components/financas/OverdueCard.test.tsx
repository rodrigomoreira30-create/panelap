import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { OverdueCard } from '@/components/financas/OverdueCard'
import { OverdueDetailClient, filterOverdueEntries } from '@/components/financas/OverdueDetailClient'
import type { OverdueEntry } from '@/lib/financas-overdue'

function entry(overrides: Partial<OverdueEntry> = {}): OverdueEntry {
  return {
    itemId: 'i1', financeId: 'f1', eventId: 'ev-1', eventName: 'Casamento Ana', eventDate: '2026-10-10',
    cancelled: false, category: 'cache_musico', categoryLabel: 'Cachê (músico/equipe)', payee: 'André',
    label: 'Bateria — André', amount: 600, paidAmount: 0, pending: 600, referenceDate: '2026-10-10', daysOverdue: 55,
    ...overrides,
  }
}

function mockApi(entries: OverdueEntry[]) {
  const total = entries.reduce((s, e) => s + e.pending, 0)
  const cancelled = entries.filter(e => e.cancelled)
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    data: {
      today: '2026-12-04', entries,
      summary: { total, count: entries.length, cancelledTotal: cancelled.reduce((s, e) => s + e.pending, 0), cancelledCount: cancelled.length },
    },
  }))))
}

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

afterEach(() => vi.unstubAllGlobals())

describe('OverdueCard', () => {
  it('mostra total, quantidade e "Todos os períodos", e abre o detalhamento em nova aba', async () => {
    mockApi([entry(), entry({ itemId: 'i2', pending: 7850, amount: 7850 })])
    renderWithQuery(<OverdueCard bandSlug="banda" />)
    expect(await screen.findByText('R$ 8.450,00')).toBeInTheDocument()
    expect(screen.getByText('2 pagamentos pendentes')).toBeInTheDocument()
    expect(screen.getByText('Todos os períodos')).toBeInTheDocument()
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '/banda/financas/atrasados')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('sem pendências: R$ 0,00 e aviso de que não há vencidos', async () => {
    mockApi([])
    renderWithQuery(<OverdueCard bandSlug="banda" />)
    expect(await screen.findByText('R$ 0,00')).toBeInTheDocument()
    expect(screen.getByText('Nenhuma pendência vencida')).toBeInTheDocument()
  })
})

describe('OverdueDetailClient', () => {
  it('lista os pagamentos com link para o financeiro do evento e sinaliza cancelados', async () => {
    mockApi([entry(), entry({ itemId: 'i2', eventId: 'ev-2', eventName: 'Formatura', cancelled: true, category: 'custom', categoryLabel: 'Custo personalizado', payee: 'Multa', pending: 400, amount: 400 })])
    renderWithQuery(<OverdueDetailClient bandSlug="banda" />)
    const row = (await screen.findByText('Formatura')).closest('tr')!
    expect(within(row).getByText('Evento cancelado')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: /abrir financeiro/i })).toHaveAttribute('href', '/banda/producao/ev-2?tab=financeiro')
  })

  it('pesquisa por músico filtra a tabela e mostra o total filtrado', async () => {
    mockApi([entry(), entry({ itemId: 'i2', payee: 'Som Total', category: 'custom', categoryLabel: 'Custo personalizado', pending: 900, amount: 900 })])
    renderWithQuery(<OverdueDetailClient bandSlug="banda" />)
    await screen.findAllByText('Casamento Ana')
    await userEvent.type(screen.getByLabelText(/buscar/i), 'som total')
    expect(screen.queryByText('André')).not.toBeInTheDocument()
    expect(screen.getByText('Total filtrado')).toBeInTheDocument()
  })
})

describe('filterOverdueEntries', () => {
  const base = { search: '', category: '', month: '', range: '' as const, cancel: 'todos' as const }
  const list = [
    entry({ itemId: 'a', eventDate: '2026-10-10', daysOverdue: 55 }),
    entry({ itemId: 'b', eventDate: '2026-11-25', daysOverdue: 9, category: 'transporte', cancelled: true }),
  ]
  it('filtra por mês/ano, categoria, período de atraso e situação do evento', () => {
    expect(filterOverdueEntries(list, { ...base, month: '2026-11' }).map(e => e.itemId)).toEqual(['b'])
    expect(filterOverdueEntries(list, { ...base, category: 'cache_musico' }).map(e => e.itemId)).toEqual(['a'])
    expect(filterOverdueEntries(list, { ...base, range: '31a60' }).map(e => e.itemId)).toEqual(['a'])
    expect(filterOverdueEntries(list, { ...base, cancel: 'cancelados' }).map(e => e.itemId)).toEqual(['b'])
    expect(filterOverdueEntries(list, { ...base, search: 'ANDRE' })).toHaveLength(2)
  })
})
