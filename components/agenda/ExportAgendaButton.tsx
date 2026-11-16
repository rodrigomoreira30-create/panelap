'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Feedback = { kind: 'success' | 'error'; text: string } | null

const FALLBACK_NAME = 'PanelAp_Backup_Agenda.xlsx'

function fileNameFrom(disposition: string | null): string {
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? FALLBACK_NAME
}

/** Baixa o backup completo da Agenda (.xlsx) sem sair da página. A permissão é validada
 *  no servidor (/api/agenda/export); o botão só é exibido para administradores. */
export function ExportAgendaButton() {
  const [loading, setLoading] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)

  async function handleExport() {
    setLoading(true)
    setFeedback(null)
    try {
      const res = await fetch('/api/agenda/export', { cache: 'no-store' })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        setFeedback({ kind: 'error', text: body?.error ?? 'Não foi possível exportar a agenda. Tente novamente.' })
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileNameFrom(res.headers.get('Content-Disposition'))
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 0)

      const count = Number(res.headers.get('X-Export-Count') ?? 0)
      setFeedback({ kind: 'success', text: `Agenda exportada: ${count} ${count === 1 ? 'compromisso' : 'compromissos'}.` })
    } catch {
      setFeedback({ kind: 'error', text: 'Não foi possível exportar a agenda. Verifique sua conexão e tente novamente.' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-3">
      {feedback && (
        <span
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`text-xs ${feedback.kind === 'error' ? 'text-red-600' : 'text-green-700'}`}
        >
          {feedback.text}
        </span>
      )}
      <Button variant="outline" size="sm" onClick={handleExport} disabled={loading}>
        {loading
          ? <><Loader2 size={14} className="mr-2 animate-spin" /> Gerando arquivo...</>
          : <><Download size={14} className="mr-2" /> Exportar Agenda</>}
      </Button>
    </div>
  )
}
