import * as XLSX from 'xlsx';

export interface ReportColumn {
  key: string;
  label: string;
}

export function exportRowsToExcel(params: {
  filename: string;
  sheetName: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  summaryRows?: Array<{ label: string; value: string | number }>;
}) {
  const headerObj: Record<string, string | number> = {};
  const mappedRows = params.rows.map((row) => {
    const out: Record<string, string | number> = {};
    for (const col of params.columns) {
      const val = row[col.key];
      out[col.label] =
        val === undefined || val === null || val === ''
          ? '—'
          : typeof val === 'boolean'
          ? val
            ? 'نعم'
            : 'لا'
          : typeof val === 'number' || typeof val === 'string'
          ? val
          : String(val);
    }
    return out;
  });

  if (mappedRows.length === 0) {
    for (const col of params.columns) {
      headerObj[col.label] = 'لا توجد بيانات';
    }
    mappedRows.push(headerObj);
  }

  const ws = XLSX.utils.json_to_sheet(mappedRows);
  if (params.summaryRows && params.summaryRows.length > 0) {
    XLSX.utils.sheet_add_aoa(
      ws,
      [[], ['ملخص الإحصائيات'], ...params.summaryRows.map((s) => [s.label, s.value])],
      { origin: -1 }
    );
  }

  ws['!views'] = [{ rightToLeft: true }];
  ws['!cols'] = params.columns.map((c) => ({ wch: Math.max(c.label.length + 6, 18) }));

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, params.sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${params.filename}.xlsx`);
}

export function exportMultiSheetWorkbook(
  filename: string,
  sheets: Array<{ name: string; rows: Record<string, unknown>[] }>
) {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length > 0 ? s.rows : [{ ملاحظة: 'فارغ' }]);
    ws['!views'] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, `${filename}.xlsx`);
}
