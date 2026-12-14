import { deflateRawSync, inflateRawSync } from 'node:zlib';

export interface ParsedWorkbookSheets {
  [sheetName: string]: Array<Record<string, string | number>>;
}

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeXmlEntities(str: string): string {
  if (!str.includes('&')) return str;
  return str.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (_, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return ENTITY_MAP[entity] ?? '';
  });
}

function encodeXmlEntities(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

interface ZipRecord {
  name: string;
  method: number;
  flags: number;
  dosTime: number;
  dosDate: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  versionMadeBy: number;
  versionNeeded: number;
  internalAttrs: number;
  externalAttrs: number;
  rawCompressedSlice: Buffer;
}

function parseZipCentralDirectory(buf: Buffer): ZipRecord[] {
  const minOffset = Math.max(0, buf.length - 65558);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (
      buf[i] === 0x50 &&
      buf[i + 1] === 0x4b &&
      buf[i + 2] === 0x05 &&
      buf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('ZIP EOCD not found');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const records: ZipRecord[] = [];

  let ptr = cdOffset;
  for (let e = 0; e < totalEntries; e++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const versionMadeBy = buf.readUInt16LE(ptr + 4);
    const versionNeeded = buf.readUInt16LE(ptr + 6);
    const flags = buf.readUInt16LE(ptr + 8);
    const method = buf.readUInt16LE(ptr + 10);
    const dosTime = buf.readUInt16LE(ptr + 12);
    const dosDate = buf.readUInt16LE(ptr + 14);
    const crc32 = buf.readUInt32LE(ptr + 16);
    const compressedSize = buf.readUInt32LE(ptr + 20);
    const uncompressedSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const internalAttrs = buf.readUInt16LE(ptr + 36);
    const externalAttrs = buf.readUInt32LE(ptr + 38);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);
    const name = buf.toString('utf8', ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;

    const lh = localHeaderOffset;
    if (buf.readUInt32LE(lh) !== 0x04034b50) {
      throw new Error(`Invalid local header for ${name}`);
    }
    const lhNameLen = buf.readUInt16LE(lh + 26);
    const lhExtraLen = buf.readUInt16LE(lh + 28);
    const dataStart = lh + 30 + lhNameLen + lhExtraLen;
    const rawCompressedSlice = buf.subarray(dataStart, dataStart + compressedSize);

    records.push({
      name,
      method,
      flags,
      dosTime,
      dosDate,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      versionMadeBy,
      versionNeeded,
      internalAttrs,
      externalAttrs,
      rawCompressedSlice,
    });
  }

  return records;
}

function decompressRecord(rec: ZipRecord): Buffer {
  if (rec.method === 0) return rec.rawCompressedSlice;
  if (rec.method === 8) return inflateRawSync(rec.rawCompressedSlice);
  throw new Error(`Unsupported ZIP compression method ${rec.method}`);
}

// Standard CRC-32 for surgical ZIP rebuilding
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function rebuildZipWithReplacedEntry(
  originalBuf: Buffer,
  targetEntryName: string,
  newUncompressedData: Buffer
): Buffer {
  const records = parseZipCentralDirectory(originalBuf);
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const rec of records) {
    const nameBuf = Buffer.from(rec.name, 'utf8');
    const isTarget = rec.name === targetEntryName;

    const method = isTarget ? 8 : rec.method;
    const flags = isTarget ? 0 : rec.flags & ~0x0008; // clear data descriptor bit if replaced
    const compressedData = isTarget
      ? deflateRawSync(newUncompressedData)
      : rec.rawCompressedSlice;
    const entryCrc = isTarget ? crc32(newUncompressedData) : rec.crc32;
    const compSize = isTarget ? compressedData.length : rec.compressedSize;
    const uncompSize = isTarget ? newUncompressedData.length : rec.uncompressedSize;

    const lh = Buffer.alloc(30 + nameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(rec.versionNeeded || 20, 4);
    lh.writeUInt16LE(flags, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(rec.dosTime, 10);
    lh.writeUInt16LE(rec.dosDate, 12);
    lh.writeUInt32LE(entryCrc, 14);
    lh.writeUInt32LE(compSize, 18);
    lh.writeUInt32LE(uncompSize, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    nameBuf.copy(lh, 30);

    localParts.push(lh, compressedData);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(rec.versionMadeBy || 20, 4);
    cd.writeUInt16LE(rec.versionNeeded || 20, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(rec.dosTime, 12);
    cd.writeUInt16LE(rec.dosDate, 14);
    cd.writeUInt32LE(entryCrc, 16);
    cd.writeUInt32LE(compSize, 20);
    cd.writeUInt32LE(uncompSize, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(rec.internalAttrs, 36);
    cd.writeUInt32LE(rec.externalAttrs, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);

    cdParts.push(cd);
    offset += lh.length + compressedData.length;
  }

  const cdBuffer = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(records.length, 8);
  eocd.writeUInt16LE(records.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuffer, eocd]);
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    if (!inner.includes('<r>') && !inner.includes('<r ')) {
      const tSingle = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/.exec(inner);
      strings.push(tSingle ? decodeXmlEntities(tSingle[1]) : '');
    } else {
      let acc = '';
      tRegex.lastIndex = 0;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = tRegex.exec(inner)) !== null) {
        acc += decodeXmlEntities(tMatch[1]);
      }
      strings.push(acc);
    }
  }
  return strings;
}

function extractWorkbookSheetPaths(
  wbXml: string,
  relsXml: string
): Map<string, string> {
  const rIdToTarget = new Map<string, string>();
  const relRegex = /<Relationship\b([^>]+)\/?>/g;
  let rm: RegExpExecArray | null;
  while ((rm = relRegex.exec(relsXml)) !== null) {
    const attrs = rm[1];
    const idM = /\bId="([^"]+)"/.exec(attrs);
    const tgtM = /\bTarget="([^"]+)"/.exec(attrs);
    if (idM && tgtM) {
      const target = tgtM[1].startsWith('/')
        ? tgtM[1].slice(1)
        : tgtM[1].startsWith('xl/')
        ? tgtM[1]
        : `xl/${tgtM[1]}`;
      rIdToTarget.set(idM[1], target);
    }
  }

  const sheetPaths = new Map<string, string>();
  const sheetRegex = /<sheet\b([^>]+)\/?>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sheetRegex.exec(wbXml)) !== null) {
    const attrs = sm[1];
    const nameM = /\bname="([^"]+)"/.exec(attrs);
    const rIdM = /\br:id="([^"]+)"/.exec(attrs);
    if (nameM && rIdM) {
      const decodedName = decodeXmlEntities(nameM[1]);
      const path = rIdToTarget.get(rIdM[1]);
      if (path) sheetPaths.set(decodedName, path);
    }
  }
  return sheetPaths;
}

function parseWorksheetXml(
  xml: string,
  sharedStrings: string[],
  maxHeaderColIndex = 25,
  headerHints?: string[]
): Array<Record<string, string | number>> {
  const rows: Array<Record<string, string | number>> = [];
  const headerByCol = new Map<number, string>();
  const seenHeaderNames = new Set<string>();

  const rowRegex = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const refAttrRegex = /\br="([A-Z]+)\d+"/;
  const typeAttrRegex = /\bt="([^"]+)"/;
  const vRegex = /<v>([\s\S]*?)<\/v>/;
  const isTextRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;

  let headerFound = false;
  let scannedRows = 0;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowBody = rowMatch[1];
    scannedRows++;
    if (!rowBody) {
      if (!headerFound && !headerHints) headerFound = true;
      continue;
    }

    const rawCells: Array<{ colIdx: number; value: string | number }> = [];
    cellRegex.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1];
      const cellBody = cellMatch[2];
      if (!cellBody) continue;
      const refM = refAttrRegex.exec(attrs);
      if (!refM) continue;

      const colIdx = colLettersToIndex(refM[1]);
      if (colIdx > maxHeaderColIndex) continue;

      const typeM = typeAttrRegex.exec(attrs);
      const cellType = typeM ? typeM[1] : '';

      let value: string | number = '';
      if (cellType === 'inlineStr') {
        let acc = '';
        isTextRegex.lastIndex = 0;
        let tm: RegExpExecArray | null;
        while ((tm = isTextRegex.exec(cellBody)) !== null) {
          acc += decodeXmlEntities(tm[1]);
        }
        value = acc;
      } else {
        const vM = vRegex.exec(cellBody);
        if (!vM) continue;
        const raw = vM[1];
        if (cellType === 's') {
          const sIdx = Number.parseInt(raw, 10);
          value = sharedStrings[sIdx] ?? '';
        } else if (cellType === 'str' || cellType === 'e') {
          value = decodeXmlEntities(raw);
        } else if (cellType === 'b') {
          value = raw === '1' ? 'verdadero' : 'falso';
        } else {
          const num = Number(raw);
          value = Number.isFinite(num) && raw !== '' ? num : raw;
        }
      }
      rawCells.push({ colIdx, value });
    }

    if (!headerFound) {
      if (headerHints && scannedRows <= 6) {
        const rowStrings = new Set(rawCells.map((c) => String(c.value).trim().toLowerCase()));
        const matchesHint = headerHints.some((h) => rowStrings.has(h.toLowerCase()));
        if (!matchesHint) {
          continue;
        }
      }
      for (const c of rawCells) {
        const headerName = String(c.value).trim();
        if (headerName && !seenHeaderNames.has(headerName)) {
          headerByCol.set(c.colIdx, headerName);
          seenHeaderNames.add(headerName);
        }
      }
      headerFound = true;
      continue;
    }

    const rowObj: Record<string, string | number> = {};
    let hasValue = false;
    for (const c of rawCells) {
      const headerName = headerByCol.get(c.colIdx);
      if (headerName) {
        rowObj[headerName] = c.value;
        if (c.value !== '') hasValue = true;
      }
    }
    if (hasValue) rows.push(rowObj);
  }

  return rows;
}

export function readSelectedSheetsFast(
  buffer: Buffer,
  targetSheets: string[],
  options?: { invSheetPrefix?: string }
): ParsedWorkbookSheets & { detectedInvSheetName?: string } {
  try {
    const records = parseZipCentralDirectory(buffer);
    const recMap = new Map(records.map((r) => [r.name, r]));

    const wbRec = recMap.get('xl/workbook.xml');
    const relsRec = recMap.get('xl/_rels/workbook.xml.rels');
    if (!wbRec || !relsRec) {
      throw new Error('Missing workbook metadata');
    }

    const wbXml = decompressRecord(wbRec).toString('utf8');
    const relsXml = decompressRecord(relsRec).toString('utf8');
    const sheetPaths = extractWorkbookSheetPaths(wbXml, relsXml);

    const ssRec = recMap.get('xl/sharedStrings.xml');
    const sharedStrings = ssRec ? parseSharedStrings(decompressRecord(ssRec).toString('utf8')) : [];

    const result: ParsedWorkbookSheets & { detectedInvSheetName?: string } = {};

    const requested = [...targetSheets];
    if (options?.invSheetPrefix) {
      const invMatch = [...sheetPaths.keys()].find(
        (name) => name.toLowerCase() === options.invSheetPrefix!.toLowerCase()
      ) || [...sheetPaths.keys()].find((name) => /^inv[a-z]{2}$/i.test(name.trim()));
      if (invMatch) {
        result.detectedInvSheetName = invMatch;
        if (!requested.includes(invMatch)) requested.push(invMatch);
      }
    }

    for (const sheetName of requested) {
      const path = sheetPaths.get(sheetName);
      if (!path) {
        result[sheetName] = [];
        continue;
      }
      const wsRec = recMap.get(path);
      if (!wsRec) {
        result[sheetName] = [];
        continue;
      }
      const isInvSheet = /^inv/i.test(sheetName);
      result[sheetName] = parseWorksheetXml(
        decompressRecord(wsRec).toString('utf8'),
        sharedStrings,
        25,
        isInvSheet ? ['Ubicación', 'Ubicacion', 'Producto #'] : undefined
      );
    }

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Formato Excel inválido';
    throw new Error(`No se pudo leer el libro Excel: ${message}`);
  }
}

export function readSheetRawGridFast(
  buffer: Buffer,
  targetSheetName: string,
  maxRows = 50,
  maxColIdx = 15
): Array<{ rowNum: number; cells: Record<string, string | number> }> {
  const records = parseZipCentralDirectory(buffer);
  const recMap = new Map(records.map((r) => [r.name, r]));
  const wbRec = recMap.get('xl/workbook.xml');
  const relsRec = recMap.get('xl/_rels/workbook.xml.rels');
  if (!wbRec || !relsRec) return [];

  const sheetPaths = extractWorkbookSheetPaths(
    decompressRecord(wbRec).toString('utf8'),
    decompressRecord(relsRec).toString('utf8')
  );
  const matchName = [...sheetPaths.keys()].find(
    (n) => n.trim().toLowerCase() === targetSheetName.trim().toLowerCase()
  );
  if (!matchName) return [];
  const wsPath = sheetPaths.get(matchName);
  if (!wsPath) return [];
  const wsRec = recMap.get(wsPath);
  if (!wsRec) return [];

  const ssRec = recMap.get('xl/sharedStrings.xml');
  const sharedStrings = ssRec ? parseSharedStrings(decompressRecord(ssRec).toString('utf8')) : [];
  const xml = decompressRecord(wsRec).toString('utf8');

  const out: Array<{ rowNum: number; cells: Record<string, string | number> }> = [];
  const rowRegex = /<row\b[^>]*?r="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const refAttrRegex = /\br="([A-Z]+)\d+"/;
  const typeAttrRegex = /\bt="([^"]+)"/;
  const vRegex = /<v>([\s\S]*?)<\/v>/;
  const isTextRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;

  let rm: RegExpExecArray | null;
  while ((rm = rowRegex.exec(xml)) !== null) {
    const rowNum = Number.parseInt(rm[1], 10);
    if (rowNum > maxRows) break;
    const rowBody = rm[2];
    if (!rowBody) continue;

    const cells: Record<string, string | number> = {};
    let hasValue = false;
    cellRegex.lastIndex = 0;
    let cm: RegExpExecArray | null;
    while ((cm = cellRegex.exec(rowBody)) !== null) {
      const refM = refAttrRegex.exec(cm[1]);
      if (!refM) continue;
      const colLetters = refM[1];
      if (colLettersToIndex(colLetters) > maxColIdx) continue;
      const cellBody = cm[2];
      if (!cellBody) continue;

      const typeM = typeAttrRegex.exec(cm[1]);
      const cellType = typeM ? typeM[1] : '';
      let value: string | number = '';
      if (cellType === 'inlineStr') {
        let acc = '';
        isTextRegex.lastIndex = 0;
        let tm: RegExpExecArray | null;
        while ((tm = isTextRegex.exec(cellBody)) !== null) acc += decodeXmlEntities(tm[1]);
        value = acc;
      } else {
        const vM = vRegex.exec(cellBody);
        if (!vM) continue;
        const raw = vM[1];
        if (cellType === 's') {
          value = sharedStrings[Number.parseInt(raw, 10)] ?? '';
        } else if (cellType === 'str' || cellType === 'e') {
          value = decodeXmlEntities(raw);
        } else if (cellType === 'b') {
          value = raw === '1' ? 'verdadero' : 'falso';
        } else {
          const num = Number(raw);
          value = Number.isFinite(num) && raw !== '' ? num : raw;
        }
      }
      if (value !== '') {
        cells[colLetters] = value;
        hasValue = true;
      }
    }
    if (hasValue) out.push({ rowNum, cells });
  }
  return out;
}

export function patchBaseUnidadMedidaBatchInXlsx(
  buffer: Buffer,
  updates: Array<{ codigo: string; unidadMedida: string }>
): Buffer {
  const updateMap = new Map<string, string>();
  for (const u of updates) {
    const code = u.codigo.trim();
    if (!code) continue;
    updateMap.set(code, u.unidadMedida);
  }
  if (updateMap.size === 0) {
    throw new Error('No hay códigos válidos para actualizar U/M');
  }

  const records = parseZipCentralDirectory(buffer);
  const recMap = new Map(records.map((r) => [r.name, r]));

  const wbRec = recMap.get('xl/workbook.xml');
  const relsRec = recMap.get('xl/_rels/workbook.xml.rels');
  if (!wbRec || !relsRec) throw new Error('Estructura Excel inválida');

  const sheetPaths = extractWorkbookSheetPaths(
    decompressRecord(wbRec).toString('utf8'),
    decompressRecord(relsRec).toString('utf8')
  );
  const basePath = sheetPaths.get('Base');
  if (!basePath) throw new Error('No se encontró la hoja Base en el Excel');

  const baseRec = recMap.get(basePath);
  if (!baseRec) throw new Error('Archivo XML de hoja Base no encontrado');

  const ssRec = recMap.get('xl/sharedStrings.xml');
  const sharedStrings = ssRec ? parseSharedStrings(decompressRecord(ssRec).toString('utf8')) : [];

  const xml = decompressRecord(baseRec).toString('utf8');

  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const refAttrRegex = /\br="([A-Z]+)(\d+)"/;
  const typeAttrRegex = /\bt="([^"]+)"/;
  const styleAttrRegex = /\bs="([^"]+)"/;
  const vRegex = /<v>([\s\S]*?)<\/v>/;
  const isTextRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;

  const readCellText = (attrs: string, body: string | undefined): string => {
    if (!body) return '';
    const tM = typeAttrRegex.exec(attrs);
    const t = tM ? tM[1] : '';
    if (t === 'inlineStr') {
      let acc = '';
      isTextRegex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = isTextRegex.exec(body)) !== null) acc += decodeXmlEntities(m[1]);
      return acc;
    }
    const vM = vRegex.exec(body);
    if (!vM) return '';
    if (t === 's') return sharedStrings[Number.parseInt(vM[1], 10)] ?? '';
    if (t === 'str' || t === 'e') return decodeXmlEntities(vM[1]);
    return vM[1];
  };

  let codeCol = '';
  let umCol = '';
  let patchedXml = '';
  let lastIndex = 0;
  let updatedCount = 0;

  let rowM: RegExpExecArray | null;
  while ((rowM = rowRegex.exec(xml)) !== null) {
    const rowStart = rowM.index;
    const rowEnd = rowStart + rowM[0].length;
    const rowAttrs = rowM[1];
    const rowBody = rowM[2];
    const rowNumM = /\br="(\d+)"/.exec(rowAttrs);
    const rowNum = rowNumM ? rowNumM[1] : '';

    if (!codeCol || !umCol) {
      cellRegex.lastIndex = 0;
      let cm: RegExpExecArray | null;
      while ((cm = cellRegex.exec(rowBody)) !== null) {
        const refM = refAttrRegex.exec(cm[1]);
        if (!refM) continue;
        const val = readCellText(cm[1], cm[2]).trim().toLowerCase();
        if (val === 'número de artículo' || val === 'numero de articulo') codeCol = refM[1];
        if (val === 'unidad de medida') umCol = refM[1];
      }
      continue;
    }

    // Check if this row matches any target code
    let rowCode = '';
    let existingUmMatch: { start: number; end: number; styleAttr: string } | null = null;
    let insertBeforeOffset = rowBody.length;
    const umColIdx = colLettersToIndex(umCol);

    cellRegex.lastIndex = 0;
    let cm: RegExpExecArray | null;
    while ((cm = cellRegex.exec(rowBody)) !== null) {
      const refM = refAttrRegex.exec(cm[1]);
      if (!refM) continue;
      const col = refM[1];
      if (col === codeCol) {
        const raw = readCellText(cm[1], cm[2]).trim();
        rowCode = raw.length > 0 && raw.length < 10 ? raw.padStart(10, '0') : raw;
      } else if (col === umCol) {
        const sM = styleAttrRegex.exec(cm[1]);
        existingUmMatch = {
          start: cm.index,
          end: cm.index + cm[0].length,
          styleAttr: sM ? ` s="${sM[1]}"` : '',
        };
      } else if (!existingUmMatch && insertBeforeOffset === rowBody.length && colLettersToIndex(col) > umColIdx) {
        insertBeforeOffset = cm.index;
      }
    }

    const nextUm = rowCode ? updateMap.get(rowCode) : undefined;
    if (nextUm !== undefined && rowNum) {
      const escaped = encodeXmlEntities(nextUm);
      const newCellXml =
        nextUm === ''
          ? `<c r="${umCol}${rowNum}"${existingUmMatch?.styleAttr ?? ''}/>`
          : `<c r="${umCol}${rowNum}"${existingUmMatch?.styleAttr ?? ''} t="inlineStr"><is><t>${escaped}</t></is></c>`;

      const newRowBody = existingUmMatch
        ? rowBody.slice(0, existingUmMatch.start) + newCellXml + rowBody.slice(existingUmMatch.end)
        : rowBody.slice(0, insertBeforeOffset) + newCellXml + rowBody.slice(insertBeforeOffset);

      patchedXml += xml.slice(lastIndex, rowStart) + `<row${rowAttrs}>${newRowBody}</row>`;
      lastIndex = rowEnd;
      updatedCount++;
    }
  }

  if (updatedCount === 0) {
    throw new Error('No se encontraron los códigos indicados en la hoja Base');
  }

  patchedXml += xml.slice(lastIndex);
  return rebuildZipWithReplacedEntry(buffer, basePath, Buffer.from(patchedXml, 'utf8'));
}

export function patchBaseUnidadMedidaInXlsx(
  buffer: Buffer,
  targetCodigo: string,
  newUnidadMedida: string
): Buffer {
  return patchBaseUnidadMedidaBatchInXlsx(buffer, [
    { codigo: targetCodigo, unidadMedida: newUnidadMedida },
  ]);
}
