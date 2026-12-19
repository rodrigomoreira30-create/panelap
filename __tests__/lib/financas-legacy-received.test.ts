import { describe, it, expect } from 'vitest'
import { calcTotals, computeEventFinance, computeReceivedAmount, type EventFinanceData, type EventPaymentData } from '@/lib/financas'

const pay = (id: string, amount: number): EventPaymentData =>
  ({ id, finance_id: 'f', payment_date: '2026-12-01T00:00:00.000Z', amount, payment_method: 'PIX', notes: null })

function finance(o: Partial<EventFinanceData>): EventFinanceData {
  return { id: 'f', event_id: 'e', name: 'Evento', client: null, product: null, event_date: '2026-07-04T00:00:00.000Z',
    expected_revenue: 42000, received_amount: 0, legacy_received: 0, notes: null, items: [], payments: [], ...o }
}

// Os quatro grupos encontrados na auditoria, no estado em que a migração os deixa.
describe('valor recebido = recebido antes dos lançamentos (legacy_received) + lançamentos', () => {
  it('só legado (Raquel e Christian): continua R$ 10.000 após a migração', () => {
    const f = finance({ received_amount: 10000, legacy_received: 10000 })
    expect(computeReceivedAmount(f)).toBe(10000)
    expect(computeEventFinance(f)).toMatchObject({ received: 10000, receivable: 32000 })
  })

  it('só legado + novo lançamento: SOMA (10.000 + 5.000 = 15.000), sem perder o histórico', () => {
    const f = finance({ received_amount: 10000, legacy_received: 10000, payments: [pay('p1', 5000)] })
    expect(computeReceivedAmount(f)).toBe(15000)
    expect(computeEventFinance(f).receivable).toBe(27000)
  })

  it('remover o novo lançamento volta ao histórico (nada é duplicado nem perdido)', () => {
    expect(computeReceivedAmount(finance({ legacy_received: 10000, payments: [] }))).toBe(10000)
  })

  it('Antonio (campo antigo 15.000 já contemplado em 3.800 + 15.000 lançados): continua R$ 18.800, não R$ 33.800', () => {
    const f = finance({ expected_revenue: 18800, received_amount: 15000, legacy_received: 0, payments: [pay('a', 3800), pay('b', 15000)] })
    expect(computeReceivedAmount(f)).toBe(18800)
    expect(computeEventFinance(f).receivable).toBe(0)
  })

  it('só lançamentos: soma dos lançamentos', () => {
    expect(computeReceivedAmount(finance({ payments: [pay('a', 1000), pay('b', 2500.5)] }))).toBe(3500.5)
  })

  it('nada recebido: zero', () => {
    expect(computeReceivedAmount(finance({}))).toBe(0)
  })

  it('o campo antigo received_amount não é mais lido em nenhum cálculo', () => {
    const f = finance({ received_amount: 99999, legacy_received: 0 })
    expect(computeReceivedAmount(f)).toBe(0)
    expect(calcTotals([f]).totalReceived).toBe(0)
  })

  it('Financeiro Geral soma exatamente o recebido de cada evento (3 legados + Antonio)', () => {
    const list = [
      finance({ id: 'r', legacy_received: 10000 }),
      finance({ id: 't', legacy_received: 15500 }),
      finance({ id: 'm', legacy_received: 26870 }),
      finance({ id: 'a', expected_revenue: 18800, received_amount: 15000, payments: [pay('a', 3800), pay('b', 15000)] }),
    ]
    expect(calcTotals(list).totalReceived).toBe(52370 + 18800)
  })
})
