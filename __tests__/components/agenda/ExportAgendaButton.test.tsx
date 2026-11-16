import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ExportAgendaButton } from '@/components/agenda/ExportAgendaButton'

const fetchMock = vi.fn()
const createObjectURL = vi.fn(() => 'blob:fake')
const revokeObjectURL = vi.fn()
let clickSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  Object.assign(URL, { createObjectURL, revokeObjectURL })
  clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  clickSpy.mockRestore()
})

function okResponse(count: string) {
  return {
    ok: true,
    headers: new Headers({
      'Content-Disposition': 'attachment; filename="PanelAp_Backup_Agenda_2026-11-16.xlsx"',
      'X-Export-Count': count,
    }),
    blob: async () => new Blob(['PK']),
  }
}

describe('ExportAgendaButton', () => {
  it('baixa o arquivo com o nome do servidor, mostra carregando e a quantidade exportada', async () => {
    let resolve!: (v: unknown) => void
    fetchMock.mockReturnValueOnce(new Promise(r => { resolve = r }))
    render(<ExportAgendaButton />)

    fireEvent.click(screen.getByRole('button', { name: /Exportar Agenda/ }))
    expect(await screen.findByRole('button', { name: /Gerando/ })).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledWith('/api/agenda/export', { cache: 'no-store' })

    resolve(okResponse('42'))
    expect(await screen.findByText('Agenda exportada: 42 compromissos.')).toBeInTheDocument()
    expect(clickSpy).toHaveBeenCalledTimes(1)
    const anchor = clickSpy.mock.contexts[0] as HTMLAnchorElement
    expect(anchor.download).toBe('PanelAp_Backup_Agenda_2026-11-16.xlsx')
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake'))
    expect(screen.getByRole('button', { name: /Exportar Agenda/ })).toBeEnabled()
  })

  it('usa singular para um compromisso', async () => {
    fetchMock.mockResolvedValueOnce(okResponse('1'))
    render(<ExportAgendaButton />)
    fireEvent.click(screen.getByRole('button', { name: /Exportar Agenda/ }))
    expect(await screen.findByText('Agenda exportada: 1 compromisso.')).toBeInTheDocument()
  })

  it('mostra a mensagem do servidor quando a exportação é negada', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Apenas administradores podem exportar a agenda.' }) })
    render(<ExportAgendaButton />)
    fireEvent.click(screen.getByRole('button', { name: /Exportar Agenda/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Apenas administradores podem exportar a agenda.')
    expect(clickSpy).not.toHaveBeenCalled()
  })

  it('falha de rede vira mensagem clara', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<ExportAgendaButton />)
    fireEvent.click(screen.getByRole('button', { name: /Exportar Agenda/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível exportar a agenda. Verifique sua conexão e tente novamente.')
  })
})
