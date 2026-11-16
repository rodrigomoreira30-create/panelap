import { describe, it, expect } from 'vitest'
import ExcelJS from 'exceljs'
import { renderAgendaWorkbook } from '@/lib/agenda/export-workbook'
import { buildAgendaExport, type ExportEvent, type ExportLead } from '@/lib/agenda/export-build'

const d = (s: string) => new Date(`${s}T00:00:00.000Z`)

function event(i: number, over: Partial<ExportEvent> = {}): ExportEvent {
  return {
    id: `ev-${i}`, lead_id: `lead-${i}`, client_name: `Cliente ${i}`, event_type: 'wedding',
    event_date: d('2026-12-05'), event_time: '21h', venue_name: 'Salão', venue_address: null,
    venue_has_sound: false, venue_has_light: false, status: 'contracted', technical_visit_date: null,
    notes: null, team_notes: null, cancelled_at: null, cancellation_reason: null,
    created_at: new Date('2026-05-01T15:30:00Z'), updated_at: new Date('2026-05-01T15:30:00Z'),
    lead: { status: 'closed', city: null, phone: '1', source: null, assessor: null, assessor_phone: null, observations: null, lead_attractions: [] },
    event_musicians: [],
    ...over,
  }
}

function lead(i: number, over: Partial<ExportLead> = {}): ExportLead {
  return {
    id: `l-${i}`, client_name: `Lead ${i}`, phone: '2', event_type: 'party', event_date: d('2027-01-01'),
    city: null, venue_name: null, status: 'new_lead', source: null, assessor: null, assessor_phone: null,
    observations: null, created_at: new Date('2026-05-01T15:30:00Z'), updated_at: new Date('2026-05-01T15:30:00Z'),
    lead_attractions: [],
    ...over,
  }
}

async function roundTrip(events: ExportEvent[], leads: ExportLead[] = []) {
  const exp = buildAgendaExport({
    band: { name: 'Banda', pipeline_stages: null, lead_sources: null },
    events, leads, now: new Date('2026-11-16T15:00:00Z'),
  })
  const buffer = await renderAgendaWorkbook(exp)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer as unknown as ArrayBuffer)
  return { wb, exp, buffer }
}

function headerIndex(ws: ExcelJS.Worksheet, header: string): number {
  let idx = -1
  ws.getRow(1).eachCell((c, n) => { if (c.value === header) idx = n })
  if (idx < 0) throw new Error(`coluna ${header} ausente`)
  return idx
}

describe('renderAgendaWorkbook', () => {
  it('gera um .xlsx válido com as 7 abas, cabeçalho em negrito, filtro e 1ª linha congelada', async () => {
    const { wb, buffer } = await roundTrip([event(1)], [lead(1)])
    expect(buffer.subarray(0, 2).toString()).toBe('PK') // zip
    expect(wb.worksheets.map(w => w.name)).toEqual([
      'Agenda Completa', 'Eventos Contratados', 'Leads Agendados', 'Eventos Cancelados',
      'Equipe e Fornecedores', 'Informações Operacionais', 'Informações do Backup',
    ])
    for (const ws of wb.worksheets) {
      expect(ws.getRow(1).getCell(1).font?.bold).toBe(true)
      expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
      expect(ws.autoFilter).toBeTruthy()
    }
  })

  it('datas em DD/MM/AAAA no dia correto e horário preservado como texto', async () => {
    const { wb } = await roundTrip([event(1, { event_time: '20:30 às 01:00' })])
    const ws = wb.getWorksheet('Agenda Completa')!
    const dateCell = ws.getRow(2).getCell(headerIndex(ws, 'Data do evento'))
    expect(dateCell.numFmt).toBe('dd/mm/yyyy')
    expect((dateCell.value as Date).toISOString().slice(0, 10)).toBe('2026-12-05')
    const timeCell = ws.getRow(2).getCell(headerIndex(ws, 'Horário'))
    expect(timeCell.type).toBe(ExcelJS.ValueType.String)
    expect(timeCell.value).toBe('20:30 às 01:00')
  })

  it('textos com cara de fórmula, HTML e caracteres especiais ficam como texto, nunca fórmula', async () => {
    const perigosos = ['=1+1', '+5511999', '-SOMA(A1)', '@cmd', '=HYPERLINK("http://x","clique")', '<b>"aspas" & \'apóstrofo\'</b>', 'Emoji 🎸 ç ã']
    const { wb } = await roundTrip(perigosos.map((t, i) => event(i, {
      client_name: t, lead: { ...event(0).lead, observations: t },
    })))
    const ws = wb.getWorksheet('Agenda Completa')!
    const ci = headerIndex(ws, 'Cliente')
    const oi = headerIndex(ws, 'Observações gerais')
    const vistos: string[] = []
    ws.eachRow((row, n) => {
      if (n === 1) return
      for (const idx of [ci, oi]) {
        const cell = row.getCell(idx)
        expect(cell.type).toBe(ExcelJS.ValueType.String)
        expect(cell.formula).toBeUndefined()
      }
      vistos.push(row.getCell(ci).value as string)
    })
    expect(vistos.sort()).toEqual([...perigosos].sort())
  })

  it('campo vazio vira célula vazia', async () => {
    const { wb } = await roundTrip([event(1, { venue_address: null })])
    const ws = wb.getWorksheet('Agenda Completa')!
    expect(ws.getRow(2).getCell(headerIndex(ws, 'Endereço')).value).toBeNull()
  })

  it('situação escrita e destacada com cor de fundo', async () => {
    const { wb } = await roundTrip([event(1, { cancelled_at: new Date('2026-11-01T10:00:00Z') })], [lead(1)])
    const ws = wb.getWorksheet('Agenda Completa')!
    const si = headerIndex(ws, 'Situação na agenda')
    const fills: Record<string, string | undefined> = {}
    ws.eachRow((row, n) => {
      if (n === 1) return
      const c = row.getCell(si)
      fills[c.value as string] = (c.fill as ExcelJS.FillPattern | undefined)?.fgColor?.argb
    })
    expect(Object.keys(fills).sort()).toEqual(['Cancelado', 'Lead agendado'])
    expect(fills['Cancelado']).not.toBe(fills['Lead agendado'])
    expect(fills['Cancelado']).toBeTruthy()
  })

  it('volume: 5.000 eventos, 3.000 leads e 20.000 vínculos sem truncar', async () => {
    const events = Array.from({ length: 5000 }, (_, i) => event(i, {
      event_date: d(`20${20 + (i % 10)}-0${1 + (i % 9)}-1${i % 10}`),
      event_musicians: Array.from({ length: 4 }, (_, k) => ({
        id: `em-${i}-${k}`, instrument: 'Voz', status: 'confirmed', confirmed_at: null, user: { name: `M${k}` },
      })),
    }))
    const leads = Array.from({ length: 3000 }, (_, i) => lead(i))
    const { wb, exp } = await roundTrip(events, leads)
    expect(exp.counts).toMatchObject({ total: 8000, events: 5000, leads: 3000, teamLinks: 20000 })
    expect(wb.getWorksheet('Agenda Completa')!.actualRowCount).toBe(8001)
    expect(wb.getWorksheet('Eventos Contratados')!.actualRowCount).toBe(5001)
    expect(wb.getWorksheet('Leads Agendados')!.actualRowCount).toBe(3001)
    expect(wb.getWorksheet('Equipe e Fornecedores')!.actualRowCount).toBe(20001)
  }, 60000)
})
