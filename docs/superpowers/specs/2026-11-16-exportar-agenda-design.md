# Exportar Agenda (.xlsx) — design

## Fontes de dados (somente leitura)

- `Event` (contratados; inclui concluídos e cancelados — `cancelled_at`/`cancellation_reason`).
- `Lead` com `event_date` e **sem** `Event` vinculado (`Event.lead_id` é único → sem duplicidade).
  Inclui leads em qualquer etapa (inclusive "Perdido"), com a etapa escrita na planilha.
- `EventMusician` + `User.name` (equipe; **sem** `cache_value`). Não há cadastro de fornecedores.
- `LeadAttraction.name` (atrações, **sem** valores). `Band.pipeline_stages`/`lead_sources` para rótulos.
- Excluídos: valores financeiros (budget, value, cachês), `schedule_token`, URLs de documentos/contratos.

## Situação na agenda

Mesma regra de `getCalendarEventColor`, com "hoje" no fuso America/Sao_Paulo:
Cancelado (vermelho) > Realizado (cinza, data passada) > Contratado (azul, lead Fechado) > Lead agendado
(laranja). Texto sempre escrito; cor é só apoio.

## Endpoint

`GET /api/agenda/export` — 401 sem sessão; 403 se `role !== 'admin'` (`AGENDA_EXPORT_ROLES`); tudo
filtrado por `band_id` da sessão. Busca em lotes de 500 (cursor por id) e confere com `count()`; se
divergir, 500 com mensagem genérica (nunca arquivo incompleto). Resposta: xlsx em memória,
`Content-Disposition: attachment; filename="PanelAp_Backup_Agenda_AAAA-MM-DD.xlsx"`,
`Cache-Control: no-store`, `X-Export-Count`. Nenhuma escrita no banco; nada gravado em disco.

## Planilha (exceljs)

Abas: Agenda Completa, Eventos Contratados, Leads Agendados, Eventos Cancelados, Equipe e Fornecedores,
Informações Operacionais, Informações do Backup. Cabeçalho destacado, autofiltro, 1ª linha congelada,
larguras definidas, datas DD/MM/AAAA, horário como texto original, quebra de texto em observações,
ordenação por data. Texto sempre gravado como célula de texto (nunca fórmula). HTML dos Alinhamentos
convertido para texto puro (sem execução).

## Interface

Botão "Exportar Agenda" (ícone download) no topo da Agenda, só para admin; carregando, erro claro,
quantidade exportada ao concluir. Download via Blob, sem sair da página.
