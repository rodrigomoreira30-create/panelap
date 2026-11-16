import { describe, it, expect, beforeEach, vi } from 'vitest'

const tx = {
  $executeRawUnsafe: vi.fn(),
  band: { findUniqueOrThrow: vi.fn() },
  event: { findMany: vi.fn(), count: vi.fn() },
  lead: { findMany: vi.fn(), count: vi.fn() },
}

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (t: typeof tx) => unknown, opts: unknown) => {
      transactionOptions = opts
      return fn(tx)
    }),
  },
}))

let transactionOptions: unknown

import { loadAgendaExportData, EXPORT_BATCH_SIZE } from '@/lib/agenda/export-data'

/** Simula a paginação por cursor do Prisma sobre uma lista ordenada por id. */
function paginate<T extends { id: string }>(all: T[]) {
  return async (args: { take: number; cursor?: { id: string }; skip?: number }) => {
    let start = 0
    if (args.cursor) start = all.findIndex(r => r.id === args.cursor!.id) + (args.skip ?? 0)
    return all.slice(start, start + args.take)
  }
}

const ids = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${String(i).padStart(5, '0')}` }))

describe('loadAgendaExportData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    tx.band.findUniqueOrThrow.mockResolvedValue({ name: 'Banda', pipeline_stages: null, lead_sources: null })
  })

  it('lê tudo em lotes, sem limite de período, numa transação somente leitura e só da banda informada', async () => {
    const events = ids('ev', EXPORT_BATCH_SIZE * 2 + 7)
    const leads = ids('ld', 3)
    tx.event.findMany.mockImplementation(paginate(events))
    tx.lead.findMany.mockImplementation(paginate(leads))
    tx.event.count.mockResolvedValue(events.length)
    tx.lead.count.mockResolvedValue(leads.length)

    const data = await loadAgendaExportData('band-1')

    expect(data.events).toHaveLength(events.length)
    expect(data.leads).toHaveLength(3)
    expect(tx.event.findMany).toHaveBeenCalledTimes(3)
    expect(tx.$executeRawUnsafe).toHaveBeenCalledWith('SET TRANSACTION READ ONLY')
    expect(transactionOptions).toMatchObject({ isolationLevel: 'RepeatableRead' })

    for (const [args] of tx.event.findMany.mock.calls) {
      expect(args.where).toEqual({ band_id: 'band-1' })
      expect(args.orderBy).toEqual({ id: 'asc' })
    }
    for (const [args] of tx.lead.findMany.mock.calls) {
      // leads com data e ainda sem evento — os convertidos vêm pelo Event (sem duplicidade)
      expect(args.where).toEqual({ band_id: 'band-1', event_date: { not: null }, event: { is: null } })
    }
    expect(tx.event.count).toHaveBeenCalledWith({ where: { band_id: 'band-1' } })
    expect(tx.lead.count).toHaveBeenCalledWith({ where: { band_id: 'band-1', event_date: { not: null }, event: { is: null } } })
    expect(tx.band.findUniqueOrThrow).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'band-1' } }))
  })

  it('não seleciona cachê, valores, tokens nem URLs', async () => {
    tx.event.findMany.mockResolvedValue([])
    tx.lead.findMany.mockResolvedValue([])
    tx.event.count.mockResolvedValue(0)
    tx.lead.count.mockResolvedValue(0)

    await loadAgendaExportData('band-1')

    const selects = JSON.stringify([
      tx.event.findMany.mock.calls[0][0].select,
      tx.lead.findMany.mock.calls[0][0].select,
      tx.band.findUniqueOrThrow.mock.calls[0][0].select,
    ])
    expect(selects).not.toMatch(/cache_value|"value"|budget|custom_value|schedule_token|_url|email|zapsign/)
  })

  it('falha (em vez de gerar arquivo incompleto) se a leitura não bater com a contagem oficial', async () => {
    tx.event.findMany.mockImplementation(paginate(ids('ev', 10)))
    tx.lead.findMany.mockResolvedValue([])
    tx.event.count.mockResolvedValue(11)
    tx.lead.count.mockResolvedValue(0)

    await expect(loadAgendaExportData('band-1')).rejects.toThrow(/incompleta/)
  })
})
