import { describe, it, expect } from 'vitest'
import {
  computeOverdueEntries,
  summarizeOverdue,
  type OverdueFinance,
} from '@/lib/financas-overdue'
import { calcTotals, type FinanceItemData } from '@/lib/financas'

const TODAY = '2026-12-04'

function item(overrides: Partial<FinanceItemData> = {}): FinanceItemData {
  return {
    id: 'item-1', finance_id: 'fin-1', category: 'pro_labore', label: 'Pró-labore',
    amount: 0, paid: false, notes: null, percent_of_revenue: null, is_overridden: false,
    event_musician_id: null,
    ...overrides,
  }
}

function finance(overrides: Partial<OverdueFinance> = {}): OverdueFinance {
  return {
    id: 'fin-1', event_id: 'ev-1', name: 'Casamento Ana', client: null, product: null,
    event_date: '2026-11-20T00:00:00.000Z', expected_revenue: 10000, received_amount: 0, legacy_received: 0,
    notes: null, items: [], payments: [], cancelled: false,
    ...overrides,
  }
}

const cache600 = (paid: boolean) =>
  item({ id: 'c1', category: 'cache_musico', label: 'Bateria — André', amount: 600, paid, event_musician_id: 'em-1' })

describe('computeOverdueEntries — regra de atraso', () => {
  it('Teste 1: evento passado com cachê de R$ 600 não pago entra no indicador', () => {
    const entries = computeOverdueEntries([finance({ items: [cache600(false)] })], TODAY)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      itemId: 'c1', pending: 600, amount: 600, paidAmount: 0, payee: 'André',
      categoryLabel: 'Cachê (músico/equipe)', referenceDate: '2026-11-20', daysOverdue: 14,
    })
    expect(summarizeOverdue(entries)).toMatchObject({ total: 600, count: 1 })
  })

  it('Teste 2: cachê marcado como pago não entra', () => {
    expect(computeOverdueEntries([finance({ items: [cache600(true)] })], TODAY)).toEqual([])
  })

  it('Teste 3: evento futuro não entra só por estar pendente', () => {
    const f = finance({ event_date: '2026-12-20T00:00:00.000Z', items: [item({ amount: 800 })] })
    expect(computeOverdueEntries([f], TODAY)).toEqual([])
  })

  it('evento de hoje ainda não está atrasado; atrasa a partir do dia seguinte', () => {
    const today = finance({ event_date: '2026-12-04T00:00:00.000Z', items: [item({ amount: 800 })] })
    const yesterday = finance({ id: 'fin-2', event_date: '2026-12-03T00:00:00.000Z', items: [item({ id: 'i2', finance_id: 'fin-2', amount: 800 })] })
    const entries = computeOverdueEntries([today, yesterday], TODAY)
    expect(entries.map(e => e.financeId)).toEqual(['fin-2'])
    expect(entries[0].daysOverdue).toBe(1)
  })

  it('Teste 5: soma pendências de todos os meses (out + nov), não só do mês exibido', () => {
    const out = finance({ id: 'f-out', event_date: '2026-10-10T00:00:00.000Z', items: [item({ id: 'a', finance_id: 'f-out', amount: 1200 })] })
    const nov = finance({ id: 'f-nov', event_date: '2026-11-10T00:00:00.000Z', items: [item({ id: 'b', finance_id: 'f-nov', amount: 2500 })] })
    const dez = finance({ id: 'f-dez', event_date: '2026-12-02T00:00:00.000Z', items: [item({ id: 'c', finance_id: 'f-dez', amount: 750 })] })
    const summary = summarizeOverdue(computeOverdueEntries([dez, nov, out], TODAY))
    expect(summary).toMatchObject({ total: 4450, count: 3 })
  })

  it('Testes 6 e 7: marcar como pago remove; desmarcar volta a incluir', () => {
    const pendente = finance({ items: [cache600(false), item({ id: 'x', amount: 7850 })] })
    expect(summarizeOverdue(computeOverdueEntries([pendente], TODAY)).total).toBe(8450)
    const pago = finance({ items: [cache600(true), item({ id: 'x', amount: 7850 })] })
    expect(summarizeOverdue(computeOverdueEntries([pago], TODAY)).total).toBe(7850)
    expect(summarizeOverdue(computeOverdueEntries([pendente], TODAY)).total).toBe(8450)
  })

  it('Teste 8: transporte individualizado conta cada carro pelo seu status, sem duplicar o total', () => {
    const f = finance({
      items: [
        item({ id: 'car1', category: 'transporte', label: 'Carro 1', amount: 300, paid: true }),
        item({ id: 'car2', category: 'transporte', label: 'Carro 2', amount: 350 }),
        item({ id: 'car3', category: 'transporte', label: 'Carro 3', amount: 250 }),
      ],
    })
    const entries = computeOverdueEntries([f], TODAY)
    expect(entries.map(e => e.itemId)).toEqual(['car2', 'car3'])
    expect(entries.map(e => e.payee)).toEqual(['Carro 2', 'Carro 3'])
    expect(summarizeOverdue(entries)).toMatchObject({ total: 600, count: 2 })
  })

  it('não inclui valores zerados (itens padrão nunca preenchidos)', () => {
    const f = finance({ items: [item({ amount: 0 }), item({ id: 'h', category: 'hospedagem', label: 'Hospedagem', amount: 0 })] })
    expect(computeOverdueEntries([f], TODAY)).toEqual([])
  })

  it('usa o valor vivo de itens percentuais (mesmo cálculo do financeiro do evento)', () => {
    const f = finance({
      expected_revenue: 20000,
      items: [item({ category: 'comissao_panel', label: 'Comissão Panel', amount: 500, percent_of_revenue: 10 })],
    })
    expect(computeOverdueEntries([f], TODAY)[0].pending).toBe(2000)
  })

  it('Teste 10: evento cancelado mantém as obrigações não pagas e é sinalizado', () => {
    const f = finance({ cancelled: true, items: [item({ category: 'custom', label: 'Multa fornecedor', amount: 400 }), cache600(true)] })
    const entries = computeOverdueEntries([f], TODAY)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ cancelled: true, categoryLabel: 'Custo personalizado', payee: 'Multa fornecedor' })
    expect(summarizeOverdue(entries)).toMatchObject({ total: 400, count: 1, cancelledTotal: 400, cancelledCount: 1 })
  })

  it('Cancelados — zerar manualmente uma despesa a retira do total', () => {
    const antes = finance({ cancelled: true, items: [item({ id: 'm', category: 'custom', label: 'Multa', amount: 400 }), cache600(false)] })
    expect(summarizeOverdue(computeOverdueEntries([antes], TODAY)).total).toBe(1000)
    const zerada = finance({ cancelled: true, items: [item({ id: 'm', category: 'custom', label: 'Multa', amount: 0 }), cache600(false)] })
    expect(summarizeOverdue(computeOverdueEntries([zerada], TODAY))).toMatchObject({ total: 600, count: 1, cancelledTotal: 600 })
  })

  it('Cancelados — marcar como paga tira do indicador, mas o item continua no evento', () => {
    const f = finance({ cancelled: true, items: [cache600(true)] })
    expect(computeOverdueEntries([f], TODAY)).toEqual([])
    expect(f.items).toHaveLength(1)
    expect(f.items[0]).toMatchObject({ paid: true, amount: 600 })
  })

  it('Cancelados — mesma regra de data: cancelado com data futura não está em atraso', () => {
    const f = finance({ cancelled: true, event_date: '2027-01-10T00:00:00.000Z', items: [cache600(false)] })
    expect(computeOverdueEntries([f], TODAY)).toEqual([])
  })

  it('ordena das despesas mais antigas para as mais recentes', () => {
    const recente = finance({ id: 'r', event_date: '2026-12-01T00:00:00.000Z', items: [item({ id: 'r1', finance_id: 'r', amount: 10 })] })
    const antiga = finance({ id: 'a', event_date: '2026-09-01T00:00:00.000Z', items: [item({ id: 'a1', finance_id: 'a', amount: 10 })] })
    expect(computeOverdueEntries([recente, antiga], TODAY).map(e => e.itemId)).toEqual(['a1', 'r1'])
  })

  it('Teste 11: não altera receita, custos, lucro nem margem', () => {
    const fs = [finance({ items: [cache600(false), item({ id: 't', category: 'transporte', amount: 300, paid: true })] })]
    const before = calcTotals(fs)
    computeOverdueEntries(fs, TODAY)
    expect(calcTotals(fs)).toEqual(before)
    expect(fs[0].items.map(i => i.paid)).toEqual([false, true])
  })
})

describe('summarizeOverdue', () => {
  it('sem pendências: total zero', () => {
    expect(summarizeOverdue([])).toEqual({ total: 0, count: 0, cancelledTotal: 0, cancelledCount: 0 })
  })
})

describe('categorias do modelo antigo (cantor_1, baterista…)', () => {
  it('entram no indicador como "Custo personalizado", com o nome original como responsável', () => {
    const f = finance({ items: [item({ id: 'c1', category: 'cantor_1', label: 'Cantor 1', amount: 800, paid: true }), item({ id: 'c2', category: 'cantor_2', label: 'Cantor 2', amount: 700 })] })
    const entries = computeOverdueEntries([f], TODAY)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ categoryLabel: 'Custo personalizado', payee: 'Cantor 2', pending: 700 })
  })
})
