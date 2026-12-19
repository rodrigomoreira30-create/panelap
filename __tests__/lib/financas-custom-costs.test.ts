import { describe, it, expect } from 'vitest'
import { computeEventFinance, listCustomCostItems, type EventFinanceData, type FinanceItemData } from '@/lib/financas'

let n = 0
function item(o: Partial<FinanceItemData>): FinanceItemData {
  return {
    id: `i${++n}`, finance_id: 'f1', category: 'outros', label: 'Outros custos', amount: 0, paid: false,
    notes: null, percent_of_revenue: null, is_overridden: false, event_musician_id: null, ...o,
  }
}

// Financeiro como o de "Raquel e Christian": template antigo (antes de da4cb0e) com as
// categorias fixas de instrumento, só Cantor 1 e Cantor 2 preenchidos.
const legacyTemplate = () => [
  item({ category: 'pro_labore', label: 'Pró-labore' }),
  item({ category: 'cantor_1', label: 'Cantor 1', amount: 800 }),
  item({ category: 'cantor_2', label: 'Cantor 2', amount: 700 }),
  item({ category: 'cantor_3', label: 'Cantor 3' }),
  item({ category: 'baixista', label: 'Baixista' }),
  item({ category: 'transporte', label: 'Transporte' }),
]

describe('listCustomCostItems — custos que nenhuma outra seção do evento exibe', () => {
  it('Teste 1: Cantor 1 e Cantor 2 legados aparecem, total R$ 1.500', () => {
    const r = listCustomCostItems(legacyTemplate(), 42000)
    expect(r.items.map(i => i.label)).toEqual(['Cantor 1', 'Cantor 2'])
    expect(r).toMatchObject({ total: 1500, pendingTotal: 1500, hiddenZeroCount: 2 })
  })

  it('Teste 2: Cantor 1 pago continua listado; pendente cai para R$ 700 e total segue R$ 1.500', () => {
    const items = legacyTemplate().map(i => (i.label === 'Cantor 1' ? { ...i, paid: true } : i))
    const r = listCustomCostItems(items, 42000)
    expect(r.items.map(i => [i.label, i.amount, i.paid])).toEqual([['Cantor 1', 800, true], ['Cantor 2', 700, false]])
    expect(r).toMatchObject({ total: 1500, pendingTotal: 700 })
  })

  it('item zerado mas pago continua visível (registro de pagamento preservado)', () => {
    const r = listCustomCostItems([item({ category: 'dj', label: 'DJ', amount: 0, paid: true })], 0)
    expect(r.items).toHaveLength(1)
  })

  it('mantém visível um item já exibido mesmo depois de zerado (keepIds)', () => {
    const items = [item({ id: 'k', category: 'cantor_1', label: 'Cantor 1', amount: 0 })]
    expect(listCustomCostItems(items, 0).items).toHaveLength(0)
    expect(listCustomCostItems(items, 0, new Set(['k'])).items).toHaveLength(1)
  })

  it('Teste 5: estrutura atual (padrões + cachês + transporte por carro) não gera nada novo — sem duplicidade', () => {
    const items = [
      item({ category: 'pro_labore', label: 'Pró-labore', amount: 500 }),
      item({ category: 'nota_fiscal', label: 'Nota fiscal', amount: 300 }),
      item({ category: 'cache_musico', label: 'Bateria — André', amount: 600, event_musician_id: 'em1' }),
      item({ category: 'transporte', label: 'Carro 1', amount: 300 }),
      item({ category: 'transporte', label: 'Carro 2', amount: 250 }),
    ]
    expect(listCustomCostItems(items, 10000).items).toEqual([])
  })

  it('custo "custom" e 2º item de uma categoria padrão (que a seção Outros custos não mostra) entram', () => {
    const items = [
      item({ category: 'hospedagem', label: 'Hospedagem', amount: 400 }),
      item({ category: 'hospedagem', label: 'Hotel extra', amount: 250 }),
      item({ category: 'custom', label: 'Multa', amount: 100 }),
    ]
    expect(listCustomCostItems(items, 0).items.map(i => i.label)).toEqual(['Hotel extra', 'Multa'])
  })

  it('Teste 7: nada muda nos totais do evento — a lista só referencia os itens existentes', () => {
    const items = legacyTemplate()
    const f: EventFinanceData = {
      id: 'f1', event_id: 'e1', name: 'Raquel e Christian', client: null, product: null,
      event_date: '2026-07-04T00:00:00.000Z', expected_revenue: 42000, received_amount: 10000, legacy_received: 10000,
      notes: null, items, payments: [],
    }
    const before = computeEventFinance(f)
    const r = listCustomCostItems(items, 42000)
    expect(computeEventFinance(f)).toEqual(before)
    expect(before).toMatchObject({ costTotal: 1500, profit: 40500, received: 10000, receivable: 32000 })
    expect(r.items.every(i => items.includes(i))).toBe(true)
  })
})
