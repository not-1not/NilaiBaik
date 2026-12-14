import { clearWorkspaceAccessToken } from './firebase';
import type {
  ClassBundle,
  RaporTemplateStore,
  WorkspaceBackupPayload,
} from '../types/nilai';
import {
  parseAllClassesDatabaseSheets,
  parseGoogleSheetsToClassBundle,
  prepareAllClassesDatabaseSheetData,
  prepareFullDatabaseSheetData,
  SUBJECT_TAB_PREFIX,
  type PrepareAllClassesSheetOptions,
  type PreparedGoogleSheetTab,
  type SheetSyncDiffSummary,
  type SheetTabThemeColor,
} from '../utils/sheetsSync';

export interface SheetExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
}

export interface DriveFileInfo {
  id: string;
  name: string;
  mimeType?: string;
  modifiedTime?: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
}

function escapeSheetRangeTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

interface RgbColor {
  red: number;
  green: number;
  blue: number;
}

const TAB_THEME_RGB: Record<SheetTabThemeColor, RgbColor> = {
  navy: { red: 0.059, green: 0.09, blue: 0.165 },
  blue: { red: 0.114, green: 0.306, blue: 0.847 },
  emerald: { red: 0.016, green: 0.471, blue: 0.341 },
  teal: { red: 0.051, green: 0.58, blue: 0.533 },
  amber: { red: 0.706, green: 0.325, blue: 0.035 },
  slate: { red: 0.278, green: 0.333, blue: 0.412 },
};

const COLOR_WHITE: RgbColor = { red: 1, green: 1, blue: 1 };
const COLOR_DARK_TEXT: RgbColor = { red: 0.059, green: 0.09, blue: 0.165 };
const COLOR_MUTED_TEXT: RgbColor = { red: 0.278, green: 0.333, blue: 0.412 };
const COLOR_SOFT_SLATE: RgbColor = { red: 0.973, green: 0.98, blue: 0.988 };
const COLOR_ZEBRA_SLATE: RgbColor = { red: 0.969, green: 0.976, blue: 0.992 };
const COLOR_BORDER: RgbColor = { red: 0.796, green: 0.835, blue: 0.882 };
const COLOR_HEADER_BORDER: RgbColor = { red: 0.118, green: 0.161, blue: 0.231 };

function buildTabFormattingRequests(
  sheetId: number,
  tab: PreparedGoogleSheetTab,
  options?: { unmergeFirst?: boolean }
): Record<string, unknown>[] {
  const layout = tab.layout;
  if (!layout) return [];

  const totalRows = Math.max(tab.rows.length, layout.headerRowIndex + 1);
  const colCount = Math.max(
    layout.columnCount,
    tab.rows.reduce((max, r) => Math.max(max, r.length), 1)
  );
  const themeRgb = TAB_THEME_RGB[layout.tabTheme] ?? TAB_THEME_RGB.navy;
  const requests: Record<string, unknown>[] = [];

  if (options?.unmergeFirst) {
    requests.push({
      unmergeCells: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: Math.min(totalRows, layout.headerRowIndex + 1),
          startColumnIndex: 0,
          endColumnIndex: Math.max(colCount, 26),
        },
      },
    });
  }

  // 1. Tab color + frozen rows/columns
  const frozenRows = Math.max(0, Math.min(layout.frozenRowCount, totalRows));
  const frozenCols = Math.max(0, Math.min(layout.frozenColumnCount ?? 0, colCount));
  requests.push({
    updateSheetProperties: {
      properties: {
        sheetId,
        tabColorStyle: { rgbColor: themeRgb },
        gridProperties: {
          frozenRowCount: frozenRows,
          frozenColumnCount: frozenCols,
        },
      },
      fields:
        'tabColorStyle,gridProperties.frozenRowCount,gridProperties.frozenColumnCount',
    },
  });

  // 2. Merge row 0 banner across full table width
  if (colCount > 1) {
    requests.push({
      mergeCells: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        mergeType: 'MERGE_ALL',
      },
    });
  }

  // 3. Banner row 0 styling
  requests.push({
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: 0,
        endRowIndex: 1,
        startColumnIndex: 0,
        endColumnIndex: colCount,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: themeRgb,
          textFormat: {
            foregroundColor: COLOR_WHITE,
            bold: true,
            fontSize: 11,
          },
          verticalAlignment: 'MIDDLE',
          horizontalAlignment: 'LEFT',
          padding: { top: 6, bottom: 6, left: 8, right: 8 },
        },
      },
      fields:
        'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,horizontalAlignment,padding)',
    },
  });

  // 4. Metadata / instruction rows between banner and table header
  if (layout.headerRowIndex > 1) {
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          endRowIndex: layout.headerRowIndex,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: COLOR_SOFT_SLATE,
            textFormat: {
              foregroundColor: COLOR_MUTED_TEXT,
              fontSize: 9,
            },
            wrapStrategy: 'WRAP',
            verticalAlignment: 'MIDDLE',
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,wrapStrategy,verticalAlignment)',
      },
    });
  }

  // 5. Main table header row
  requests.push({
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: layout.headerRowIndex,
        endRowIndex: layout.headerRowIndex + 1,
        startColumnIndex: 0,
        endColumnIndex: colCount,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: COLOR_HEADER_BORDER,
          textFormat: {
            foregroundColor: COLOR_WHITE,
            bold: true,
            fontSize: 10,
          },
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          wrapStrategy: 'WRAP',
        },
      },
      fields:
        'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)',
    },
  });

  // 6. Data rows styling + alternating zebra rows
  if (totalRows > layout.headerRowIndex + 1) {
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: layout.headerRowIndex + 1,
          endRowIndex: totalRows,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: COLOR_WHITE,
            textFormat: {
              foregroundColor: COLOR_DARK_TEXT,
              fontSize: 10,
            },
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'WRAP',
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)',
      },
    });

    for (let r = layout.headerRowIndex + 2; r < totalRows; r += 2) {
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: r,
            endRowIndex: r + 1,
            startColumnIndex: 0,
            endColumnIndex: colCount,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: COLOR_ZEBRA_SLATE,
            },
          },
          fields: 'userEnteredFormat.backgroundColor',
        },
      });
    }
  }

  // 7. Borders around table
  requests.push({
    updateBorders: {
      range: {
        sheetId,
        startRowIndex: layout.headerRowIndex,
        endRowIndex: totalRows,
        startColumnIndex: 0,
        endColumnIndex: colCount,
      },
      top: { style: 'SOLID', color: COLOR_HEADER_BORDER },
      bottom: { style: 'SOLID', color: COLOR_BORDER },
      left: { style: 'SOLID', color: COLOR_BORDER },
      right: { style: 'SOLID', color: COLOR_BORDER },
      innerHorizontal: { style: 'SOLID', color: COLOR_BORDER },
      innerVertical: { style: 'SOLID', color: COLOR_BORDER },
    },
  });

  // 8. Row heights for banner & header + auto-resize columns
  requests.push({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'ROWS',
        startIndex: 0,
        endIndex: 1,
      },
      properties: { pixelSize: 34 },
      fields: 'pixelSize',
    },
  });
  requests.push({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'ROWS',
        startIndex: layout.headerRowIndex,
        endIndex: layout.headerRowIndex + 1,
      },
      properties: { pixelSize: 30 },
      fields: 'pixelSize',
    },
  });
  requests.push({
    autoResizeDimensions: {
      dimensions: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex: 0,
        endIndex: colCount,
      },
    },
  });

  for (const wideCol of layout.wideColumnIndices ?? []) {
    if (wideCol >= 0 && wideCol < colCount) {
      requests.push({
        updateDimensionProperties: {
          range: {
            sheetId,
            dimension: 'COLUMNS',
            startIndex: wideCol,
            endIndex: wideCol + 1,
          },
          properties: { pixelSize: 320 },
          fields: 'pixelSize',
        },
      });
    }
  }

  return requests;
}

async function applySpreadsheetFormatting(
  accessToken: string,
  spreadsheetId: string,
  tabs: PreparedGoogleSheetTab[],
  options?: {
    knownSheetIds?: Map<string, number>;
    unmergeFirst?: boolean;
  }
): Promise<void> {
  try {
    let sheetIdByLower = options?.knownSheetIds;
    if (!sheetIdByLower || sheetIdByLower.size === 0) {
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title)`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!metaRes.ok) return;
      const metaJson = (await metaRes.json()) as {
        sheets?: { properties?: { sheetId?: number; title?: string } }[];
      };
      sheetIdByLower = new Map<string, number>();
      for (const s of metaJson.sheets ?? []) {
        const sid = s.properties?.sheetId;
        const t = s.properties?.title;
        if (typeof sid === 'number' && typeof t === 'string') {
          sheetIdByLower.set(t.trim().toLowerCase(), sid);
        }
      }
    }

    const allRequests: Record<string, unknown>[] = [];
    for (const tab of tabs) {
      const sid = sheetIdByLower.get(tab.title.trim().toLowerCase());
      if (typeof sid !== 'number') continue;
      allRequests.push(
        ...buildTabFormattingRequests(sid, tab, {
          unmergeFirst: options?.unmergeFirst,
        })
      );
    }

    // Execute in safe chunks so multi-class workbooks never exceed request payload limits
    for (let i = 0; i < allRequests.length; i += 140) {
      const chunk = allRequests.slice(i, i + 140);
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ requests: chunk }),
        }
      );
    }
  } catch {
    // Visual styling is non-critical; data values are already persisted
  }
}

async function parseGoogleError(res: Response, fallbackPrefix: string): Promise<Error> {
  if (res.status === 401) {
    clearWorkspaceAccessToken();
    return new Error(
      'Sesi login Google berakhir. Silakan klik Masuk Google ulang untuk mengakses Drive & Sheets.'
    );
  }
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return new Error(`${fallbackPrefix} (${res.status}): ${parsed.error.message}`);
    }
  } catch {
    // plain text fallback
  }
  return new Error(`${fallbackPrefix} (${res.status}): ${text}`);
}

async function tagDriveAppProperties(
  accessToken: string,
  fileId: string,
  props: {
    classId?: string;
    kind:
      | 'database_crud'
      | 'all_classes_database'
      | 'manual_backup_json'
      | 'auto_backup_json';
    classCount?: string;
    autoScope?: string;
  }
): Promise<void> {
  try {
    await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        appProperties: {
          app: 'nilaibaik',
          kind: props.kind,
          ...(props.classId ? { classId: props.classId } : {}),
          ...(props.classCount ? { classCount: props.classCount } : {}),
          ...(props.autoScope ? { autoScope: props.autoScope } : {}),
        },
      }),
    });
  } catch {
    // Non-critical metadata tag
  }
}

export class DriveFileNotFoundError extends Error {
  constructor(message = 'File cadangan tidak ditemukan di Google Drive.') {
    super(message);
    this.name = 'DriveFileNotFoundError';
  }
}

export async function createFullDatabaseGoogleSheet(
  accessToken: string,
  bundle: ClassBundle
): Promise<SheetExportResult> {
  const prepared = prepareFullDatabaseSheetData(bundle);

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: prepared.spreadsheetTitle },
      sheets: prepared.tabs.map((tab) => ({
        properties: { title: tab.title },
      })),
    }),
  });

  if (!createRes.ok) {
    throw await parseGoogleError(createRes, 'Gagal membuat Google Sheets');
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: prepared.tabs.map((tab) => ({
          range: `${escapeSheetRangeTitle(tab.title)}!A1`,
          values: tab.rows,
        })),
      }),
    }
  );

  if (!batchRes.ok) {
    throw await parseGoogleError(
      batchRes,
      'Google Sheets dibuat tetapi gagal mengisi seluruh sheet database'
    );
  }

  const knownIds = new Map<string, number>();
  for (const s of created.sheets ?? []) {
    const sid = s.properties?.sheetId;
    const t = s.properties?.title;
    if (typeof sid === 'number' && typeof t === 'string') {
      knownIds.set(t.trim().toLowerCase(), sid);
    }
  }

  await applySpreadsheetFormatting(accessToken, created.spreadsheetId, prepared.tabs, {
    knownSheetIds: knownIds,
  });

  await tagDriveAppProperties(accessToken, created.spreadsheetId, {
    classId: bundle.meta.id,
    kind: 'database_crud',
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title: prepared.spreadsheetTitle,
  };
}

export async function createAllClassesGoogleSheet(
  accessToken: string,
  classes: ClassBundle[],
  activeClassId: string,
  raporTemplates?: RaporTemplateStore,
  options?: PrepareAllClassesSheetOptions
): Promise<SheetExportResult> {
  const prepared = prepareAllClassesDatabaseSheetData(
    classes,
    activeClassId,
    raporTemplates,
    undefined,
    options
  );

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: prepared.spreadsheetTitle },
      sheets: prepared.tabs.map((tab) => ({
        properties: { title: tab.title },
      })),
    }),
  });

  if (!createRes.ok) {
    throw await parseGoogleError(
      createRes,
      'Gagal membuat Google Sheets database lengkap'
    );
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };

  // Write values in chunks of 20 tabs so large multi-class payloads stay clean
  for (let i = 0; i < prepared.tabs.length; i += 20) {
    const chunk = prepared.tabs.slice(i, i + 20);
    const batchRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: chunk.map((tab) => ({
            range: `${escapeSheetRangeTitle(tab.title)}!A1`,
            values: tab.rows,
          })),
        }),
      }
    );

    if (!batchRes.ok) {
      throw await parseGoogleError(
        batchRes,
        'Google Sheets dibuat tetapi gagal mengisi sebagian tab database'
      );
    }
  }

  const knownIds = new Map<string, number>();
  for (const s of created.sheets ?? []) {
    const sid = s.properties?.sheetId;
    const t = s.properties?.title;
    if (typeof sid === 'number' && typeof t === 'string') {
      knownIds.set(t.trim().toLowerCase(), sid);
    }
  }

  await applySpreadsheetFormatting(accessToken, created.spreadsheetId, prepared.tabs, {
    knownSheetIds: knownIds,
  });

  await tagDriveAppProperties(accessToken, created.spreadsheetId, {
    kind: 'all_classes_database',
    classCount: String(classes.length),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title: prepared.spreadsheetTitle,
  };
}

export async function exportLegerToGoogleSheets(
  accessToken: string,
  bundle: ClassBundle
): Promise<SheetExportResult> {
  return createFullDatabaseGoogleSheet(accessToken, bundle);
}

export async function updateAllClassesGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  classes: ClassBundle[],
  activeClassId: string,
  raporTemplates?: RaporTemplateStore,
  options?: PrepareAllClassesSheetOptions
): Promise<SheetExportResult> {
  const prepared = prepareAllClassesDatabaseSheetData(
    classes,
    activeClassId,
    raporTemplates,
    undefined,
    options
  );

  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (metaRes.status === 404) {
    throw new DriveFileNotFoundError('File Google Sheets tidak ditemukan di Drive.');
  }
  if (!metaRes.ok) {
    throw await parseGoogleError(metaRes, 'Gagal membaca struktur Google Sheets');
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };

  const existingSheets = (metaJson.sheets ?? [])
    .map((s) => s.properties)
    .filter(
      (p): p is { sheetId: number; title: string } =>
        typeof p?.sheetId === 'number' && typeof p?.title === 'string'
    );

  const existingByLower = new Map(
    existingSheets.map((s) => [s.title.trim().toLowerCase(), s])
  );
  const desiredLower = new Set(prepared.tabs.map((t) => t.title.trim().toLowerCase()));

  const structuralRequests: Record<string, unknown>[] = [];

  if (metaJson.properties?.title !== prepared.spreadsheetTitle) {
    structuralRequests.push({
      updateSpreadsheetProperties: {
        properties: { title: prepared.spreadsheetTitle },
        fields: 'title',
      },
    });
  }

  for (const tab of prepared.tabs) {
    if (!existingByLower.has(tab.title.trim().toLowerCase())) {
      structuralRequests.push({
        addSheet: {
          properties: { title: tab.title },
        },
      });
    }
  }

  for (const existing of existingSheets) {
    const lower = existing.title.trim().toLowerCase();
    if (!desiredLower.has(lower)) {
      structuralRequests.push({
        deleteSheet: { sheetId: existing.sheetId },
      });
    }
  }

  if (structuralRequests.length > 0) {
    const structRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests: structuralRequests }),
      }
    );
    if (!structRes.ok) {
      throw await parseGoogleError(
        structRes,
        'Gagal memperbarui struktur tab Google Sheets multi-kelas'
      );
    }
  }

  // Clear old content in chunks of 20 tabs
  for (let i = 0; i < prepared.tabs.length; i += 20) {
    const chunk = prepared.tabs.slice(i, i + 20);
    const clearRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ranges: chunk.map((t) => escapeSheetRangeTitle(t.title)),
        }),
      }
    );
    if (!clearRes.ok) {
      throw await parseGoogleError(clearRes, 'Gagal membersihkan isi tab lama');
    }
  }

  // Write full database snapshot in chunks of 20 tabs
  for (let i = 0; i < prepared.tabs.length; i += 20) {
    const chunk = prepared.tabs.slice(i, i + 20);
    const writeRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: chunk.map((tab) => ({
            range: `${escapeSheetRangeTitle(tab.title)}!A1`,
            values: tab.rows,
          })),
        }),
      }
    );
    if (!writeRes.ok) {
      throw await parseGoogleError(
        writeRes,
        'Gagal menulis pembaruan database multi-kelas ke Google Sheets'
      );
    }
  }

  await applySpreadsheetFormatting(accessToken, spreadsheetId, prepared.tabs, {
    unmergeFirst: true,
  });

  await tagDriveAppProperties(accessToken, spreadsheetId, {
    kind: 'all_classes_database',
    classCount: String(classes.length),
  });

  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    title: prepared.spreadsheetTitle,
  };
}

export async function updateFullDatabaseGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  bundle: ClassBundle
): Promise<SheetExportResult> {
  const prepared = prepareFullDatabaseSheetData(bundle);

  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=properties.title,sheets.properties(sheetId,title)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (metaRes.status === 404) {
    throw new DriveFileNotFoundError('File Google Sheets tidak ditemukan di Drive.');
  }
  if (!metaRes.ok) {
    throw await parseGoogleError(metaRes, 'Gagal membaca struktur Google Sheets');
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };

  const existingSheets = (metaJson.sheets ?? [])
    .map((s) => s.properties)
    .filter(
      (p): p is { sheetId: number; title: string } =>
        typeof p?.sheetId === 'number' && typeof p?.title === 'string'
    );

  const existingByLower = new Map(
    existingSheets.map((s) => [s.title.trim().toLowerCase(), s])
  );
  const desiredLower = new Set(prepared.tabs.map((t) => t.title.trim().toLowerCase()));

  const structuralRequests: Record<string, unknown>[] = [];

  if (metaJson.properties?.title !== prepared.spreadsheetTitle) {
    structuralRequests.push({
      updateSpreadsheetProperties: {
        properties: { title: prepared.spreadsheetTitle },
        fields: 'title',
      },
    });
  }

  // Add any missing sheets first so deleteSheet never leaves 0 tabs
  for (const tab of prepared.tabs) {
    if (!existingByLower.has(tab.title.trim().toLowerCase())) {
      structuralRequests.push({
        addSheet: {
          properties: { title: tab.title },
        },
      });
    }
  }

  // Remove obsolete Mapel tabs that no longer exist in app
  for (const existing of existingSheets) {
    const lower = existing.title.trim().toLowerCase();
    if (
      existing.title.startsWith(SUBJECT_TAB_PREFIX) &&
      !desiredLower.has(lower)
    ) {
      structuralRequests.push({
        deleteSheet: { sheetId: existing.sheetId },
      });
    }
  }

  if (structuralRequests.length > 0) {
    const structRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests: structuralRequests }),
      }
    );
    if (!structRes.ok) {
      throw await parseGoogleError(
        structRes,
        'Gagal memperbarui struktur tab Google Sheets'
      );
    }
  }

  // Clear old content across all target tabs
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ranges: prepared.tabs.map((t) => escapeSheetRangeTitle(t.title)),
      }),
    }
  );
  if (!clearRes.ok) {
    throw await parseGoogleError(clearRes, 'Gagal membersihkan isi tab lama');
  }

  // Write full database snapshot across all tabs
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: prepared.tabs.map((tab) => ({
          range: `${escapeSheetRangeTitle(tab.title)}!A1`,
          values: tab.rows,
        })),
      }),
    }
  );
  if (!writeRes.ok) {
    throw await parseGoogleError(writeRes, 'Gagal menulis pembaruan ke Google Sheets');
  }

  await applySpreadsheetFormatting(accessToken, spreadsheetId, prepared.tabs, {
    unmergeFirst: true,
  });

  await tagDriveAppProperties(accessToken, spreadsheetId, {
    classId: bundle.meta.id,
    kind: 'database_crud',
  });

  return {
    spreadsheetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    title: prepared.spreadsheetTitle,
  };
}

async function fetchAllSheetTabValues(
  accessToken: string,
  spreadsheetId: string
): Promise<{ title: string; tabsData: { title: string; values: string[][] }[] }> {
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!metaRes.ok) {
    throw await parseGoogleError(metaRes, 'Gagal membaca metadata Google Sheets');
  }

  const metaJson = (await metaRes.json()) as {
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  };

  const tabTitles = (metaJson.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t && t.trim()));

  if (tabTitles.length === 0) {
    throw new Error('Google Sheets tidak memiliki tab sheet yang dapat dibaca.');
  }

  const tabsData: { title: string; values: string[][] }[] = [];
  for (let i = 0; i < tabTitles.length; i += 20) {
    const chunkTitles = tabTitles.slice(i, i + 20);
    const params = new URLSearchParams();
    params.set('valueRenderOption', 'FORMATTED_VALUE');
    for (const title of chunkTitles) {
      params.append('ranges', `${escapeSheetRangeTitle(title)}!A1:Z500`);
    }

    const valuesRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!valuesRes.ok) {
      throw await parseGoogleError(valuesRes, 'Gagal membaca data dari Google Sheets');
    }

    const valuesJson = (await valuesRes.json()) as {
      valueRanges?: { range?: string; values?: string[][] }[];
    };

    chunkTitles.forEach((title, idx) => {
      tabsData.push({
        title,
        values: valuesJson.valueRanges?.[idx]?.values ?? [],
      });
    });
  }

  return {
    title: metaJson.properties?.title || 'Google Sheets',
    tabsData,
  };
}

export async function readAndParseGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  currentBundle: ClassBundle
): Promise<{ title: string; diff: SheetSyncDiffSummary }> {
  const { title, tabsData } = await fetchAllSheetTabValues(accessToken, spreadsheetId);
  const diff = parseGoogleSheetsToClassBundle(currentBundle, tabsData);
  return {
    title,
    diff,
  };
}

export async function readAndRestoreAllClassesGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  fallbackTemplates?: RaporTemplateStore
): Promise<{ title: string; payload: WorkspaceBackupPayload }> {
  const { title, tabsData } = await fetchAllSheetTabValues(accessToken, spreadsheetId);
  const payload = parseAllClassesDatabaseSheets(tabsData, fallbackTemplates);
  return {
    title,
    payload,
  };
}

export async function listDriveSpreadsheets(
  accessToken: string
): Promise<DriveFileInfo[]> {
  const query = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=25&fields=files(id,name,mimeType,modifiedTime,webViewLink,appProperties)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    throw await parseGoogleError(res, 'Gagal membaca daftar Google Sheets di Drive');
  }
  const data = (await res.json()) as { files?: DriveFileInfo[] };
  return data.files ?? [];
}

export async function backupJsonToGoogleDrive(
  accessToken: string,
  payload: WorkspaceBackupPayload,
  fileName: string,
  options?: {
    kind?: 'manual_backup_json' | 'auto_backup_json';
    autoScope?: string;
    classId?: string;
  }
): Promise<DriveFileInfo> {
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    description: 'Cadangan data kelas & nilai aplikasi NILAIBAIK',
    appProperties: {
      app: 'nilaibaik',
      kind: options?.kind ?? 'manual_backup_json',
      ...(options?.autoScope ? { autoScope: options.autoScope } : {}),
      ...(options?.classId ? { classId: options.classId } : {}),
      classCount: String(payload.classes.length),
    },
  };

  const boundary = 'nilaibaik_drive_boundary_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink,appProperties',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    throw await parseGoogleError(res, 'Gagal mengunggah cadangan ke Google Drive');
  }

  return (await res.json()) as DriveFileInfo;
}

export async function updateDriveJsonBackup(
  accessToken: string,
  fileId: string,
  payload: WorkspaceBackupPayload,
  fileName: string,
  options?: {
    kind?: 'manual_backup_json' | 'auto_backup_json';
    autoScope?: string;
    classId?: string;
  }
): Promise<DriveFileInfo> {
  const metadata = {
    name: fileName,
    description: 'Cadangan otomatis data kelas & nilai aplikasi NILAIBAIK',
    appProperties: {
      app: 'nilaibaik',
      kind: options?.kind ?? 'auto_backup_json',
      ...(options?.autoScope ? { autoScope: options.autoScope } : {}),
      ...(options?.classId ? { classId: options.classId } : {}),
      classCount: String(payload.classes.length),
    },
  };

  const boundary = 'nilaibaik_drive_patch_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink,appProperties`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (res.status === 404) {
    throw new DriveFileNotFoundError('File rolling backup tidak ditemukan di Drive.');
  }
  if (!res.ok) {
    throw await parseGoogleError(res, 'Gagal memperbarui cadangan di Google Drive');
  }

  return (await res.json()) as DriveFileInfo;
}

export async function findAutoBackupDriveFile(
  accessToken: string,
  autoScope: string
): Promise<DriveFileInfo | null> {
  const escapedScope = autoScope.replace(/'/g, "\\'");
  const query = encodeURIComponent(
    `mimeType='application/json' and trashed=false and appProperties has { key='app' and value='nilaibaik' } and appProperties has { key='autoScope' and value='${escapedScope}' }`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=1&fields=files(id,name,mimeType,modifiedTime,webViewLink,appProperties)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    throw await parseGoogleError(res, 'Gagal mencari file auto-backup di Google Drive');
  }
  const data = (await res.json()) as { files?: DriveFileInfo[] };
  return data.files?.[0] ?? null;
}

export async function listDriveBackups(accessToken: string): Promise<DriveFileInfo[]> {
  const query = encodeURIComponent(
    "(name contains 'NILAIBAIK' or name contains 'NILAIKITA') and mimeType='application/json' and trashed=false"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=20&fields=files(id,name,mimeType,modifiedTime,webViewLink,appProperties)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    throw await parseGoogleError(res, 'Gagal membaca daftar cadangan Drive');
  }
  const data = (await res.json()) as { files?: DriveFileInfo[] };
  return data.files ?? [];
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<WorkspaceBackupPayload> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    throw await parseGoogleError(res, 'Gagal mengunduh file cadangan Drive');
  }
  return (await res.json()) as WorkspaceBackupPayload;
}

export async function deleteDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    throw await parseGoogleError(res, 'Gagal menghapus file di Google Drive');
  }
}
