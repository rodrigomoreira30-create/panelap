/**
 * A API pública do Supabase (PostgREST/GraphQL) fica FECHADA para o schema public
 * (migration 20261222120000_fechar_api_publica): anon e authenticated não têm privilégio
 * em nenhuma tabela. Todo acesso a dados passa pelo backend via Prisma.
 *
 * Estes testes impedem que o código volte a depender da API REST para tabelas, o que
 * quebraria em produção e tentaria reabrir permissões.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..', '..')
const DIRS = ['app', 'components', 'lib', 'hooks']

function sourceFiles(dir: string): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  return entries.flatMap((name) => {
    const full = join(dir, name)
    if (name === 'node_modules' || name === 'generated') return []
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

const files = DIRS.flatMap((d) => sourceFiles(join(ROOT, d)))

describe('API pública do Supabase fechada', () => {
  it('encontra arquivos para verificar', () => {
    expect(files.length).toBeGreaterThan(50)
  })

  it('nenhum código acessa tabelas, RPC, GraphQL ou realtime pelo cliente Supabase', () => {
    const offenders = files.filter((f) => {
      const src = readFileSync(f, 'utf8')
      // .from( usado em storage (supabase.storage.from) é permitido.
      const withoutStorage = src.replace(/\.storage\s*\.from\(/g, '')
      return /\b(supabase|client|admin|sb)\w*\s*\.\s*(from|rpc|channel|schema)\s*\(/.test(withoutStorage)
    })
    expect(offenders).toEqual([])
  })

  it('a migration fecha a API e não mexe em dados', () => {
    const sql = readFileSync(
      join(ROOT, 'prisma/migrations/20261222120000_fechar_api_publica/migration.sql'),
      'utf8',
    )
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
    expect(code).toMatch(/ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY/)
    expect(code).toMatch(/REVOKE ALL ON ALL TABLES\s+IN SCHEMA public FROM anon, authenticated/)
    expect(code).toMatch(/ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES/)
    expect(code).not.toMatch(/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP)\b/i)
    expect(code).not.toMatch(/DISABLE ROW LEVEL SECURITY|DROP POLICY/i)
  })
})
