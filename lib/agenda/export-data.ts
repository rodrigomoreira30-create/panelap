// Leitura dos dados do backup da Agenda — direto das tabelas oficiais (Event, Lead,
// EventMusician, LeadAttraction), sem filtro de período e sem passar pelo calendário.
//
// Garantias:
// - Só leitura: transação `READ ONLY` (o Postgres recusa qualquer escrita dentro dela).
// - Foto consistente: isolamento REPEATABLE READ, então lotes e contagens enxergam o mesmo
//   estado mesmo com alguém editando a agenda durante a exportação.
// - Completo: lotes por cursor até esgotar + conferência com `count()` oficial; se não bater,
//   lança erro em vez de devolver um backup incompleto.
// - Sem duplicidade: leads entram só se ainda NÃO têm Event (Event.lead_id é único); os
//   convertidos aparecem uma vez, pelo evento.
// - Sem dados sensíveis: os `select` não incluem valores, cachês, tokens, e-mails nem URLs.

import { prisma } from '@/lib/prisma'
import type { ExportEvent, ExportLead, AgendaExportInput } from './export-build'

export const EXPORT_BATCH_SIZE = 500

const ATTRACTIONS_SELECT = { select: { name: true }, orderBy: { created_at: 'asc' as const } }

const EVENT_SELECT = {
  id: true, lead_id: true, client_name: true, event_type: true, event_date: true, event_time: true,
  venue_name: true, venue_address: true, venue_has_sound: true, venue_has_light: true, status: true,
  technical_visit_date: true, notes: true, team_notes: true, cancelled_at: true, cancellation_reason: true,
  created_at: true, updated_at: true,
  lead: {
    select: {
      status: true, city: true, phone: true, source: true, assessor: true, assessor_phone: true,
      observations: true, lead_attractions: ATTRACTIONS_SELECT,
    },
  },
  event_musicians: {
    select: { id: true, instrument: true, status: true, confirmed_at: true, user: { select: { name: true } } },
    orderBy: { id: 'asc' as const },
  },
}

const LEAD_SELECT = {
  id: true, client_name: true, phone: true, event_type: true, event_date: true, city: true,
  venue_name: true, status: true, source: true, assessor: true, assessor_phone: true, observations: true,
  created_at: true, updated_at: true, lead_attractions: ATTRACTIONS_SELECT,
}

async function readAll<T extends { id: string }>(
  page: (args: { take: number; cursor?: { id: string }; skip?: number }) => Promise<T[]>,
): Promise<T[]> {
  const all: T[] = []
  let cursor: string | undefined
  for (;;) {
    const batch = await page({ take: EXPORT_BATCH_SIZE, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) })
    all.push(...batch)
    if (batch.length < EXPORT_BATCH_SIZE) return all
    cursor = batch[batch.length - 1].id
  }
}

export type AgendaExportData = Omit<AgendaExportInput, 'now'>

export async function loadAgendaExportData(bandId: string): Promise<AgendaExportData> {
  const eventWhere = { band_id: bandId }
  const leadWhere = { band_id: bandId, event_date: { not: null }, event: { is: null } }

  return prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')

    const band = await tx.band.findUniqueOrThrow({
      where: { id: bandId },
      select: { name: true, pipeline_stages: true, lead_sources: true },
    })

    const events = await readAll(args =>
      tx.event.findMany({ where: eventWhere, select: EVENT_SELECT, orderBy: { id: 'asc' }, ...args }),
    )
    const leads = await readAll(args =>
      tx.lead.findMany({ where: leadWhere, select: LEAD_SELECT, orderBy: { id: 'asc' }, ...args }),
    )

    const [eventCount, leadCount] = [
      await tx.event.count({ where: eventWhere }),
      await tx.lead.count({ where: leadWhere }),
    ]
    if (events.length !== eventCount || leads.length !== leadCount) {
      throw new Error(
        `Exportação incompleta: eventos ${events.length}/${eventCount}, leads ${leads.length}/${leadCount}`,
      )
    }

    return {
      band,
      events: events as unknown as ExportEvent[],
      // event_date não é nulo aqui (filtrado no where).
      leads: leads as unknown as ExportLead[],
    }
  }, { isolationLevel: 'RepeatableRead', timeout: 45_000, maxWait: 10_000 })
}
