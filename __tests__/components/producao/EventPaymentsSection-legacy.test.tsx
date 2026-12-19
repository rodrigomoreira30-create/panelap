import { render, screen } from '@testing-library/react'
import { EventPaymentsSection } from '@/components/producao/EventPaymentsSection'

const p = { id: 'p1', finance_id: 'f', payment_date: '2026-12-10T00:00:00.000Z', amount: 5000, payment_method: 'PIX', notes: null }

describe('EventPaymentsSection — recebido antes do controle por lançamentos', () => {
  it('mostra a linha "Sem data" com o valor histórico, em vez de "Nenhum recebimento registrado"', () => {
    render(<EventPaymentsSection financeId="f" payments={[]} legacyReceived={10000} onChange={() => {}} />)
    const row = screen.getByTestId('legacy-received')
    expect(row).toHaveTextContent('Sem data')
    expect(row).toHaveTextContent('R$ 10.000,00')
    expect(row).toHaveTextContent('Recebido antes do controle por lançamentos')
    expect(screen.queryByText('Nenhum recebimento registrado.')).not.toBeInTheDocument()
  })

  it('mostra o histórico junto com os novos lançamentos; a linha histórica não tem editar/excluir', () => {
    render(<EventPaymentsSection financeId="f" payments={[p]} legacyReceived={10000} onChange={() => {}} />)
    expect(screen.getByTestId('legacy-received')).toBeInTheDocument()
    expect(screen.getByText('R$ 5.000,00')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Excluir recebimento')).toHaveLength(1)
  })

  it('sem histórico: comportamento de antes', () => {
    render(<EventPaymentsSection financeId="f" payments={[]} onChange={() => {}} />)
    expect(screen.queryByTestId('legacy-received')).not.toBeInTheDocument()
    expect(screen.getByText('Nenhum recebimento registrado.')).toBeInTheDocument()
  })
})
