// Renderiza a definição de abas de export-build.ts em um arquivo .xlsx (exceljs), em memória.
//
// Segurança contra injeção de fórmulas: toda string é gravada como célula de TEXTO. O exceljs
// só cria fórmula a partir de objetos `{ formula }`, que nunca são produzidos aqui — então
// "=SOMA(...)", "+55...", "@cmd" etc. ficam visíveis exatamente como cadastrados e o Excel não
// os executa.

import ExcelJS from 'exceljs'
import type { CalendarColor } from './calendar-status'
import type { AgendaExport, ColumnKind } from './export-build'

const NUM_FMT: Partial<Record<ColumnKind, string>> = {
  date: 'dd/mm/yyyy',
  datetime: 'dd/mm/yyyy hh:mm',
}

// Tons claros das cores da Agenda (azul, laranja, cinza, vermelho), para o texto seguir legível.
const TONE_FILL: Record<CalendarColor, string> = {
  blue:   'FFDBEAFE',
  orange: 'FFFEF3C7',
  gray:   'FFE5E7EB',
  red:    'FFFEE2E2',
}

const HEADER_FILL = 'FF1F2937'
const HEADER_FONT = 'FFFFFFFF'

export async function renderAgendaWorkbook(exp: AgendaExport): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'PanelAp'
  wb.created = exp.exportedAt

  for (const sheet of exp.sheets) {
    const ws = wb.addWorksheet(sheet.name, { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.columns = sheet.columns.map(c => ({ header: c.header, key: c.key, width: c.width }))

    const header = ws.getRow(1)
    header.font = { bold: true, color: { argb: HEADER_FONT } }
    header.alignment = { vertical: 'middle', wrapText: true }
    header.height = 30
    header.eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
    })

    for (const row of sheet.rows) {
      const added = ws.addRow(sheet.columns.map(c => row.cells[c.key] ?? null))
      sheet.columns.forEach((c, i) => {
        const cell = added.getCell(i + 1)
        const fmt = NUM_FMT[c.kind]
        if (fmt) cell.numFmt = fmt
        cell.alignment = { vertical: 'top', wrapText: !!c.wrap }
        if (row.tone && c.key === sheet.toneColumn) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TONE_FILL[row.tone] } }
          cell.font = { bold: true }
        }
      })
    }

    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, ws.rowCount), column: sheet.columns.length },
    }
  }

  const out = await wb.xlsx.writeBuffer()
  return Buffer.from(out as ArrayBuffer)
}
