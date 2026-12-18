import { NextResponse } from 'next/server'
import { forbiddenUnlessStaff } from '@/lib/auth/roles'
import { getSessionUser } from '@/lib/auth/session'
import { prisma } from '@/lib/prisma'
import { serializeFinance } from '@/lib/financas'
import { reconcileTeamCosts } from '@/lib/finance-service'
import { civilDayInTimezone, toISODate } from '@/lib/dashboard-period'
import { computeOverdueEntries, summarizeOverdue } from '@/lib/financas-overdue'

/** Pagamentos em atraso da banda, em TODOS os períodos (independe do mês do Financeiro
 *  Geral). Mesma permissão do Financeiro Geral (GET /api/financas): só o painel (staff);
 *  músicos recebem 403. Os dados são sempre filtrados pela banda do usuário da sessão. */
export async function GET() {
  const sessionUser = await getSessionUser()
  if (!sessionUser) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const forbidden = forbiddenUnlessStaff(sessionUser)
  if (forbidden) return forbidden

  const today = civilDayInTimezone(new Date())
  const todayISO = toISODate(today)

  // Custos de equipe vêm da Formação: garante as linhas antes de ler as pendências,
  // como o Financeiro Geral faz antes de somar os custos.
  await reconcileTeamCosts({ bandId: sessionUser.band_id })

  const rows = await prisma.eventFinance.findMany({
    where: {
      band_id: sessionUser.band_id,
      // Só eventos anteriores a hoje podem ter despesas vencidas (vencimento = data do evento).
      event_date: { lt: today },
      items: { some: { paid: false } },
    },
    include: {
      items: { where: { paid: false }, orderBy: { created_at: 'asc' } },
      event: { select: { cancelled_at: true } },
    },
    orderBy: { event_date: 'asc' },
  })

  const finances = rows.map(r => ({ ...serializeFinance(r), cancelled: r.event?.cancelled_at != null }))
  const entries = computeOverdueEntries(finances, todayISO)

  return NextResponse.json({
    data: { today: todayISO, summary: summarizeOverdue(entries), entries },
  })
}
