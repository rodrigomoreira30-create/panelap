import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('@/lib/auth/session', () => ({ getSessionUser: vi.fn() }))
vi.mock('@/lib/agenda/export-data', () => ({ loadAgendaExportData: vi.fn() }))

import { GET } from '@/app/api/agenda/export/route'
import { getSessionUser } from '@/lib/auth/session'
import { loadAgendaExportData } from '@/lib/agenda/export-data'

const user = (role: string, band_id = 'band-1') => ({ id: 'u1', band_id, supabase_id: 's1', role })

const event = {
  id: 'ev-1', lead_id: 'lead-1', client_name: 'Lucas & Sabrina', event_type: 'wedding',
  event_date: new Date('2026-12-05T00:00:00Z'), event_time: '21h', venue_name: 'Salão', venue_address: null,
  venue_has_sound: false, venue_has_light: false, status: 'contracted', technical_visit_date: null,
  notes: null, team_notes: null, cancelled_at: null, cancellation_reason: null,
  created_at: new Date('2026-05-01T00:00:00Z'), updated_at: new Date('2026-05-01T00:00:00Z'),
  lead: { status: 'closed', city: null, phone: '1', source: null, assessor: null, assessor_phone: null, observations: null, lead_attractions: [] },
  event_musicians: [],
}

describe('GET /api/agenda/export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(loadAgendaExportData).mockResolvedValue({
      band: { name: 'Sapo Brasilis', pipeline_stages: null, lead_sources: null },
      events: [event] as any,
      leads: [],
    })
  })

  it('401 sem sessão', async () => {
    vi.mocked(getSessionUser).mockResolvedValueOnce(null)
    const res = await GET()
    expect(res.status).toBe(401)
    expect(loadAgendaExportData).not.toHaveBeenCalled()
  })

  it.each(['commercial', 'producer', 'singer', 'musician'])('403 para o perfil %s (só admin exporta)', async role => {
    vi.mocked(getSessionUser).mockResolvedValueOnce(user(role) as any)
    const res = await GET()
    expect(res.status).toBe(403)
    expect(loadAgendaExportData).not.toHaveBeenCalled()
  })

  it('admin baixa o .xlsx só da própria banda, com cabeçalhos de download e sem cache', async () => {
    vi.mocked(getSessionUser).mockResolvedValueOnce(user('admin', 'band-7') as any)
    const res = await GET()

    expect(res.status).toBe(200)
    expect(loadAgendaExportData).toHaveBeenCalledWith('band-7')
    expect(res.headers.get('Content-Type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(res.headers.get('Content-Disposition')).toMatch(/^attachment; filename="PanelAp_Backup_Agenda_\d{4}-\d{2}-\d{2}\.xlsx"$/)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Export-Count')).toBe('1')
    const body = Buffer.from(await res.arrayBuffer())
    expect(body.subarray(0, 2).toString()).toBe('PK')
  })

  it('erro interno vira mensagem genérica, sem detalhes nem dados pessoais no log', async () => {
    vi.mocked(getSessionUser).mockResolvedValueOnce(user('admin') as any)
    vi.mocked(loadAgendaExportData).mockRejectedValueOnce(
      Object.assign(new Error('Exportação incompleta: eventos 1/2'), { meta: { cliente: 'Maria 11999998888' } }),
    )
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await GET()

    expect(res.status).toBe(500)
    const json = await res.json()
    expect(json).toEqual({ error: 'Não foi possível gerar a exportação da agenda. Tente novamente em instantes.' })
    const logged = JSON.stringify(spy.mock.calls)
    expect(logged).not.toContain('Maria')
    expect(logged).not.toContain('11999998888')
    spy.mockRestore()
  })
})
