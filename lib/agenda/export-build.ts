// Montagem (pura, sem banco e sem Excel) do backup da Agenda Geral em abas.
//
// Recebe os registros já lidos do banco (lib/agenda/export-data.ts) e devolve a definição
// de cada aba — colunas + linhas — que lib/agenda/export-workbook.ts transforma em .xlsx.
// Separado assim para que as regras (quem entra em qual aba, situação, rótulos, o que NÃO
// é exportado) sejam testáveis sem depender do Prisma nem do formato de arquivo.

import { getCalendarEventColor, type CalendarColor } from './calendar-status'
import { DEFAULT_STAGES, DEFAULT_SOURCES } from '@/lib/settings-defaults'

/** Versão do layout do arquivo — aumentar quando colunas/abas mudarem de significado. */
export const EXPORT_FORMAT_VERSION = 1
export const EXPORT_TIME_ZONE = 'America/Sao_Paulo'

// ── Entrada ────────────────────────────────────────────────────────────────

export type ExportAttraction = { name: string }

export type ExportEvent = {
  id: string
  lead_id: string
  client_name: string
  event_type: string
  event_date: Date
  event_time: string | null
  venue_name: string
  venue_address: string | null
  venue_has_sound: boolean
  venue_has_light: boolean
  status: string
  technical_visit_date: Date | null
  notes: string | null
  team_notes: string | null
  cancelled_at: Date | null
  cancellation_reason: string | null
  created_at: Date
  updated_at: Date
  lead: {
    status: string
    city: string | null
    phone: string | null
    source: string | null
    assessor: string | null
    assessor_phone: string | null
    observations: string | null
    lead_attractions: ExportAttraction[]
  }
  event_musicians: {
    id: string
    instrument: string | null
    status: string
    confirmed_at: Date | null
    user: { name: string } | null
  }[]
}

/** Lead com data de evento e SEM Event vinculado (os convertidos aparecem pelo Event). */
export type ExportLead = {
  id: string
  client_name: string
  phone: string | null
  event_type: string
  event_date: Date
  city: string | null
  venue_name: string | null
  status: string
  source: string | null
  assessor: string | null
  assessor_phone: string | null
  observations: string | null
  created_at: Date
  updated_at: Date
  lead_attractions: ExportAttraction[]
}

export type AgendaExportInput = {
  band: { name: string; pipeline_stages: unknown; lead_sources: unknown }
  events: ExportEvent[]
  leads: ExportLead[]
  now: Date
}

// ── Saída ──────────────────────────────────────────────────────────────────

export type CellValue = string | number | Date | null
export type ColumnKind = 'text' | 'date' | 'datetime' | 'number'

export type ExportColumn = {
  key: string
  header: string
  width: number
  kind: ColumnKind
  wrap?: boolean
}

export type ExportRow = { cells: Record<string, CellValue>; tone?: CalendarColor }

export type ExportSheet = {
  name: string
  columns: ExportColumn[]
  rows: ExportRow[]
  /** Coluna cujo fundo recebe a cor da situação (apoio visual; o texto já diz a situação). */
  toneColumn?: string
}

export type AgendaExportCounts = {
  total: number
  events: number
  leads: number
  cancelled: number
  teamLinks: number
}

export type AgendaExport = { sheets: ExportSheet[]; counts: AgendaExportCounts; exportedAt: Date }

// ── Rótulos (mesmos textos usados nas telas do painel) ─────────────────────

const EVENT_TYPE_LABELS: Record<string, string> = {
  wedding: 'Casamento', party: 'Festa', show: 'Show', corporate: 'Corporativo', other: 'Outro',
}

const EVENT_STATUS_LABELS: Record<string, string> = {
  contracted: 'Contratado', active: 'Em andamento', done: 'Concluído',
}

const CONFIRM_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente', confirmed: 'Confirmado', declined: 'Recusou',
}

function labelMap(raw: unknown, fallback: { key: string; label: string }[]): Map<string, string> {
  const list = Array.isArray(raw) && raw.length > 0 ? (raw as { key: string; label: string }[]) : fallback
  return new Map(list.map(s => [s.key, s.label]))
}

// ── Texto ──────────────────────────────────────────────────────────────────

// Caracteres de controle proibidos no XML do .xlsx (corromperiam o arquivo). \t \n \r ficam.
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g

/** Texto pronto para célula: sem caracteres inválidos; vazio/branco vira null (célula vazia).
 *  O conteúdo NÃO é alterado — textos com "=", "+", "-" ou "@" ficam como estão, porque a
 *  planilha grava tudo como célula de texto (nunca fórmula); ver export-workbook.ts. */
export function cleanText(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null
  const s = v.replace(INVALID_XML_CHARS, '')
  return s.trim() === '' ? null : s
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    // &amp; por último: "&amp;lt;" deve virar o texto "&lt;", não "<".
    .replace(/&amp;/g, '&')
}

/** HTML do editor (Alinhamentos) → texto legível com quebras de linha. Só manipula a
 *  string: nenhum script/estilo é interpretado, e o conteúdo deles é descartado. */
export function htmlToText(html: string | null | undefined): string | null {
  if (!html) return null
  const text = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr|pre)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  const lines = decodeEntities(text).split('\n').map(l => l.replace(/\s+$/, ''))
  return cleanText(lines.join('\n').replace(/\n{3,}/g, '\n\n').trim())
}

// ── Datas ──────────────────────────────────────────────────────────────────

/** Data/hora com os campos do relógio de São Paulo gravados como UTC — o Excel não tem
 *  fuso, então a célula mostra exatamente o horário de Brasília. */
export function toSaoPauloWallClock(d: Date): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: EXPORT_TIME_ZONE, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d)
  const get = (t: string) => Number(parts.find(p => p.type === t)!.value)
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')))
}

/** 'AAAA-MM-DD' de hoje em São Paulo (nome do arquivo). */
export function saoPauloDateKey(now: Date): string {
  return toSaoPauloWallClock(now).toISOString().slice(0, 10)
}

function formatBR(d: Date): string {
  const w = toSaoPauloWallClock(d).toISOString()
  return `${w.slice(8, 10)}/${w.slice(5, 7)}/${w.slice(0, 4)} ${w.slice(11, 16)}`
}

const wall = (d: Date | null) => (d ? toSaoPauloWallClock(d) : null)

// ── Situação na agenda (mesma regra de cor do calendário) ──────────────────

function situationOf(
  kind: 'event' | 'lead',
  date: Date,
  leadStage: string,
  cancelled: boolean,
  today: Date,
): { label: string; tone: CalendarColor } {
  const tone = getCalendarEventColor({ date, leadStage, cancelled, today })
  const label = {
    red:    'Cancelado',
    gray:   kind === 'event' ? 'Realizado' : 'Data passada (lead)',
    blue:   kind === 'event' ? 'Contratado' : 'Lead fechado (sem evento)',
    orange: kind === 'event' ? 'Orçamento em aberto' : 'Lead agendado',
  }[tone]
  return { label, tone }
}

function byDate<T extends { event_date: Date; client_name: string; id: string }>(a: T, b: T): number {
  return a.event_date.getTime() - b.event_date.getTime()
    || a.client_name.localeCompare(b.client_name, 'pt-BR')
    || a.id.localeCompare(b.id)
}

const attractionsText = (list: ExportAttraction[]) => cleanText(list.map(a => a.name).join(', '))
const yesNo = (b: boolean) => (b ? 'Sim' : 'Não')

// ── Colunas ────────────────────────────────────────────────────────────────

const col = (key: string, header: string, width: number, kind: ColumnKind = 'text', wrap = false): ExportColumn =>
  ({ key, header, width, kind, wrap })

const AGENDA_COLUMNS: ExportColumn[] = [
  col('id', 'ID do registro', 28),
  col('lead_id', 'ID do lead', 28),
  col('kind', 'Tipo de registro', 14),
  col('situation', 'Situação na agenda', 22),
  col('client', 'Cliente', 30),
  col('event_type', 'Tipo de evento', 14),
  col('date', 'Data do evento', 14, 'date'),
  col('time', 'Horário', 16),
  col('city', 'Cidade', 18),
  col('venue', 'Local do evento', 28),
  col('address', 'Endereço', 34, 'text', true),
  col('event_status', 'Status do evento', 16),
  col('stage', 'Etapa comercial', 18),
  col('attractions', 'Atrações', 30, 'text', true),
  col('assessor', 'Assessor(a)', 20),
  col('assessor_phone', 'Telefone da assessoria', 20),
  col('phone', 'Telefone / WhatsApp do cliente', 22),
  col('source', 'Origem do lead', 18),
  col('observations', 'Observações gerais', 50, 'text', true),
  col('created_at', 'Criado em', 17, 'datetime'),
  col('updated_at', 'Atualizado em', 17, 'datetime'),
]

const EVENTS_COLUMNS: ExportColumn[] = [
  col('id', 'ID do evento', 28),
  col('lead_id', 'ID do lead', 28),
  col('situation', 'Situação na agenda', 22),
  col('client', 'Cliente', 30),
  col('event_type', 'Tipo de evento', 14),
  col('date', 'Data do evento', 14, 'date'),
  col('time', 'Horário', 16),
  col('city', 'Cidade', 18),
  col('venue', 'Local do evento', 28),
  col('address', 'Endereço', 34, 'text', true),
  col('attractions', 'Atrações', 30, 'text', true),
  col('event_status', 'Status do evento', 16),
  col('stage', 'Etapa comercial', 18),
  col('cancelled_at', 'Cancelado em', 17, 'datetime'),
]

const LEADS_COLUMNS: ExportColumn[] = [
  col('id', 'ID do lead', 28),
  col('situation', 'Situação na agenda', 22),
  col('client', 'Cliente', 30),
  col('event_type', 'Tipo de evento', 14),
  col('date', 'Data do evento', 14, 'date'),
  col('city', 'Cidade', 18),
  col('venue', 'Local do evento', 28),
  col('stage', 'Etapa comercial', 18),
  col('attractions', 'Atrações', 30, 'text', true),
  col('assessor', 'Assessor(a)', 20),
  col('assessor_phone', 'Telefone da assessoria', 20),
  col('phone', 'Telefone / WhatsApp do cliente', 22),
  col('source', 'Origem do lead', 18),
  col('observations', 'Observações gerais', 50, 'text', true),
  col('created_at', 'Criado em', 17, 'datetime'),
  col('updated_at', 'Atualizado em', 17, 'datetime'),
]

const CANCELLED_COLUMNS: ExportColumn[] = [
  col('id', 'ID do evento', 28),
  col('client', 'Evento / cliente', 30),
  col('date', 'Data originalmente programada', 16, 'date'),
  col('time', 'Horário', 16),
  col('venue', 'Local do evento', 28),
  col('event_status', 'Status do evento', 16),
  col('situation', 'Situação na agenda', 16),
  col('reason', 'Motivo do cancelamento', 50, 'text', true),
  col('cancelled_at', 'Data do cancelamento', 17, 'datetime'),
]

const TEAM_COLUMNS: ExportColumn[] = [
  col('link_id', 'ID do vínculo', 28),
  col('event_id', 'ID do evento', 28),
  col('event', 'Evento / cliente', 30),
  col('date', 'Data do evento', 14, 'date'),
  col('situation', 'Situação do evento', 20),
  col('person', 'Profissional', 26),
  col('role', 'Função / instrumento', 22),
  col('participation', 'Tipo de participação', 18),
  col('confirmation', 'Status de confirmação', 18),
  col('confirmed_at', 'Confirmado em', 17, 'datetime'),
]

const OPS_COLUMNS: ExportColumn[] = [
  col('id', 'ID do evento', 28),
  col('event', 'Evento / cliente', 30),
  col('date', 'Data do evento', 14, 'date'),
  col('time', 'Horário', 16),
  col('venue', 'Local do evento', 28),
  col('address', 'Endereço', 34, 'text', true),
  col('situation', 'Situação na agenda', 20),
  col('technical_visit', 'Visita técnica', 14, 'date'),
  col('has_sound', 'Local tem som', 12),
  col('has_light', 'Local tem luz', 12),
  col('alignments', 'Alinhamentos do evento', 70, 'text', true),
  col('team_notes', 'Observações da equipe', 50, 'text', true),
]

const INFO_COLUMNS: ExportColumn[] = [
  col('field', 'Informação', 36),
  col('detail', 'Conteúdo', 90, 'text', true),
]

// ── Montagem ───────────────────────────────────────────────────────────────

export function buildAgendaExport({ band, events, leads, now }: AgendaExportInput): AgendaExport {
  const stages = labelMap(band.pipeline_stages, DEFAULT_STAGES)
  const sources = labelMap(band.lead_sources, DEFAULT_SOURCES)
  const stageLabel = (k: string) => stages.get(k) ?? k
  const sourceLabel = (k: string | null) => (k ? sources.get(k) ?? k : null)

  // getCalendarEventColor compara com o dia LOCAL de `today`; montamos uma data local com o
  // dia de São Paulo para a regra valer igual em qualquer fuso de servidor.
  const [y, m, d] = saoPauloDateKey(now).split('-').map(Number)
  const today = new Date(y, m - 1, d)

  const sortedEvents = [...events].sort(byDate)
  const sortedLeads = [...leads].sort(byDate)

  const eventSituation = new Map(sortedEvents.map(e => [
    e.id, situationOf('event', e.event_date, e.lead.status, e.cancelled_at != null, today),
  ]))

  const eventAgendaRow = (e: ExportEvent): ExportRow => {
    const s = eventSituation.get(e.id)!
    return {
      tone: s.tone,
      cells: {
        id: e.id, lead_id: e.lead_id, kind: 'Evento', situation: s.label,
        client: cleanText(e.client_name), event_type: EVENT_TYPE_LABELS[e.event_type] ?? e.event_type,
        date: e.event_date, time: cleanText(e.event_time), city: cleanText(e.lead.city),
        venue: cleanText(e.venue_name), address: cleanText(e.venue_address),
        event_status: EVENT_STATUS_LABELS[e.status] ?? e.status, stage: stageLabel(e.lead.status),
        attractions: attractionsText(e.lead.lead_attractions), assessor: cleanText(e.lead.assessor),
        assessor_phone: cleanText(e.lead.assessor_phone), phone: cleanText(e.lead.phone),
        source: cleanText(sourceLabel(e.lead.source)), observations: cleanText(e.lead.observations),
        created_at: wall(e.created_at), updated_at: wall(e.updated_at),
      },
    }
  }

  const leadAgendaRow = (l: ExportLead): ExportRow => {
    const s = situationOf('lead', l.event_date, l.status, false, today)
    return {
      tone: s.tone,
      cells: {
        id: l.id, lead_id: l.id, kind: 'Lead', situation: s.label,
        client: cleanText(l.client_name), event_type: EVENT_TYPE_LABELS[l.event_type] ?? l.event_type,
        date: l.event_date, time: null, city: cleanText(l.city), venue: cleanText(l.venue_name),
        address: null, event_status: null, stage: stageLabel(l.status),
        attractions: attractionsText(l.lead_attractions), assessor: cleanText(l.assessor),
        assessor_phone: cleanText(l.assessor_phone), phone: cleanText(l.phone),
        source: cleanText(sourceLabel(l.source)), observations: cleanText(l.observations),
        created_at: wall(l.created_at), updated_at: wall(l.updated_at),
      },
    }
  }

  // Agenda Completa: eventos + leads não convertidos, intercalados por data.
  const agendaRows = [
    ...sortedEvents.map(e => ({ key: e, row: eventAgendaRow(e) })),
    ...sortedLeads.map(l => ({ key: l, row: leadAgendaRow(l) })),
  ].sort((a, b) => byDate(a.key, b.key)).map(x => x.row)

  const eventsRows: ExportRow[] = sortedEvents.map(e => {
    const base = eventAgendaRow(e)
    return {
      tone: base.tone,
      cells: {
        id: e.id, lead_id: e.lead_id, situation: base.cells.situation, client: base.cells.client,
        event_type: base.cells.event_type, date: e.event_date, time: base.cells.time, city: base.cells.city,
        venue: base.cells.venue, address: base.cells.address, attractions: base.cells.attractions,
        event_status: base.cells.event_status, stage: base.cells.stage, cancelled_at: wall(e.cancelled_at),
      },
    }
  })

  const leadsRows: ExportRow[] = sortedLeads.map(l => {
    const { cells, tone } = leadAgendaRow(l)
    return {
      tone,
      cells: {
        id: l.id, situation: cells.situation, client: cells.client, event_type: cells.event_type,
        date: l.event_date, city: cells.city, venue: cells.venue, stage: cells.stage,
        attractions: cells.attractions, assessor: cells.assessor, assessor_phone: cells.assessor_phone,
        phone: cells.phone, source: cells.source, observations: cells.observations,
        created_at: cells.created_at, updated_at: cells.updated_at,
      },
    }
  })

  const cancelled = sortedEvents.filter(e => e.cancelled_at != null)
  const cancelledRows: ExportRow[] = cancelled.map(e => ({
    tone: 'red',
    cells: {
      id: e.id, client: cleanText(e.client_name), date: e.event_date, time: cleanText(e.event_time),
      venue: cleanText(e.venue_name), event_status: EVENT_STATUS_LABELS[e.status] ?? e.status,
      situation: 'Cancelado', reason: cleanText(e.cancellation_reason), cancelled_at: wall(e.cancelled_at),
    },
  }))

  const teamRows: ExportRow[] = sortedEvents.flatMap(e => {
    const s = eventSituation.get(e.id)!
    return e.event_musicians.map(em => ({
      tone: s.tone,
      cells: {
        link_id: em.id, event_id: e.id, event: cleanText(e.client_name), date: e.event_date,
        situation: s.label, person: cleanText(em.user?.name ?? null), role: cleanText(em.instrument),
        participation: em.user ? 'Músico / equipe' : 'Vaga em aberto',
        confirmation: CONFIRM_STATUS_LABELS[em.status] ?? em.status, confirmed_at: wall(em.confirmed_at),
      },
    }))
  })

  const opsRows: ExportRow[] = sortedEvents.map(e => {
    const s = eventSituation.get(e.id)!
    return {
      tone: s.tone,
      cells: {
        id: e.id, event: cleanText(e.client_name), date: e.event_date, time: cleanText(e.event_time),
        venue: cleanText(e.venue_name), address: cleanText(e.venue_address), situation: s.label,
        technical_visit: e.technical_visit_date, has_sound: yesNo(e.venue_has_sound),
        has_light: yesNo(e.venue_has_light), alignments: htmlToText(e.notes), team_notes: cleanText(e.team_notes),
      },
    }
  })

  const counts: AgendaExportCounts = {
    total: agendaRows.length,
    events: sortedEvents.length,
    leads: sortedLeads.length,
    cancelled: cancelled.length,
    teamLinks: teamRows.length,
  }

  const info: [string, CellValue][] = [
    ['Sistema', 'PanelAp'],
    ['Banda', cleanText(band.name)],
    ['Data e horário da exportação', formatBR(now)],
    ['Fuso horário', `${EXPORT_TIME_ZONE} (horário de Brasília)`],
    ['Total de registros na agenda', counts.total],
    ['Eventos', counts.events],
    ['Leads agendados (não convertidos)', counts.leads],
    ['Eventos cancelados', counts.cancelled],
    ['Vínculos de equipe', counts.teamLinks],
    ['Versão do formato', String(EXPORT_FORMAT_VERSION)],
    ['Observações',
      'Este arquivo é uma cópia de consulta dos dados da agenda e não substitui o backup integral do banco de dados. ' +
      'Inclui todo o histórico de eventos (inclusive concluídos e cancelados) e os leads com data de evento ainda não ' +
      'convertidos em evento. Leads convertidos aparecem uma única vez, pelo evento correspondente. ' +
      'Não inclui valores financeiros (orçamentos, valores de contrato, cachês, pagamentos), anexos, contratos nem ' +
      'credenciais. Datas de evento são dias do calendário; datas de criação, atualização, confirmação e ' +
      'cancelamento estão no horário de Brasília.'],
  ]

  return {
    exportedAt: now,
    counts,
    sheets: [
      { name: 'Agenda Completa', columns: AGENDA_COLUMNS, rows: agendaRows, toneColumn: 'situation' },
      { name: 'Eventos Contratados', columns: EVENTS_COLUMNS, rows: eventsRows, toneColumn: 'situation' },
      { name: 'Leads Agendados', columns: LEADS_COLUMNS, rows: leadsRows, toneColumn: 'situation' },
      { name: 'Eventos Cancelados', columns: CANCELLED_COLUMNS, rows: cancelledRows, toneColumn: 'situation' },
      { name: 'Equipe e Fornecedores', columns: TEAM_COLUMNS, rows: teamRows, toneColumn: 'situation' },
      { name: 'Informações Operacionais', columns: OPS_COLUMNS, rows: opsRows, toneColumn: 'situation' },
      { name: 'Informações do Backup', columns: INFO_COLUMNS, rows: info.map(([field, detail]) => ({ cells: { field, detail } })) },
    ],
  }
}
