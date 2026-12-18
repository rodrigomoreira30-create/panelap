import { prisma } from '@/lib/prisma'
import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { isStaffRole } from '@/lib/auth/roles'
import { OverdueDetailClient } from '@/components/financas/OverdueDetailClient'

/** Detalhamento dos "Pagamentos em atraso" — mesma permissão do Financeiro Geral.
 *  Os dados vêm de GET /api/financas/atrasados, que valida a sessão e a banda de novo. */
export default async function PagamentosEmAtrasoPage({
  params,
}: {
  params: Promise<{ bandSlug: string }>
}) {
  const { bandSlug } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const dbUser = await prisma.user.findUnique({ where: { supabase_id: user.id } })
  if (!dbUser) redirect('/login')

  const band = await prisma.band.findUnique({ where: { slug: bandSlug }, select: { id: true } })
  if (!band || band.id !== dbUser.band_id) return notFound()

  if (!isStaffRole(dbUser.role)) redirect(`/${bandSlug}`)

  return (
    <div className="p-6 space-y-6">
      <OverdueDetailClient bandSlug={bandSlug} />
    </div>
  )
}
