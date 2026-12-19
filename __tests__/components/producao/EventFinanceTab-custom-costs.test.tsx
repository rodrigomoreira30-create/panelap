import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EventFinanceTab } from '@/components/producao/EventFinanceTab'
import { computeEventFinance, type EventFinanceData, type FinanceItemData } from '@/lib/financas'
import { OVERDUE_QUERY_KEY } from '@/lib/financas-overdue'

function item(o: Partial<FinanceItemData>): FinanceItemData {
  return { id: o.category!, finance_id: 'fin-1', category: 'outros', label: '', amount: 0, paid: false, notes: null,
    percent_of_revenue: null, is_overridden: false, event_musician_id: null, ...o }
}

// Banco simulado em memória: GET devolve o estado atual, PATCH altera — como a API real.
function setup(items: FinanceItemData[]) {
  const db: EventFinanceData = {
    id: 'fin-1', event_id: 'ev-1', name: 'Raquel e Christian', client: null, product: null,
    event_date: '2026-07-04T00:00:00.000Z', expected_revenue: 42000, received_amount: 10000, legacy_received: 10000, notes: null,
    items, payments: [],
  }
  const patches: { url: string; body: any }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body)); patches.push({ url, body })
      const it = db.items.find(i => url.endsWith(`/items/${i.id}`))!
      Object.assign(it, body)
      return new Response(JSON.stringify({ data: it }))
    }
    const snap = structuredClone(db)
    return new Response(JSON.stringify({ data: snap, totals: computeEventFinance(snap) }))
  }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const view = render(<QueryClientProvider client={client}><EventFinanceTab eventoId="ev-1" /></QueryClientProvider>)
  return { db, patches, invalidate, view, client }
}

const legacy = () => [
  item({ category: 'pro_labore', label: 'Pró-labore' }),
  item({ category: 'cantor_1', label: 'Cantor 1', amount: 800 }),
  item({ category: 'cantor_2', label: 'Cantor 2', amount: 700 }),
  item({ category: 'baixista', label: 'Baixista' }),
  item({ category: 'transporte', label: 'Transporte' }),
]

afterEach(() => vi.unstubAllGlobals())

describe('EventFinanceTab — Custos personalizados (registros legados)', () => {
  it('Teste 1: Cantor 1 e Cantor 2 aparecem no evento; total R$ 1.500 e custos do evento inalterados', async () => {
    setup(legacy())
    const section = await screen.findByTestId('custom-costs')
    expect(within(section).getByText('Cantor 1')).toBeInTheDocument()
    expect(within(section).getByText('Cantor 2')).toBeInTheDocument()
    expect(within(section).queryByText('Baixista')).not.toBeInTheDocument() // zerado, não é obrigação
    expect(within(section).getByText('Total: R$ 1.500,00 · Pendente: R$ 1.500,00')).toBeInTheDocument()
    expect(screen.getByText('R$ 1.500,00', { selector: 'p.text-sm.font-bold' })).toBeInTheDocument() // card Custos
  })

  it('Testes 2–4 e 10: marca/desmarca o próprio registro, preserva o valor, persiste e invalida o indicador de atraso', async () => {
    const { db, patches, invalidate } = setup(legacy())
    const section = await screen.findByTestId('custom-costs')
    const row = within(section).getByText('Cantor 1').closest('div.border')! as HTMLElement
    await userEvent.click(within(row).getByRole('button', { name: 'Marcar como pago' }))

    await waitFor(() => expect(patches).toHaveLength(1), { timeout: 2000 })
    expect(patches[0]).toEqual({ url: '/api/financas/fin-1/items/cantor_1', body: { paid: true } })
    expect(db.items.find(i => i.id === 'cantor_1')).toMatchObject({ paid: true, amount: 800, label: 'Cantor 1', event_musician_id: null })
    expect(db.items).toHaveLength(5) // nenhum registro criado
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: OVERDUE_QUERY_KEY }))
    await waitFor(() => expect(within(screen.getByTestId('custom-costs')).getByText('Total: R$ 1.500,00 · Pendente: R$ 700,00')).toBeInTheDocument())

    const row2 = within(screen.getByTestId('custom-costs')).getByText('Cantor 1').closest('div.border')! as HTMLElement
    await userEvent.click(within(row2).getByRole('button', { name: 'Marcar como não pago' }))
    await waitFor(() => expect(patches).toHaveLength(2), { timeout: 2000 })
    expect(patches[1].body).toEqual({ paid: false })
    await waitFor(() => expect(within(screen.getByTestId('custom-costs')).getByText('Total: R$ 1.500,00 · Pendente: R$ 1.500,00')).toBeInTheDocument())
  })

  it('Teste 5: evento na estrutura atual não mostra a seção (sem duplicidade)', async () => {
    setup([
      item({ category: 'pro_labore', label: 'Pró-labore', amount: 500 }),
      item({ category: 'cache_musico', label: 'Bateria — André', amount: 600, event_musician_id: 'em1' }),
      item({ category: 'transporte', label: 'Carro 1', amount: 300 }),
    ])
    await screen.findByText('Bateria — André')
    expect(screen.queryByTestId('custom-costs')).not.toBeInTheDocument()
  })
})
