// lib/financas-overdue.ts
//
// "Pagamentos em atraso": despesas vencidas e não pagas, de TODOS os períodos da banda.
//
// Não é um controle de contas a pagar paralelo: lê os mesmos EventFinanceItem que
// alimentam as bolinhas de pagamento do Financeiro do evento (campo `paid`) e o mesmo
// valor "vivo" de cada item (`resolveItemAmount`, igual a `computeEventFinance`).
// Só lê — nunca altera receita, custos, lucro, margem ou status de pagamento.
//
// Regra (modelo atual do PanelAp):
// - Pagamento é binário (Pago/Pendente): não há pagamentos parciais por despesa, então o
//   saldo pendente é o valor integral do item não pago.
// - Não há data de vencimento por despesa: a referência é a data do evento, e a despesa
//   fica em atraso a partir do dia seguinte (o próprio dia do evento não conta).
// - "Hoje" é o dia civil no fuso do sistema (SYSTEM_TIMEZONE); `event_date` é data civil
//   gravada à meia-noite UTC (ver lib/dashboard-period.ts).
// - Cada linha é um item: categorias com vários itens (ex.: Transporte por carro) entram
//   item a item, pelo status de cada um — nunca somadas também pelo total da categoria.
// - Itens zerados (linhas-padrão não preenchidas) não são obrigação e não entram.
// - Eventos cancelados: os itens não são alterados pelo cancelamento, então as despesas
//   não pagas com valor > 0 continuam sendo obrigações e entram, sinalizadas. Para
//   dispensar uma despesa de um evento cancelado, zera-se o valor no Financeiro do evento.

import {
  CACHE_MUSICO_CATEGORY,
  DEFAULT_FINANCE_ITEMS,
  resolveItemAmount,
  round2,
  type EventFinanceData,
} from '@/lib/financas'
import { toISODate } from '@/lib/dashboard-period'

export type OverdueFinance = EventFinanceData & { cancelled: boolean }

export type OverdueEntry = {
  itemId: string
  financeId: string
  eventId: string | null
  eventName: string
  /** 'YYYY-MM-DD' */
  eventDate: string
  cancelled: boolean
  category: string
  categoryLabel: string
  /** Músico, fornecedor ou responsável, quando identificável pelo item. */
  payee: string | null
  label: string
  amount: number
  /** Sempre 0 hoje: o sistema não registra pagamentos parciais por despesa. */
  paidAmount: number
  pending: number
  /** Vencimento usado: a data do evento (não há vencimento próprio por despesa). */
  referenceDate: string
  daysOverdue: number
}

export type OverdueSummary = {
  total: number
  count: number
  cancelledTotal: number
  cancelledCount: number
}

const DAY_MS = 86_400_000

const CATEGORY_LABELS: Record<string, string> = {
  ...Object.fromEntries(DEFAULT_FINANCE_ITEMS.map(i => [i.category, i.label])),
  [CACHE_MUSICO_CATEGORY]: 'Cachê (músico/equipe)',
  custom: 'Custo personalizado',
}

export function overdueCategoryLabel(category: string): string {
  // Fora do template atual (ex.: cantor_1, baterista… do modelo antigo): é exibido na
  // seção "Custos personalizados" do evento, então usa o mesmo nome.
  return CATEGORY_LABELS[category] ?? 'Custo personalizado'
}

/** Quem recebe: o nome do músico no cachê ("Bateria — André" → "André"); o rótulo
 *  digitado nos itens livres (carros de transporte, custos personalizados, renomeados);
 *  nada quando o rótulo é só o nome padrão da categoria. */
function payeeOf(category: string, label: string): string | null {
  if (category === CACHE_MUSICO_CATEGORY) {
    const sep = label.indexOf(' — ')
    return sep >= 0 ? label.slice(sep + 3).trim() || null : null
  }
  const trimmed = label.trim()
  const defaultLabel = DEFAULT_FINANCE_ITEMS.find(i => i.category === category)?.label
  if (!trimmed || trimmed === defaultLabel) return null
  return trimmed
}

function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((Date.parse(`${toISO}T00:00:00Z`) - Date.parse(`${fromISO}T00:00:00Z`)) / DAY_MS)
}

/** Despesas em atraso em `todayISO` ('YYYY-MM-DD', dia civil no fuso do sistema),
 *  das mais antigas para as mais recentes. */
export function computeOverdueEntries(finances: OverdueFinance[], todayISO: string): OverdueEntry[] {
  const entries: OverdueEntry[] = []

  for (const f of finances) {
    const eventDate = toISODate(new Date(f.event_date))
    const referenceDate = eventDate
    // Atrasa a partir do dia seguinte ao vencimento: hoje e datas futuras não contam.
    if (referenceDate >= todayISO) continue

    for (const item of f.items) {
      if (item.paid) continue
      const amount = resolveItemAmount(item, f.expected_revenue)
      const pending = round2(amount)
      if (pending <= 0) continue

      entries.push({
        itemId: item.id,
        financeId: f.id,
        eventId: f.event_id,
        eventName: f.name,
        eventDate,
        cancelled: f.cancelled,
        category: item.category,
        categoryLabel: overdueCategoryLabel(item.category),
        payee: payeeOf(item.category, item.label),
        label: item.label,
        amount: round2(amount),
        paidAmount: 0,
        pending,
        referenceDate,
        daysOverdue: daysBetween(referenceDate, todayISO),
      })
    }
  }

  return entries.sort((a, b) =>
    a.referenceDate.localeCompare(b.referenceDate) ||
    a.eventName.localeCompare(b.eventName, 'pt-BR') ||
    a.categoryLabel.localeCompare(b.categoryLabel, 'pt-BR'),
  )
}

export function summarizeOverdue(entries: OverdueEntry[]): OverdueSummary {
  let total = 0
  let cancelledTotal = 0
  let cancelledCount = 0
  for (const e of entries) {
    total += e.pending
    if (e.cancelled) {
      cancelledTotal += e.pending
      cancelledCount++
    }
  }
  return { total: round2(total), count: entries.length, cancelledTotal: round2(cancelledTotal), cancelledCount }
}

/** Faixas do filtro "Período de atraso" na tela de detalhamento. */
export const OVERDUE_RANGES = [
  { key: 'ate30',  label: 'Até 30 dias',   min: 1,  max: 30 },
  { key: '31a60',  label: '31 a 60 dias',  min: 31, max: 60 },
  { key: '61a90',  label: '61 a 90 dias',  min: 61, max: 90 },
  { key: 'mais90', label: 'Mais de 90 dias', min: 91, max: Infinity },
] as const

export type OverdueRangeKey = (typeof OVERDUE_RANGES)[number]['key']

export const OVERDUE_QUERY_KEY = ['financas-atrasados'] as const
