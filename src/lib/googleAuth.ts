import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { LeadRecord } from './types';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không lấy được quyền truy cập Google Sheets.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const clearCachedToken = () => {
  cachedAccessToken = null;
};

export const googleLogout = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,120})/);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) return trimmed;
  return null;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
  tabName: string;
}

export async function getSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không đọc được bảng tính (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const tabName = data.sheets?.[0]?.properties?.title || 'Sheet1';
  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetTitle: data.properties?.title || 'Google Sheet',
    tabName,
  };
}

const SHEET_HEADERS = [
  'STT',
  'Họ và tên',
  'Ngày tháng năm sinh',
  'Giới tính',
  'Số điện thoại',
  'Thời gian nhập',
  'Cập nhật lúc',
  'Nguồn',
];

function escapeSheetName(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

export async function createGoogleSheet(
  accessToken: string,
  title = 'Danh sách Khách hàng - Hoạch định Tài chính'
): Promise<SpreadsheetMeta> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        {
          properties: {
            title: 'Khách hàng',
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });
  if (createRes.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Không tạo được Google Sheet (${createRes.status}): ${errText}`);
  }
  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };

  const tabName = created.sheets?.[0]?.properties?.title || 'Khách hàng';
  const sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;

  // Write headers using RAW input
  const range = `${escapeSheetName(tabName)}!A1:H1`;
  const headerRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: [SHEET_HEADERS] }),
    }
  );
  if (!headerRes.ok) {
    throw new Error('Đã tạo bảng tính nhưng chưa ghi được dòng tiêu đề.');
  }

  // Optional header formatting (best-effort)
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 8 },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.04, green: 0.19, blue: 0.13 },
                  textFormat: {
                    foregroundColor: { red: 0.96, green: 0.9, blue: 0.69 },
                    bold: true,
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
          {
            autoResizeDimensions: {
              dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 8 },
            },
          },
        ],
      }),
    }
  ).catch(() => {});

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheetTitle: created.properties?.title || title,
    tabName,
  };
}

function formatDob(dob: string): string {
  if (!dob) return '';
  const parts = dob.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dob;
}

function sourceLabel(src: string): string {
  if (src === 'xem-ket-qua') return 'Bấm Xem kết quả';
  if (src === 'nhap-lieu') return 'Tab Nhập liệu';
  return 'Trang chủ';
}

export async function appendLeadsToSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  leads: LeadRecord[],
  startIndex: number
): Promise<void> {
  if (leads.length === 0) return;
  const rows = leads.map((lead, idx) => [
    String(startIndex + idx + 1),
    lead.name,
    formatDob(lead.dob),
    lead.sex,
    lead.phone,
    new Date(lead.submittedAt).toLocaleString('vi-VN'),
    new Date(lead.updatedAt).toLocaleString('vi-VN'),
    sourceLabel(lead.source),
  ]);

  const range = `${escapeSheetName(tabName)}!A:H`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Lỗi ghi dữ liệu vào Google Sheet (${res.status}): ${errText}`);
  }
}

export async function overwriteAllLeadsInSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  leads: LeadRecord[]
): Promise<void> {
  const escaped = escapeSheetName(tabName);
  // Clear existing A:H values first
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${escaped}!A:H`)}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (clearRes.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!clearRes.ok) {
    const errText = await clearRes.text();
    throw new Error(`Không xoá được vùng dữ liệu cũ (${clearRes.status}): ${errText}`);
  }

  const ordered = [...leads].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  const values = [
    SHEET_HEADERS,
    ...ordered.map((lead, idx) => [
      String(idx + 1),
      lead.name,
      formatDob(lead.dob),
      lead.sex,
      lead.phone,
      new Date(lead.submittedAt).toLocaleString('vi-VN'),
      new Date(lead.updatedAt).toLocaleString('vi-VN'),
      sourceLabel(lead.source),
    ]),
  ];

  const putRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${escaped}!A1:H${values.length}`)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values }),
    }
  );
  if (putRes.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED');
  }
  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`Không ghi được dữ liệu vào Google Sheet (${putRes.status}): ${errText}`);
  }
}
