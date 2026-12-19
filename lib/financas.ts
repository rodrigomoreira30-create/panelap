// lib/financas.ts

export type FinanceItemData = {
  id: string
  finance_id: string
  category: string
  label: string
  amount: number
  paid: boolean
  notes: string | null
  percent_of_revenue: number | null
  is_overridden: boolean
  event_musician_id: string | null
  // Identidade estável (User.id) + função do músico na atribuição que gerou este custo —
  // presente só quando a consulta inclui a relação `event_musician` (hoje, a listagem do
  // Financeiro Geral). Usado para agrupar a matriz "Equipe / Cachês" por membro+função em
  // vez de nome/instrumento soltos — ver lib/financas-team-matrix.ts.
  event_musician?: { user_id: string; instrument: string | null } | null
}

export type EventPaymentData = {
  id: string
  finance_id: string
  payment_date: string
  amount: number
  payment_method: string
  notes: string | null
}

export type EventFinanceData = {
  id: string
  event_id: string | null
  name: string
  client: string | null
  product: string | null
  event_date: string
  expected_revenue: number
  /** Histórico (campo antigo). Não entra em nenhum cálculo — ver `legacy_received`. */
  received_amount: number
  /** Recebido antes do controle por lançamentos, sem data; somado aos lançamentos. */
  legacy_received: number
  notes: string | null
  items: FinanceItemData[]
  payments: EventPaymentData[]
}

export const CACHE_MUSICO_CATEGORY = 'cache_musico'

export const DEFAULT_FINANCE_ITEMS: { category: string; label: string }[] = [
  { category: 'pro_labore',        label: 'Pró-labore' },
  { category: 'comissao_panel',    label: 'Comissão Panel' },
  { category: 'comissao_vendedor', label: 'Comissão vendedor' },
  { category: 'nota_fiscal',       label: 'Nota fiscal' },
  { category: 'visita_tecnica',    label: 'Visita técnica' },
  { category: 'bv_cerimonial',     label: 'BV cerimonial' },
  { category: 'alimentacao_extra', label: 'Alimentação extra' },
  { category: 'transporte',        label: 'Transporte' },
  { category: 'hospedagem',        label: 'Hospedagem' },
  { category: 'outros',            label: 'Outros custos' },
]

export const PERCENT_ELIGIBLE_CATEGORIES = new Set([
  'comissao_panel',
  'comissao_vendedor',
  'nota_fiscal',
])

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function serializeFinance(f: any): EventFinanceData {
  return {
    id:               f.id,
    event_id:         f.event_id ?? null,
    name:             f.name,
    client:           f.client ?? null,
    product:          f.product ?? null,
    event_date:       f.event_date instanceof Date ? f.event_date.toISOString() : f.event_date,
    expected_revenue: parseFloat(f.expected_revenue.toString()),
    received_amount:  parseFloat(f.received_amount.toString()),
    legacy_received:  parseFloat((f.legacy_received ?? 0).toString()),
    notes:            f.notes ?? null,
    items: (f.items ?? []).map((i: any) => ({
      id:                 i.id,
      finance_id:         i.finance_id,
      category:           i.category,
      label:              i.label,
      amount:             parseFloat(i.amount.toString()),
      paid:               i.paid,
      notes:              i.notes ?? null,
      percent_of_revenue: i.percent_of_revenue !== null && i.percent_of_revenue !== undefined
        ? parseFloat(i.percent_of_revenue.toString())
        : null,
      is_overridden:      i.is_overridden ?? false,
      event_musician_id:  i.event_musician_id ?? null,
      // Sem user_id (vaga aberta) não há identidade estável para agrupar — tratado como
      // órfão pela matriz, igual a um item sem event_musician nenhum.
      event_musician:     i.event_musician?.user_id
        ? { user_id: i.event_musician.user_id, instrument: i.event_musician.instrument ?? null }
        : null,
    })),
    payments: (f.payments ?? []).map((p: any) => ({
      id:             p.id,
      finance_id:     p.finance_id,
      payment_date:   p.payment_date instanceof Date ? p.payment_date.toISOString() : p.payment_date,
      amount:         parseFloat(p.amount.toString()),
      payment_method: p.payment_method,
      notes:          p.notes ?? null,
    })),
  }
}

export function fmt(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function parseBR(raw: string): number {
  return parseFloat(raw.trim().replace(/\./g, '').replace(',', '.'))
}

/** Um valor monetário como ele chega cru do Prisma (Decimal, com `toString()`)
 * ou já convertido para `number` (ex.: depois de `serializeFinance`). Usar `Number(x)`
 * funciona igual para os dois casos, permitindo que a mesma função sirva tanto
 * dados já serializados (EventFinanceData) quanto resultados de `select` parciais. */
type DecimalLike = number | { toString(): string }

/** Valor recebido de um evento = recebido antes do controle por lançamentos
 * (`legacy_received`, sem data) + soma dos recebimentos registrados (EventPayment).
 *
 * `legacy_received` foi preenchido uma única vez pela migração
 * 20261219150000_add_legacy_received, só nos eventos que tinham valor no campo antigo
 * `received_amount` e nenhum lançamento — o mesmo valor que era exibido. Eventos que já
 * tinham lançamentos (ex.: Antonio) ficaram com 0, porque o campo antigo já estava
 * contemplado nos lançamentos. Assim, um novo lançamento SOMA ao histórico em vez de
 * substituí-lo. O campo antigo `received_amount` não é mais lido.
 *
 * Única fonte de verdade para "valor recebido" no sistema — reutilizada pelo
 * Financeiro do evento, pelo Financeiro Geral e pelo Dashboard. */
export function computeReceivedAmount(finance: {
  legacy_received: DecimalLike
  payments: { amount: DecimalLike }[]
}): number {
  return round2(Number(finance.legacy_received) + finance.payments.reduce((s, p) => s + Number(p.amount), 0))
}

/** Totais agregados de uma lista de eventos (Financeiro Geral, Dashboard), somando
 * diretamente os valores já computados por `computeEventFinance()` de cada evento —
 * garante que o consolidado seja sempre igual à soma exata do que aparece na aba
 * Financeiro de cada evento individualmente, sem recalcular por outra via. */
export function calcTotals(finances: EventFinanceData[]) {
  let totalRevenue = 0
  let totalReceived = 0
  let totalToReceive = 0
  let totalCosts = 0
  let totalProfit = 0

  for (const f of finances) {
    const t = computeEventFinance(f)
    totalRevenue   += t.revenueForecast
    totalReceived  += t.received
    totalToReceive += t.receivable
    totalCosts     += t.costTotal
    totalProfit    += t.profit
  }

  const margin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0
  return { totalRevenue, totalReceived, totalToReceive, totalCosts, totalProfit, margin }
}

/** Valor "vivo" de um item: se tem percentual e não foi sobrescrito manualmente, é
 * sempre recalculado a partir da receita prevista; senão, usa o valor gravado. */
/** Total da equipe: soma dos cachês de músicos/equipe (categoria cache_musico). */
export function computeTeamTotal(items: { category: string; amount: number }[]): number {
  return round2(
    items
      .filter(i => i.category === CACHE_MUSICO_CATEGORY)
      .reduce((s, i) => s + i.amount, 0)
  )
}

export function resolveItemAmount(item: FinanceItemData, revenueForecast: number): number {
  if (item.percent_of_revenue !== null && !item.is_overridden) {
    return round2((revenueForecast * item.percent_of_revenue) / 100)
  }
  return item.amount
}

export const TRANSPORTE_CATEGORY = 'transporte'

export type CategorySummary = {
  items: FinanceItemData[]
  total: number
  paidTotal: number
  pendingTotal: number
  /** Nada pendente e ao menos um item pago — com um único item, equivale a `item.paid`. */
  allPaid: boolean
}

/** Resumo de uma categoria que pode ter vários itens (ex.: Transporte detalhado por carro).
 * Usa o mesmo `resolveItemAmount` de `computeEventFinance`, então `total` é sempre igual a
 * `costByCategory[category]` — Financeiro do evento e Financeiro Geral exibem o mesmo valor. */
export function summarizeCategory(
  items: FinanceItemData[],
  category: string,
  revenueForecast: number,
): CategorySummary {
  const own = items.filter(i => i.category === category)
  let total = 0
  let paidTotal = 0
  for (const item of own) {
    const amount = resolveItemAmount(item, revenueForecast)
    total += amount
    if (item.paid) paidTotal += amount
  }
  total = round2(total)
  paidTotal = round2(paidTotal)
  const pendingTotal = round2(total - paidTotal)
  return {
    items: own,
    total,
    paidTotal,
    pendingTotal,
    allPaid: pendingTotal <= 0 && own.some(i => i.paid),
  }
}

export type EventFinanceTotals = {
  revenueForecast: number
  received: number
  receivable: number
  costTotal: number
  costByCategory: Record<string, number>
  profit: number
  marginPercent: number | null
  cashProfit: number
}

export function computeEventFinance(finance: EventFinanceData): EventFinanceTotals {
  const revenueForecast = finance.expected_revenue
  const received        = computeReceivedAmount(finance)
  const receivable       = round2(revenueForecast - received)

  const costByCategory: Record<string, number> = {}
  let costTotal = 0
  let paidCostTotal = 0

  for (const item of finance.items) {
    const amount = resolveItemAmount(item, revenueForecast)
    costByCategory[item.category] = round2((costByCategory[item.category] ?? 0) + amount)
    costTotal += amount
    if (item.paid) paidCostTotal += amount
  }
  costTotal = round2(costTotal)
  paidCostTotal = round2(paidCostTotal)

  const profit = round2(revenueForecast - costTotal)
  const marginPercent = revenueForecast === 0 ? null : round2((profit / revenueForecast) * 100)
  const cashProfit = round2(received - paidCostTotal)

  return { revenueForecast, received, receivable, costTotal, costByCategory, profit, marginPercent, cashProfit }
}

export type CustomCostList = {
  items: FinanceItemData[]
  total: number
  pendingTotal: number
  /** Registros sem valor e não pagos que ficam fora da lista (ex.: linhas "Baixista",
   *  "DJ"... do template antigo, nunca preenchidas) — não são obrigação. */
  hiddenZeroCount: number
}

/** Custos do evento que nenhuma seção fixa do Financeiro do evento exibe:
 *  - categorias fora do template atual e fora de `cache_musico` — p.ex. as categorias
 *    fixas de instrumento do template antigo (cantor_1…4, baixista, baterista, …,
 *    removidas em da4cb0e de 14/09/2026, mas ainda presentes em financeiros criados
 *    antes) e custos `custom`;
 *  - o 2º item em diante de uma categoria padrão (a seção "Outros custos" mostra só o
 *    primeiro), exceto Transporte, que já lista todos os carros.
 *  Não cria nem altera nada: devolve os próprios itens, então somam exatamente o que
 *  `computeEventFinance` já soma. `items` deve vir na mesma ordem da aba (created_at asc).
 *  `keepIds`: itens que devem continuar listados mesmo se zerados (ex.: zerados agora). */
export function listCustomCostItems(
  items: FinanceItemData[],
  revenueForecast: number,
  keepIds: ReadonlySet<string> = new Set(),
): CustomCostList {
  const standard = new Set(DEFAULT_FINANCE_ITEMS.map(d => d.category))
  const firstOfCategory = new Set<string>()
  const unlisted = items.filter(i => {
    if (i.category === CACHE_MUSICO_CATEGORY || i.category === TRANSPORTE_CATEGORY) return false
    if (standard.has(i.category)) {
      if (firstOfCategory.has(i.category)) return true
      firstOfCategory.add(i.category)
      return false
    }
    return true
  })

  const shown: FinanceItemData[] = []
  let hiddenZeroCount = 0
  let total = 0
  let pendingTotal = 0
  for (const i of unlisted) {
    const amount = resolveItemAmount(i, revenueForecast)
    if (amount === 0 && !i.paid && !keepIds.has(i.id)) { hiddenZeroCount++; continue }
    shown.push(i)
    total += amount
    if (!i.paid) pendingTotal += amount
  }
  return { items: shown, total: round2(total), pendingTotal: round2(pendingTotal), hiddenZeroCount }
}
