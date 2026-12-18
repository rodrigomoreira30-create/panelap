import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'

const session = vi.hoisted(() => ({
  user: { id: 'user-1', band_id: 'band-1', supabase_id: 'sup-1', role: 'admin' } as null | Record<string, string>,
}))

vi.mock('@/lib/auth/session', () => ({ getSessionUser: vi.fn(async () => session.user) }))
vi.mock('@/lib/finance-service', () => ({ reconcileTeamCosts: vi.fn().mockResolvedValue(0) }))
vi.mock('@/lib/prisma', () => ({ prisma: { eventFinance: { findMany: vi.fn() } } }))

import { GET } from '@/app/api/financas/atrasados/route'

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'fin-1', event_id: 'ev-1', name: 'Casamento Ana', client: null, product: null,
    event_date: new Date('2026-11-20T00:00:00.000Z'), expected_revenue: 10000, received_amount: 0,
    notes: null, payments: [], event: { cancelled_at: null },
    items: [{
      id: 'c1', finance_id: 'fin-1', category: 'cache_musico', label: 'Bateria — André',
      amount: 600, paid: false, notes: null, percent_of_revenue: null, is_overridden: false, event_musician_id: 'em-1',
    }],
    ...overrides,
  }
}

describe('GET /api/financas/atrasados', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session.user = { id: 'user-1', band_id: 'band-1', supabase_id: 'sup-1', role: 'admin' }
    // 04/12/2026 15:00 em Brasília
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-04T18:00:00.000Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('filtra pela banda da sessão, por eventos anteriores a hoje e sem filtro de mês', async () => {
    const { prisma } = await import('@/lib/prisma')
    vi.mocked(prisma.eventFinance.findMany).mockResolvedValueOnce([row()] as any)

    const res = await GET()
    expect(res.status).toBe(200)
    const where = vi.mocked(prisma.eventFinance.findMany).mock.calls[0][0]!.where as any
    expect(where.band_id).toBe('band-1')
    expect(where.event_date).toEqual({ lt: new Date('2026-12-04T00:00:00.000Z') })
    expect(where.event_date.gte).toBeUndefined()

    const json = await res.json()
    expect(json.data.today).toBe('2026-12-04')
    expect(json.data.summary).toEqual({ total: 600, count: 1, cancelledTotal: 0, cancelledCount: 0 })
    expect(json.data.entries[0]).toMatchObject({ payee: 'André', daysOverdue: 14, eventId: 'ev-1' })
  })

  it('usa o dia civil de Brasília: às 23h30 de 04/12 (02:30Z do dia 05) "hoje" ainda é 04/12', async () => {
    vi.setSystemTime(new Date('2026-12-05T02:30:00.000Z'))
    const { prisma } = await import('@/lib/prisma')
    vi.mocked(prisma.eventFinance.findMany).mockResolvedValueOnce([
      row({ event_date: new Date('2026-12-04T00:00:00.000Z') }),
    ] as any)
    const json = await (await GET()).json()
    expect(json.data.today).toBe('2026-12-04')
    expect(json.data.summary.total).toBe(0)
  })

  it('sinaliza despesas de eventos cancelados', async () => {
    const { prisma } = await import('@/lib/prisma')
    vi.mocked(prisma.eventFinance.findMany).mockResolvedValueOnce([
      row({ event: { cancelled_at: new Date('2026-11-01T12:00:00Z') } }),
    ] as any)
    const json = await (await GET()).json()
    expect(json.data.entries[0].cancelled).toBe(true)
    expect(json.data.summary.cancelledTotal).toBe(600)
  })

  it('Teste 12: músico recebe 403 e nada é lido', async () => {
    session.user = { id: 'm1', band_id: 'band-1', supabase_id: 'sup-m', role: 'musician' }
    const { prisma } = await import('@/lib/prisma')
    const res = await GET()
    expect(res.status).toBe(403)
    expect(prisma.eventFinance.findMany).not.toHaveBeenCalled()
  })

  it('sem sessão: 401', async () => {
    session.user = null
    expect((await GET()).status).toBe(401)
  })
})
