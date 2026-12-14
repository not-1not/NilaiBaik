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
  type SheetSyncDiffSummary,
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
  props: { classId?: string; kind: 'database_crud' | 'all_classes_database'; classCount?: string }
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
        },
      }),
    });
  } catch {
    // Non-critical metadata tag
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
  raporTemplates?: RaporTemplateStore
): Promise<SheetExportResult> {
  const prepared = prepareAllClassesDatabaseSheetData(
    classes,
    activeClassId,
    raporTemplates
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
  fileName: string
): Promise<DriveFileInfo> {
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    description: 'Cadangan data kelas & nilai aplikasi NILAIBAIK',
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
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink',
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

export async function listDriveBackups(accessToken: string): Promise<DriveFileInfo[]> {
  const query = encodeURIComponent(
    "(name contains 'NILAIBAIK' or name contains 'NILAIKITA') and mimeType='application/json' and trashed=false"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&pageSize=15&fields=files(id,name,mimeType,modifiedTime,webViewLink)`,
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
