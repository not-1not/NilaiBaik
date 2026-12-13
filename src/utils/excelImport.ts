import * as XLSX from 'xlsx';
import type { Gender, Student, StudentScoreEntry, Subject } from '../types/nilai';
import { clampScore, DEFAULT_SCORE_ENTRY } from './calculations';

export interface ParsedStudentImportRow {
  rowNumber: number;
  nis: string;
  nisn: string;
  name: string;
  gender: Gender;
  matchedStudentId?: string;
  action: 'create' | 'update';
}

export interface StudentImportPreview {
  sheetName: string;
  headerRowIndex: number;
  detectedHeaders: string[];
  rows: ParsedStudentImportRow[];
  skippedRows: number;
  warnings: string[];
}

export interface ParsedScoreImportRow {
  rowNumber: number;
  rawName: string;
  rawNis: string;
  rawNisn: string;
  matchedStudentId: string | null;
  matchedStudentName: string | null;
  matchBy: 'nisn' | 'nis' | 'name' | 'unmatched';
  entry: StudentScoreEntry;
  importedFieldsCount: number;
}

export interface ScoreImportPreview {
  sheetName: string;
  headerRowIndex: number;
  detectedColumns: string[];
  rows: ParsedScoreImportRow[];
  matchedCount: number;
  unmatchedCount: number;
  warnings: string[];
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
}

function parseGenderCell(value: unknown): Gender {
  const raw = String(value ?? '').trim().toUpperCase();
  if (raw === 'P' || raw.startsWith('PEREMPUAN') || raw === 'W' || raw === 'F') {
    return 'P';
  }
  return 'L';
}

function parseOptionalScoreCell(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return clampScore(Math.round(value * 100) / 100);
  }
  const str = String(value).trim().replace(',', '.');
  if (!str || str === '-' || str === '–') return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  return clampScore(Math.round(num * 100) / 100);
}

export function parseWorkbookGrid(
  buffer: ArrayBuffer,
  preferredSheetIndex = 0
): { sheetName: string; sheetNames: string[]; rows: unknown[][] } {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetNames = wb.SheetNames;
  if (sheetNames.length === 0) {
    return { sheetName: '', sheetNames: [], rows: [] };
  }
  const targetName =
    sheetNames[Math.min(Math.max(0, preferredSheetIndex), sheetNames.length - 1)];
  const ws = wb.Sheets[targetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  return { sheetName: targetName, sheetNames, rows };
}

export function detectStudentImportPreview(
  grid: unknown[][],
  existingStudents: Student[],
  sheetName = 'Sheet1'
): StudentImportPreview {
  const warnings: string[] = [];
  let headerRowIndex = -1;
  let colMap = { name: -1, nis: -1, nisn: -1, gender: -1 };

  const maxScan = Math.min(grid.length, 15);
  for (let r = 0; r < maxScan; r++) {
    const row = grid[r] || [];
    const normalized = row.map(normalizeHeader);
    let nameIdx = -1;
    let nisIdx = -1;
    let nisnIdx = -1;
    let genderIdx = -1;

    normalized.forEach((cell, idx) => {
      if (!cell) return;
      if (
        nameIdx === -1 &&
        (cell === 'nama' ||
          cell === 'nama siswa' ||
          cell === 'nama murid' ||
          cell === 'nama peserta didik' ||
          cell === 'nama lengkap')
      ) {
        nameIdx = idx;
      } else if (nisnIdx === -1 && cell.includes('nisn')) {
        nisnIdx = idx;
      } else if (
        nisIdx === -1 &&
        (cell === 'nis' || cell === 'nipd' || cell === 'no induk')
      ) {
        nisIdx = idx;
      } else if (
        genderIdx === -1 &&
        (cell === 'jk' ||
          cell === 'l p' ||
          cell === 'gender' ||
          cell.includes('jenis kelamin') ||
          cell.includes('kelamin'))
      ) {
        genderIdx = idx;
      }
    });

    if (nameIdx !== -1) {
      headerRowIndex = r;
      colMap = { name: nameIdx, nis: nisIdx, nisn: nisnIdx, gender: genderIdx };
      break;
    }
  }

  if (headerRowIndex === -1) {
    warnings.push(
      'Kolom "Nama" / "Nama Siswa" tidak ditemukan pada 15 baris pertama.'
    );
    return {
      sheetName,
      headerRowIndex: 0,
      detectedHeaders: [],
      rows: [],
      skippedRows: 0,
      warnings,
    };
  }

  const detectedHeaders = (grid[headerRowIndex] || [])
    .map((c) => String(c ?? '').trim())
    .filter(Boolean);

  const byNisn = new Map<string, Student>();
  const byNis = new Map<string, Student>();
  const byName = new Map<string, Student>();
  for (const s of existingStudents) {
    if (s.nisn.trim()) byNisn.set(s.nisn.trim(), s);
    if (s.nis.trim()) byNis.set(s.nis.trim(), s);
    byName.set(normalizeName(s.name), s);
  }

  const rows: ParsedStudentImportRow[] = [];
  let skippedRows = 0;

  for (let r = headerRowIndex + 1; r < grid.length; r++) {
    const rawRow = grid[r] || [];
    const name = String(rawRow[colMap.name] ?? '').trim();
    if (!name || name.toLowerCase().startsWith('jumlah') || name.toLowerCase().startsWith('total')) {
      skippedRows++;
      continue;
    }
    const nis = colMap.nis >= 0 ? String(rawRow[colMap.nis] ?? '').trim() : '';
    const nisn = colMap.nisn >= 0 ? String(rawRow[colMap.nisn] ?? '').trim() : '';
    const gender =
      colMap.gender >= 0 ? parseGenderCell(rawRow[colMap.gender]) : 'L';

    const existing =
      (nisn && byNisn.get(nisn)) ||
      (nis && byNis.get(nis)) ||
      byName.get(normalizeName(name));

    rows.push({
      rowNumber: r + 1,
      nis,
      nisn,
      name,
      gender,
      matchedStudentId: existing?.id,
      action: existing ? 'update' : 'create',
    });
  }

  return {
    sheetName,
    headerRowIndex,
    detectedHeaders,
    rows,
    skippedRows,
    warnings,
  };
}

export function detectScoreImportPreview(
  grid: unknown[][],
  students: Student[],
  subject: Subject,
  sheetName = 'Sheet1'
): ScoreImportPreview {
  const warnings: string[] = [];
  let headerRowIndex = -1;
  let nameIdx = -1;
  let nisIdx = -1;
  let nisnIdx = -1;
  let astsIdx = -1;
  let asasIdx = -1;
  const nhIdx: number[] = [-1, -1, -1, -1, -1, -1, -1, -1];

  const maxScan = Math.min(grid.length, 15);
  for (let r = 0; r < maxScan; r++) {
    const row = grid[r] || [];
    const normalized = row.map(normalizeHeader);

    let candidateName = -1;
    let candidateNis = -1;
    let candidateNisn = -1;
    let candidateAsts = -1;
    let candidateAsas = -1;
    const candidateNh = [-1, -1, -1, -1, -1, -1, -1, -1];
    let scoreColsFound = 0;

    normalized.forEach((cell, idx) => {
      if (!cell) return;
      if (
        candidateName === -1 &&
        (cell === 'nama' ||
          cell === 'nama siswa' ||
          cell === 'nama murid' ||
          cell === 'nama peserta didik')
      ) {
        candidateName = idx;
      } else if (candidateNisn === -1 && cell.includes('nisn')) {
        candidateNisn = idx;
      } else if (
        candidateNis === -1 &&
        (cell === 'nis' || cell === 'nipd' || cell === 'no induk')
      ) {
        candidateNis = idx;
      } else if (
        candidateAsts === -1 &&
        (cell === 'asts' ||
          cell === 'pts' ||
          cell === 'uts' ||
          cell.includes('tengah semester'))
      ) {
        candidateAsts = idx;
        scoreColsFound++;
      } else if (
        candidateAsas === -1 &&
        (cell === 'asas' ||
          cell === 'pas' ||
          cell === 'uas' ||
          cell === 'sas' ||
          cell.includes('akhir semester'))
      ) {
        candidateAsas = idx;
        scoreColsFound++;
      } else {
        for (let i = 0; i < 8; i++) {
          const num = i + 1;
          const labelNorm = normalizeHeader(subject.nhColumns[i]?.label || '');
          if (
            cell === `nh${num}` ||
            cell === `nh ${num}` ||
            cell === `uh${num}` ||
            cell === `uh ${num}` ||
            cell === `tp${num}` ||
            cell === `tp ${num}` ||
            (labelNorm && cell === labelNorm)
          ) {
            if (candidateNh[i] === -1) {
              candidateNh[i] = idx;
              scoreColsFound++;
            }
          }
        }
      }
    });

    if ((candidateName !== -1 || candidateNisn !== -1 || candidateNis !== -1) && scoreColsFound > 0) {
      headerRowIndex = r;
      nameIdx = candidateName;
      nisIdx = candidateNis;
      nisnIdx = candidateNisn;
      astsIdx = candidateAsts;
      asasIdx = candidateAsas;
      for (let i = 0; i < 8; i++) nhIdx[i] = candidateNh[i];
      break;
    }
  }

  if (headerRowIndex === -1) {
    warnings.push(
      'Header nilai (Nama/NISN + kolom NH1..NH8, ASTS, atau ASAS) tidak terdeteksi.'
    );
    return {
      sheetName,
      headerRowIndex: 0,
      detectedColumns: [],
      rows: [],
      matchedCount: 0,
      unmatchedCount: 0,
      warnings,
    };
  }

  const detectedColumns: string[] = [];
  for (let i = 0; i < 8; i++) {
    if (nhIdx[i] !== -1) detectedColumns.push(`NH${i + 1}`);
  }
  if (astsIdx !== -1) detectedColumns.push('ASTS');
  if (asasIdx !== -1) detectedColumns.push('ASAS');

  const byNisn = new Map<string, Student>();
  const byNis = new Map<string, Student>();
  const byName = new Map<string, Student>();
  for (const s of students) {
    if (s.nisn.trim()) byNisn.set(s.nisn.trim(), s);
    if (s.nis.trim()) byNis.set(s.nis.trim(), s);
    byName.set(normalizeName(s.name), s);
  }

  const rows: ParsedScoreImportRow[] = [];
  let matchedCount = 0;
  let unmatchedCount = 0;

  for (let r = headerRowIndex + 1; r < grid.length; r++) {
    const rawRow = grid[r] || [];
    const rawName = nameIdx >= 0 ? String(rawRow[nameIdx] ?? '').trim() : '';
    const rawNis = nisIdx >= 0 ? String(rawRow[nisIdx] ?? '').trim() : '';
    const rawNisn = nisnIdx >= 0 ? String(rawRow[nisnIdx] ?? '').trim() : '';

    if (!rawName && !rawNis && !rawNisn) continue;
    if (rawName.toLowerCase().startsWith('rata') || rawName.toLowerCase().startsWith('jumlah')) {
      continue;
    }

    let matched: Student | undefined;
    let matchBy: ParsedScoreImportRow['matchBy'] = 'unmatched';
    if (rawNisn && byNisn.has(rawNisn)) {
      matched = byNisn.get(rawNisn);
      matchBy = 'nisn';
    } else if (rawNis && byNis.has(rawNis)) {
      matched = byNis.get(rawNis);
      matchBy = 'nis';
    } else if (rawName && byName.has(normalizeName(rawName))) {
      matched = byName.get(normalizeName(rawName));
      matchBy = 'name';
    }

    const entry = DEFAULT_SCORE_ENTRY();
    let importedFieldsCount = 0;
    for (let i = 0; i < 8; i++) {
      if (nhIdx[i] !== -1) {
        const v = parseOptionalScoreCell(rawRow[nhIdx[i]]);
        entry.nh[i] = v;
        if (v !== null) importedFieldsCount++;
      }
    }
    if (astsIdx !== -1) {
      entry.asts = parseOptionalScoreCell(rawRow[astsIdx]);
      if (entry.asts !== null) importedFieldsCount++;
    }
    if (asasIdx !== -1) {
      entry.asas = parseOptionalScoreCell(rawRow[asasIdx]);
      if (entry.asas !== null) importedFieldsCount++;
    }

    if (matched) matchedCount++;
    else unmatchedCount++;

    rows.push({
      rowNumber: r + 1,
      rawName,
      rawNis,
      rawNisn,
      matchedStudentId: matched?.id ?? null,
      matchedStudentName: matched?.name ?? null,
      matchBy,
      entry,
      importedFieldsCount,
    });
  }

  return {
    sheetName,
    headerRowIndex,
    detectedColumns,
    rows,
    matchedCount,
    unmatchedCount,
    warnings,
  };
}
