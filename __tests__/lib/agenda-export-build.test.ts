import { describe, it, expect } from 'vitest'
import {
  buildAgendaExport,
  htmlToText,
  cleanText,
  type ExportEvent,
  type ExportLead,
  type AgendaExportInput,
} from '@/lib/agenda/export-build'

const d = (s: string) => new Date(`${s}T00:00:00.000Z`)

function event(over: Partial<ExportEvent> = {}): ExportEvent {
  return {
    id: 'ev-1', lead_id: 'lead-1', client_name: 'Lucas & Sabrina', event_type: 'wedding',
    event_date: d('2026-12-05'), event_time: '21h às 2h', venue_name: 'Espaço Jardim',
    venue_address: 'Rua A, 10', venue_has_sound: true, venue_has_light: false, status: 'contracted',
    technical_visit_date: null, notes: null, team_notes: null, cancelled_at: null,
    cancellation_reason: null, created_at: new Date('2026-05-01T15:30:00Z'),
    updated_at: new Date('2026-05-02T15:30:00Z'),
    lead: {
      status: 'closed', city: 'Campinas', phone: '19999990000', source: 'referral', assessor: 'Ana',
      assessor_phone: '1988880000', observations: 'Cliente prefere MPB', lead_attractions: [{ name: 'Banda' }, { name: 'DJ' }],
    },
    event_musicians: [],
    ...over,
  }
}

function lead(over: Partial<ExportLead> = {}): ExportLead {
  return {
    id: 'lead-9', client_name: 'Maria', phone: '11977776666', event_type: 'party',
    event_date: d('2027-03-10'), city: 'São Paulo', venue_name: null, status: 'proposal_sent',
    source: 'social_media', assessor: null, assessor_phone: null, observations: null,
    created_at: new Date('2026-10-01T12:00:00Z'), updated_at: new Date('2026-10-02T12:00:00Z'),
    lead_attractions: [],
    ...over,
  }
}

function input(over: Partial<AgendaExportInput> = {}): AgendaExportInput {
  return {
    band: { name: 'Sapo Brasilis', pipeline_stages: null, lead_sources: null },
    events: [],
    leads: [],
    now: new Date('2026-11-16T15:00:00Z'),
    ...over,
  }
}

function sheet(exp: ReturnType<typeof buildAgendaExport>, name: string) {
  const s = exp.sheets.find(s => s.name === name)
  if (!s) throw new Error(`aba ${name} ausente`)
  return s
}

describe('buildAgendaExport', () => {
  it('cria as 7 abas na ordem pedida', () => {
    const exp = buildAgendaExport(input())
    expect(exp.sheets.map(s => s.name)).toEqual([
      'Agenda Completa', 'Eventos Contratados', 'Leads Agendados', 'Eventos Cancelados',
      'Equipe e Fornecedores', 'Informações Operacionais', 'Informações do Backup',
    ])
  })

  it('Agenda Completa traz eventos passados e futuros e leads não convertidos, em ordem cronológica', () => {
    const exp = buildAgendaExport(input({
      events: [
        event({ id: 'futuro', event_date: d('2027-01-10') }),
        event({ id: 'antigo', lead_id: 'l-a', event_date: d('2024-02-01') }),
      ],
      leads: [lead({ id: 'lead-x', event_date: d('2026-12-01') })],
    }))
    const rows = sheet(exp, 'Agenda Completa').rows
    expect(rows.map(r => r.cells.id)).toEqual(['antigo', 'lead-x', 'futuro'])
    expect(rows.map(r => r.cells.kind)).toEqual(['Evento', 'Lead', 'Evento'])
    expect(exp.counts).toMatchObject({ total: 3, events: 2, leads: 1 })
  })

  it('situação segue a regra de cores da Agenda (cancelado > passado > fechado > aberto)', () => {
    const exp = buildAgendaExport(input({
      events: [
        event({ id: 'cancel', event_date: d('2027-01-01'), cancelled_at: new Date('2026-11-01T10:00:00Z'), cancellation_reason: 'Chuva' }),
        event({ id: 'passado', event_date: d('2025-01-01') }),
        event({ id: 'contratado', event_date: d('2026-11-16') }),
        event({ id: 'aberto', event_date: d('2027-02-01'), lead: { ...event().lead, status: 'negotiation' } }),
      ],
      leads: [lead({ id: 'lead-futuro' }), lead({ id: 'lead-passado', event_date: d('2025-06-01') })],
    }))
    const byId = Object.fromEntries(sheet(exp, 'Agenda Completa').rows.map(r => [r.cells.id, r]))
    expect(byId.cancel.cells.situation).toBe('Cancelado')
    expect(byId.cancel.tone).toBe('red')
    expect(byId.passado.cells.situation).toBe('Realizado')
    expect(byId.passado.tone).toBe('gray')
    // "hoje" (16/11 em São Paulo) não é passado
    expect(byId.contratado.cells.situation).toBe('Contratado')
    expect(byId.contratado.tone).toBe('blue')
    expect(byId.aberto.cells.situation).toBe('Orçamento em aberto')
    expect(byId.aberto.tone).toBe('orange')
    expect(byId['lead-futuro'].cells.situation).toBe('Lead agendado')
    expect(byId['lead-futuro'].tone).toBe('orange')
    expect(byId['lead-passado'].cells.situation).toBe('Data passada (lead)')
  })

  it('preenche os campos da Agenda Completa com rótulos e deixa vazio o que não existe', () => {
    const exp = buildAgendaExport(input({ events: [event()], leads: [lead()] }))
    const [ev, ld] = sheet(exp, 'Agenda Completa').rows
    expect(ev.cells).toMatchObject({
      id: 'ev-1', lead_id: 'lead-1', kind: 'Evento', client: 'Lucas & Sabrina', event_type: 'Casamento',
      date: d('2026-12-05'), time: '21h às 2h', city: 'Campinas', venue: 'Espaço Jardim', address: 'Rua A, 10',
      event_status: 'Contratado', stage: 'Fechado', attractions: 'Banda, DJ', assessor: 'Ana',
      assessor_phone: '1988880000', phone: '19999990000', source: 'Indicação', observations: 'Cliente prefere MPB',
    })
    expect(ld.cells).toMatchObject({
      id: 'lead-9', lead_id: 'lead-9', kind: 'Lead', event_type: 'Festa', stage: 'Proposta Enviada',
      source: 'Redes Sociais', venue: null, time: null, address: null, event_status: null, assessor: null,
    })
  })

  it('usa as etapas e origens personalizadas da banda, com fallback para a chave crua', () => {
    const exp = buildAgendaExport(input({
      band: {
        name: 'X',
        pipeline_stages: [{ key: 'proposal_sent', label: 'Proposta' }],
        lead_sources: [{ key: 'insta', label: 'Instagram' }],
      },
      leads: [lead({ source: 'insta' }), lead({ id: 'l2', status: 'etapa_removida', source: 'desconhecida' })],
    }))
    const byId = Object.fromEntries(sheet(exp, 'Leads Agendados').rows.map(r => [r.cells.id, r.cells]))
    expect(byId['lead-9']).toMatchObject({ stage: 'Proposta', source: 'Instagram' })
    expect(byId.l2).toMatchObject({ stage: 'etapa_removida', source: 'desconhecida' })
  })

  it('não inclui nenhum valor financeiro nem token em nenhuma aba', () => {
    const exp = buildAgendaExport(input({ events: [event({ event_musicians: [{
      id: 'em1', instrument: 'Bateria', status: 'confirmed', confirmed_at: null, user: { name: 'André' },
    }] })], leads: [lead()] }))
    const keys = exp.sheets.flatMap(s => s.columns.map(c => c.key))
    for (const k of keys) expect(k).not.toMatch(/cache|value|budget|price|valor|token|url/i)
  })

  it('Eventos Contratados lista todos os eventos, inclusive concluídos e cancelados', () => {
    const exp = buildAgendaExport(input({
      events: [event({ id: 'a', status: 'done' }), event({ id: 'b', lead_id: 'l-b', cancelled_at: new Date('2026-10-01T10:00:00Z') })],
      leads: [lead()],
    }))
    const rows = sheet(exp, 'Eventos Contratados').rows
    expect(rows.map(r => r.cells.id).sort()).toEqual(['a', 'b'])
    expect(rows.find(r => r.cells.id === 'a')!.cells.event_status).toBe('Concluído')
  })

  it('Eventos Cancelados traz motivo e data do cancelamento (no fuso de São Paulo)', () => {
    const exp = buildAgendaExport(input({
      events: [
        event({ id: 'c', cancelled_at: new Date('2026-11-01T02:30:00Z'), cancellation_reason: 'Cliente desistiu' }),
        event({ id: 'ok', lead_id: 'l2' }),
      ],
    }))
    const rows = sheet(exp, 'Eventos Cancelados').rows
    expect(rows).toHaveLength(1)
    expect(rows[0].cells).toMatchObject({ id: 'c', reason: 'Cliente desistiu', situation: 'Cancelado' })
    // 01/11 02:30 UTC = 31/10 23:30 em São Paulo
    expect((rows[0].cells.cancelled_at as Date).toISOString()).toBe('2026-10-31T23:30:00.000Z')
    expect(exp.counts.cancelled).toBe(1)
  })

  it('Equipe lista um vínculo por linha, com vaga em aberto identificada e sem cachê', () => {
    const exp = buildAgendaExport(input({ events: [event({ event_musicians: [
      { id: 'em1', instrument: 'Bateria', status: 'confirmed', confirmed_at: new Date('2026-11-02T13:00:00Z'), user: { name: 'André' } },
      { id: 'em2', instrument: 'Baixo', status: 'pending', confirmed_at: null, user: null },
    ] })] }))
    const rows = sheet(exp, 'Equipe e Fornecedores').rows
    expect(rows.map(r => r.cells)).toEqual([
      expect.objectContaining({ link_id: 'em1', event_id: 'ev-1', person: 'André', role: 'Bateria', participation: 'Músico / equipe', confirmation: 'Confirmado' }),
      expect.objectContaining({ link_id: 'em2', person: null, role: 'Baixo', participation: 'Vaga em aberto', confirmation: 'Pendente' }),
    ])
    expect(exp.counts.teamLinks).toBe(2)
  })

  it('Informações Operacionais converte os Alinhamentos de HTML para texto legível', () => {
    const exp = buildAgendaExport(input({ events: [event({
      notes: '<p>Montagem às <strong>15h</strong></p><ul><li>Passagem de som 18h</li><li>Rider &amp; mapa</li></ul><script>alert(1)</script>',
      team_notes: 'Levar extensão\nChegar cedo',
      technical_visit_date: d('2026-11-20'),
    })] }))
    const row = sheet(exp, 'Informações Operacionais').rows[0].cells
    expect(row.alignments).toBe('Montagem às 15h\n• Passagem de som 18h\n• Rider & mapa')
    expect(row.team_notes).toBe('Levar extensão\nChegar cedo')
    expect(row).toMatchObject({ has_sound: 'Sim', has_light: 'Não', technical_visit: d('2026-11-20') })
  })

  it('Informações do Backup registra banda, contagens, fuso e versão do formato', () => {
    const exp = buildAgendaExport(input({ events: [event()], leads: [lead()] }))
    const info = Object.fromEntries(sheet(exp, 'Informações do Backup').rows.map(r => [r.cells.field, r.cells.detail]))
    expect(info).toMatchObject({
      'Sistema': 'PanelAp',
      'Banda': 'Sapo Brasilis',
      'Data e horário da exportação': '16/11/2026 12:00',
      'Fuso horário': 'America/Sao_Paulo (horário de Brasília)',
      'Total de registros na agenda': 2,
      'Eventos': 1,
      'Leads agendados (não convertidos)': 1,
      'Eventos cancelados': 0,
      'Vínculos de equipe': 0,
    })
    expect(String(info['Versão do formato'])).toMatch(/^\d+$/)
    expect(String(info['Observações'])).toMatch(/não substitui o backup integral do banco de dados/)
  })

  it('tolera registros incompletos sem quebrar', () => {
    const exp = buildAgendaExport(input({
      events: [event({ event_time: null, venue_address: null, notes: null, lead: {
        status: 'closed', city: null, phone: '', source: null, assessor: null, assessor_phone: null,
        observations: null, lead_attractions: [],
      } })],
    }))
    const row = sheet(exp, 'Agenda Completa').rows[0].cells
    expect(row).toMatchObject({ time: null, address: null, city: null, phone: null, source: null, attractions: null })
  })

  it('mesmo cliente com dois eventos gera duas linhas', () => {
    const exp = buildAgendaExport(input({ events: [
      event({ id: 'e1', lead_id: 'l1' }), event({ id: 'e2', lead_id: 'l2', event_date: d('2027-05-01') }),
    ] }))
    expect(sheet(exp, 'Agenda Completa').rows).toHaveLength(2)
  })
})

describe('htmlToText', () => {
  it('converte parágrafos, quebras e listas e decodifica entidades', () => {
    expect(htmlToText('<p>A<br>B</p><p>&lt;b&gt; &quot;x&quot; &#39;y&#39; &#233; &#xE9;&nbsp;z</p>'))
      .toBe('A\nB\n<b> "x" \'y\' é é z')
  })

  it('remove scripts, estilos e atributos sem executar nada', () => {
    expect(htmlToText('<style>p{}</style><img src=x onerror="alert(1)">Oi<script>evil()</script>')).toBe('Oi')
  })

  it('não decodifica duas vezes (&amp;lt; vira o texto &lt;)', () => {
    expect(htmlToText('&amp;lt;')).toBe('&lt;')
  })

  it('vazio ou nulo vira null', () => {
    expect(htmlToText(null)).toBeNull()
    expect(htmlToText('<p></p>')).toBeNull()
  })
})

describe('cleanText', () => {
  it('remove caracteres de controle inválidos no XML do Excel, preservando quebras e tabs', () => {
    expect(cleanText('a\u0000b\u0007c\nd\te')).toBe('abc\nd\te')
  })

  it('mantém o conteúdo de textos com cara de fórmula (a proteção é o tipo da célula)', () => {
    expect(cleanText('=HYPERLINK("http://x")')).toBe('=HYPERLINK("http://x")')
  })

  it('texto em branco vira null', () => {
    expect(cleanText('   ')).toBeNull()
    expect(cleanText(null)).toBeNull()
  })
})
