import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('@/lib/auth/session', () => ({
  getSessionUser: vi.fn().mockResolvedValue({ id: 'u1', band_id: 'band-1', supabase_id: 's1', role: 'admin' }),
}))
vi.mock('@/lib/prisma', () => ({
  prisma: { eventFinance: { findUnique: vi.fn(), update: vi.fn() } },
}))

import { PATCH } from '@/app/api/financas/[id]/route'

const patch = (body: unknown) =>
  PATCH(new Request('http://x/api/financas/f1', { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'f1' }) })

describe('PATCH /api/financas/[id] — valor recebido não é editável', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const { prisma } = await import('@/lib/prisma')
    vi.mocked(prisma.eventFinance.findUnique).mockResolvedValue({ id: 'f1', band_id: 'band-1' } as any)
  })

  it.each([['received_amount'], ['legacy_received']])('recusa %s com 422 sem gravar nada', async field => {
    const { prisma } = await import('@/lib/prisma')
    const res = await patch({ [field]: 1234 })
    expect(res.status).toBe(422)
    expect(prisma.eventFinance.update).not.toHaveBeenCalled()
  })

  it('outros campos continuam editáveis (ex.: receita prevista)', async () => {
    const { prisma } = await import('@/lib/prisma')
    vi.mocked(prisma.eventFinance.update).mockResolvedValue({
      id: 'f1', event_id: 'e1', name: 'X', client: null, product: null, event_date: new Date('2026-07-04'),
      expected_revenue: 50000, received_amount: 0, legacy_received: 0, notes: null, items: [], payments: [],
    } as any)
    const res = await patch({ expected_revenue: 50000 })
    expect(res.status).toBe(200)
    const data = vi.mocked(prisma.eventFinance.update).mock.calls[0][0].data as any
    expect(data.expected_revenue).toBe(50000)
    expect(data).not.toHaveProperty('received_amount')
  })
})
