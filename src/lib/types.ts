export interface LeadRecord {
  id: string;
  sessionId: string;
  name: string;
  dob: string;
  sex: string;
  phone: string;
  source: string;
  submittedAt: string;
  updatedAt: string;
  sheetSyncedAt: string | null;
}

export interface SheetConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTitle: string;
  tabName: string;
  lastSyncedAt: string | null;
}

export interface AdminStatus {
  envManaged: boolean;
  needsSetup: boolean;
}

export interface PlanningAuthStatus {
  envManaged: boolean;
  needsSetup: boolean;
}

export interface AdminLeadsResponse {
  leads: LeadRecord[];
  total: number;
  sheetConfig: SheetConfig | null;
}
