export type ExcelColumnKind = 'code10' | 'text' | 'int' | 'decimal' | 'money';

export interface ExcelColumnDef {
  header: string;
  width?: number;
  kind?: ExcelColumnKind;
}

export interface ExcelExportOptions {
  fileName: string;
  sheetName: string;
  columns: ExcelColumnDef[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// Strip XML 1.0 illegal control characters and noncharacters.
const INVALID_XML_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

export function formatCode10(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s) && s.length < 10) {
    return s.padStart(10, '0');
  }
  return s;
}

function sanitizeXmlString(value: string): string {
  return value.replace(INVALID_XML_RE, '');
}

function escapeXmlText(value: string): string {
  return sanitizeXmlString(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlAttr(value: string): string {
  return escapeXmlText(value)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(raw: string): string {
  const cleaned = sanitizeXmlString(raw)
    .replace(/[\\/*?:[\]]/g, '')
    .trim()
    .replace(/^'+|'+$/g, '')
    .slice(0, 31)
    .trim();
  return cleaned || 'Datos';
}

function columnIndexToLetter(index: number): string {
  let n = index;
  let letters = '';
  while (n >= 0) {
    letters = String.fromCharCode((n % 26) + 65) + letters;
    n = Math.floor(n / 26) - 1;
  }
  return letters;
}

class SharedStringsTable {
  private readonly indexByValue = new Map<string, number>();
  private readonly values: string[] = [];
  public totalCount = 0;

  add(raw: string): number {
    const clean = sanitizeXmlString(raw);
    this.totalCount += 1;
    const existing = this.indexByValue.get(clean);
    if (existing !== undefined) return existing;
    const idx = this.values.length;
    this.indexByValue.set(clean, idx);
    this.values.push(clean);
    return idx;
  }

  toXml(): string {
    const items = this.values.map((v) => {
      const needsPreserve = /^\s|\s$|[\r\n\t]/.test(v);
      const tTag = needsPreserve ? '<t xml:space="preserve">' : '<t>';
      return `<si>${tTag}${escapeXmlText(v)}</t></si>`;
    });
    return (
      `${XML_DECL}` +
      `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${this.totalCount}" uniqueCount="${this.values.length}">` +
      items.join('') +
      `</sst>`
    );
  }
}

function buildContentTypesXml(): string {
  return (
    `${XML_DECL}` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>` +
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
    `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
    `</Types>`
  );
}

function buildRootRelsXml(): string {
  return (
    `${XML_DECL}` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
    `</Relationships>`
  );
}

function buildCorePropsXml(isoDate: string): string {
  return (
    `${XML_DECL}` +
    `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ` +
    `xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:dcterms="http://purl.org/dc/terms/" ` +
    `xmlns:dcmitype="http://purl.org/dc/dcmitype/" ` +
    `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:creator>Control Inventario 2026</dc:creator>` +
    `<cp:lastModifiedBy>Control Inventario 2026</cp:lastModifiedBy>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${isoDate}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${isoDate}</dcterms:modified>` +
    `</cp:coreProperties>`
  );
}

function buildAppPropsXml(sheetName: string): string {
  return (
    `${XML_DECL}` +
    `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ` +
    `xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
    `<Application>Control Inventario 2026</Application>` +
    `<HeadingPairs><vt:vector size="2" baseType="variant">` +
    `<vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant>` +
    `<vt:variant><vt:i4>1</vt:i4></vt:variant>` +
    `</vt:vector></HeadingPairs>` +
    `<TitlesOfParts><vt:vector size="1" baseType="lpstr">` +
    `<vt:lpstr>${escapeXmlText(sheetName)}</vt:lpstr>` +
    `</vt:vector></TitlesOfParts>` +
    `</Properties>`
  );
}

function buildWorkbookRelsXml(): string {
  return (
    `${XML_DECL}` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
    `</Relationships>`
  );
}

function buildWorkbookXml(sheetName: string): string {
  return (
    `${XML_DECL}` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<workbookPr/>` +
    `<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews>` +
    `<sheets><sheet name="${escapeXmlAttr(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
    `<calcPr calcId="191029"/>` +
    `</workbook>`
  );
}

// Style indices:
// 0 = General text
// 1 = Header (bold, #F1F5F9 fill, thin bottom border #CBD5E1, vertical center)
// 2 = code10 (built-in numFmtId 49 '@', preserves leading zeros)
// 3 = int    (built-in numFmtId 3 '#,##0')
// 4 = decimal(built-in numFmtId 4 '#,##0.00')
// 5 = money  (custom numFmtId 164 '$#,##0.00')
function buildStylesXml(): string {
  return (
    `${XML_DECL}` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="1">` +
    `<numFmt numFmtId="164" formatCode="$#,##0.00"/>` +
    `</numFmts>` +
    `<fonts count="2">` +
    `<font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="2">` +
    `<border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left/><right/><top/><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>` +
    `</borders>` +
    `<cellStyleXfs count="1">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>` +
    `</cellStyleXfs>` +
    `<cellXfs count="6">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
    `<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
    `</cellXfs>` +
    `<cellStyles count="1">` +
    `<cellStyle name="Normal" xfId="0" builtinId="0"/>` +
    `</cellStyles>` +
    `<dxfs count="0"/>` +
    `</styleSheet>`
  );
}

function buildWorksheetXml(
  columns: ExcelColumnDef[],
  rows: ExcelExportOptions['rows'],
  sharedStrings: SharedStringsTable
): string {
  const colCount = Math.max(1, columns.length);
  const lastColLetter = columnIndexToLetter(colCount - 1);
  const lastRowNumber = 1 + rows.length;
  const dimensionRef = `A1:${lastColLetter}${lastRowNumber}`;

  const colLetters = columns.map((_, idx) => columnIndexToLetter(idx));

  const colsXml =
    columns.length > 0
      ? `<cols>` +
        columns
          .map((col, idx) => {
            const width = col.width ?? Math.max(12, col.header.length + 4);
            const colNum = idx + 1;
            return `<col min="${colNum}" max="${colNum}" width="${width}" customWidth="1"/>`;
          })
          .join('') +
        `</cols>`
      : '';

  const rowXmlParts: string[] = [];

  // Header row (row 1)
  const headerCells = columns.map((col, colIdx) => {
    const ref = `${colLetters[colIdx]}1`;
    const sIdx = sharedStrings.add(col.header);
    return `<c r="${ref}" s="1" t="s"><v>${sIdx}</v></c>`;
  });
  rowXmlParts.push(`<row r="1" ht="20" customHeight="1">${headerCells.join('')}</row>`);

  // Data rows (row 2+)
  for (let r = 0; r < rows.length; r++) {
    const excelRow = r + 2;
    const rowValues = rows[r];
    const cellParts: string[] = [];

    for (let c = 0; c < columns.length; c++) {
      const ref = `${colLetters[c]}${excelRow}`;
      const kind = columns[c].kind ?? 'text';
      const raw = rowValues[c];

      if (kind === 'code10') {
        const sIdx = sharedStrings.add(formatCode10(raw));
        cellParts.push(`<c r="${ref}" s="2" t="s"><v>${sIdx}</v></c>`);
        continue;
      }

      if (kind === 'int' || kind === 'decimal' || kind === 'money') {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          const safeNum = Object.is(raw, -0) ? 0 : raw;
          const styleId = kind === 'money' ? 5 : kind === 'decimal' ? 4 : 3;
          cellParts.push(`<c r="${ref}" s="${styleId}"><v>${safeNum}</v></c>`);
          continue;
        }
        const textVal = raw === null || raw === undefined ? '' : String(raw);
        if (!textVal) {
          cellParts.push(`<c r="${ref}"/>`);
        } else {
          const sIdx = sharedStrings.add(textVal);
          cellParts.push(`<c r="${ref}" t="s"><v>${sIdx}</v></c>`);
        }
        continue;
      }

      const textVal = raw === null || raw === undefined ? '' : String(raw);
      if (!textVal) {
        cellParts.push(`<c r="${ref}"/>`);
      } else {
        const sIdx = sharedStrings.add(textVal);
        cellParts.push(`<c r="${ref}" t="s"><v>${sIdx}</v></c>`);
      }
    }

    rowXmlParts.push(`<row r="${excelRow}">${cellParts.join('')}</row>`);
  }

  const autoFilterXml =
    columns.length > 0 && rows.length > 0 ? `<autoFilter ref="${dimensionRef}"/>` : '';

  // Strict ECMA-376 CT_Worksheet sequence:
  // dimension -> sheetViews -> sheetFormatPr -> cols -> sheetData -> autoFilter -> pageMargins
  return (
    `${XML_DECL}` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="${dimensionRef}"/>` +
    `<sheetViews>` +
    `<sheetView tabSelected="1" workbookViewId="0">` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>` +
    `<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>` +
    `</sheetView>` +
    `</sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `${colsXml}` +
    `<sheetData>${rowXmlParts.join('')}</sheetData>` +
    `${autoFilterXml}` +
    `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>` +
    `</worksheet>`
  );
}

// --- Minimal ZIP writer (DEFLATE via CompressionStream with STORE fallback) ---

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    // Use pipeThrough + Response.arrayBuffer() so writable and readable drain concurrently
    // (sequential writer.write()/close() before reading deadlocks once backpressure fills).
    const compressedStream = new Blob([copy]).stream().pipeThrough(cs);
    const buffer = await new Response(compressedStream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

async function createZipBytes(files: Array<{ name: string; content: string }>): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = getDosDateTime(new Date());

  const prepared = await Promise.all(
    files.map(async (file) => {
      const nameBytes = encoder.encode(file.name);
      const rawBytes = encoder.encode(file.content);
      const checksum = crc32(rawBytes);
      const compressed = rawBytes.byteLength > 64 ? await deflateRaw(rawBytes) : null;
      const useDeflate = compressed !== null && compressed.byteLength < rawBytes.byteLength;
      return {
        nameBytes,
        rawBytes,
        checksum,
        method: useDeflate ? 8 : 0,
        payload: useDeflate ? compressed : rawBytes,
      };
    })
  );

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const { nameBytes, rawBytes, checksum, method, payload } of prepared) {
    // Local file header (30 bytes + name)
    const lfh = new Uint8Array(30 + nameBytes.byteLength);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034b50, true); // signature
    lfhView.setUint16(4, 20, true); // version needed
    lfhView.setUint16(6, 0x0800, true); // UTF-8 flag
    lfhView.setUint16(8, method, true); // compression method
    lfhView.setUint16(10, dosTime, true);
    lfhView.setUint16(12, dosDate, true);
    lfhView.setUint32(14, checksum, true);
    lfhView.setUint32(18, payload.byteLength, true);
    lfhView.setUint32(22, rawBytes.byteLength, true);
    lfhView.setUint16(26, nameBytes.byteLength, true);
    lfhView.setUint16(28, 0, true); // extra length
    lfh.set(nameBytes, 30);

    localParts.push(lfh, payload);

    // Central directory header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.byteLength);
    const cdhView = new DataView(cdh.buffer);
    cdhView.setUint32(0, 0x02014b50, true); // signature
    cdhView.setUint16(4, 20, true); // version made by
    cdhView.setUint16(6, 20, true); // version needed
    cdhView.setUint16(8, 0x0800, true); // UTF-8 flag
    cdhView.setUint16(10, method, true);
    cdhView.setUint16(12, dosTime, true);
    cdhView.setUint16(14, dosDate, true);
    cdhView.setUint32(16, checksum, true);
    cdhView.setUint32(20, payload.byteLength, true);
    cdhView.setUint32(24, rawBytes.byteLength, true);
    cdhView.setUint16(28, nameBytes.byteLength, true);
    cdhView.setUint16(30, 0, true); // extra length
    cdhView.setUint16(32, 0, true); // comment length
    cdhView.setUint16(34, 0, true); // disk start
    cdhView.setUint16(36, 0, true); // internal attrs
    cdhView.setUint32(38, 0, true); // external attrs
    cdhView.setUint32(42, localOffset, true);
    cdh.set(nameBytes, 46);

    centralParts.push(cdh);
    localOffset += lfh.byteLength + payload.byteLength;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.byteLength;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, files.length, true);
  eocdView.setUint16(10, files.length, true);
  eocdView.setUint32(12, centralSize, true);
  eocdView.setUint32(16, localOffset, true);
  eocdView.setUint16(20, 0, true);

  const totalSize = localOffset + centralSize + eocd.byteLength;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    result.set(part, pos);
    pos += part.byteLength;
  }
  for (const part of centralParts) {
    result.set(part, pos);
    pos += part.byteLength;
  }
  result.set(eocd, pos);
  return result;
}

export async function buildExcelBytes(opts: ExcelExportOptions): Promise<Uint8Array> {
  const safeSheetName = sanitizeSheetName(opts.sheetName);
  const sharedStrings = new SharedStringsTable();
  const sheetXml = buildWorksheetXml(opts.columns, opts.rows, sharedStrings);
  const isoNow = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  return createZipBytes([
    { name: '[Content_Types].xml', content: buildContentTypesXml() },
    { name: '_rels/.rels', content: buildRootRelsXml() },
    { name: 'docProps/core.xml', content: buildCorePropsXml(isoNow) },
    { name: 'docProps/app.xml', content: buildAppPropsXml(safeSheetName) },
    { name: 'xl/workbook.xml', content: buildWorkbookXml(safeSheetName) },
    { name: 'xl/_rels/workbook.xml.rels', content: buildWorkbookRelsXml() },
    { name: 'xl/styles.xml', content: buildStylesXml() },
    { name: 'xl/sharedStrings.xml', content: sharedStrings.toXml() },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ]);
}

export async function downloadExcelFile(opts: ExcelExportOptions): Promise<void> {
  const bytes = await buildExcelBytes(opts);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = opts.fileName.endsWith('.xlsx') ? opts.fileName : `${opts.fileName}.xlsx`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
