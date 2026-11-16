import { NextResponse } from 'next/server'
import { canExportAgenda } from '@/lib/auth/roles'
import { getSessionUser } from '@/lib/auth/session'
import { loadAgendaExportData } from '@/lib/agenda/export-data'
import { buildAgendaExport, saoPauloDateKey } from '@/lib/agenda/export-build'
import { renderAgendaWorkbook } from '@/lib/agenda/export-workbook'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** Backup completo da Agenda Geral em .xlsx — somente leitura, só administradores, só a
 *  banda da sessão. Gerado em memória e devolvido direto (nada é gravado em disco). */
export async function GET() {
  const sessionUser = await getSessionUser()
  if (!sessionUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canExportAgenda(sessionUser.role)) {
    return NextResponse.json({ error: 'Apenas administradores podem exportar a agenda.' }, { status: 403 })
  }

  try {
    const now = new Date()
    const data = await loadAgendaExportData(sessionUser.band_id)
    const exp = buildAgendaExport({ ...data, now })
    const buffer = await renderAgendaWorkbook(exp)

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': XLSX_MIME,
        'Content-Disposition': `attachment; filename="PanelAp_Backup_Agenda_${saoPauloDateKey(now)}.xlsx"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
        'X-Export-Count': String(exp.counts.total),
      },
    })
  } catch (err) {
    // Só o tipo do erro — mensagens/metadados do Prisma podem carregar dados de clientes.
    console.error('[agenda/export] falha ao gerar exportação:', err instanceof Error ? err.name : 'erro desconhecido')
    return NextResponse.json(
      { error: 'Não foi possível gerar a exportação da agenda. Tente novamente em instantes.' },
      { status: 500 },
    )
  }
}
