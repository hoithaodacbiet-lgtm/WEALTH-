import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  appendLeadsToSheet,
  clearCachedToken,
  createGoogleSheet,
  extractSpreadsheetId,
  getSpreadsheetMeta,
  googleLogout,
  googleSignIn,
  initGoogleAuth,
  overwriteAllLeadsInSheet,
} from '../lib/googleAuth';
import { readApiJson } from '../lib/http';
import type { AdminLeadsResponse, AdminStatus, LeadRecord, SheetConfig } from '../lib/types';

interface AdminDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

function formatDobVi(dob: string): string {
  if (!dob) return '—';
  const parts = dob.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : dob;
}

function formatTimeVi(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function sourceText(src: string): string {
  if (src === 'xem-ket-qua') return 'Xem kết quả';
  if (src === 'nhap-lieu') return 'Nhập liệu';
  return 'Trang chủ';
}

export function AdminDrawer({ open, onClose }: AdminDrawerProps) {
  // Admin passcode session (strictly in React memory, never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Leads & sheet state
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [sheetConfig, setSheetConfig] = useState<SheetConfig | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

  // Google OAuth state (access token strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);

  // Custom confirmation dialog (replaces window.confirm)
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, accessToken) => {
        setGoogleUser(user);
        setGoogleToken(accessToken);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
      }
    );
    return unsubscribe;
  }, []);

  const fetchAdminStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/admin/status', { cache: 'no-store' });
      const parsed = await readApiJson<AdminStatus & { error?: string }>(res);
      if (!parsed.isJson || !parsed.data) {
        setAdminStatus(null);
        setAuthError(parsed.error || 'Không kiểm tra được trạng thái Admin.');
        return;
      }
      if (!res.ok) {
        setAdminStatus(null);
        setAuthError(parsed.data.error || 'Không kiểm tra được trạng thái Admin.');
        return;
      }
      setAdminStatus(parsed.data);
    } catch {
      setAdminStatus(null);
      setAuthError('Không kết nối được máy chủ.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchLeads = useCallback(
    async (tokenOverride?: string) => {
      const tok = tokenOverride ?? adminToken;
      if (!tok) return;
      setLeadsLoading(true);
      try {
        const res = await fetch('/api/admin/leads', {
          headers: { Authorization: `Bearer ${tok}` },
          cache: 'no-store',
        });
        if (res.status === 401) {
          setAdminToken(null);
          setAuthError('Phiên Admin đã hết hạn, vui lòng đăng nhập lại.');
          return;
        }
        const parsed = await readApiJson<AdminLeadsResponse & { error?: string }>(res);
        if (!parsed.isJson || !parsed.data) {
          throw new Error(parsed.error || 'Không tải được danh sách.');
        }
        if (!res.ok) {
          throw new Error(parsed.data.error || 'Không tải được danh sách.');
        }
        setLeads(parsed.data.leads);
        setSheetConfig(parsed.data.sheetConfig);
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Lỗi tải danh sách khách hàng.',
        });
      } finally {
        setLeadsLoading(false);
      }
    },
    [adminToken]
  );

  useEffect(() => {
    if (!open) return;
    setAuthError(null);
    if (!adminToken) {
      fetchAdminStatus();
    } else {
      fetchLeads(adminToken);
    }
  }, [open, adminToken, fetchAdminStatus, fetchLeads]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const parsed = await readApiJson<{ token?: string; error?: string }>(res);
      if (!parsed.isJson || !parsed.data) {
        setAuthError(parsed.error || 'Không kết nối được máy chủ.');
        return;
      }
      if (!res.ok || !parsed.data.token) {
        setAuthError(parsed.data.error || 'Mật khẩu không đúng.');
        return;
      }
      setPassword('');
      setAdminToken(parsed.data.token);
      setNotice(null);
      await fetchLeads(parsed.data.token);
    } catch {
      setAuthError('Không kết nối được máy chủ.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password.length < 6) {
      setAuthError('Mật khẩu cần ít nhất 6 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const parsed = await readApiJson<{ token?: string; error?: string }>(res);
      if (!parsed.isJson || !parsed.data) {
        setAuthError(parsed.error || 'Không kết nối được máy chủ.');
        return;
      }
      if (!res.ok || !parsed.data.token) {
        setAuthError(parsed.data.error || 'Không thiết lập được mật khẩu.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setAdminToken(parsed.data.token);
      setAdminStatus({ envManaged: false, needsSetup: false });
      setNotice({ type: 'ok', text: 'Đã thiết lập mật khẩu Admin thành công.' });
      await fetchLeads(parsed.data.token);
    } catch {
      setAuthError('Không kết nối được máy chủ.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminToken(null);
    setLeads([]);
    setNotice(null);
  };

  const handleGoogleLogin = async () => {
    setGoogleSigningIn(true);
    setNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setGoogleToken(result.accessToken);
        setNotice({
          type: 'ok',
          text: `Đã kết nối Google: ${result.user.email || 'Tài khoản Google'}.`,
        });
      }
    } catch {
      setNotice({
        type: 'err',
        text: 'Đăng nhập Google bị huỷ hoặc trình duyệt chặn popup. Vui lòng thử lại.',
      });
    } finally {
      setGoogleSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleLogout();
    setGoogleUser(null);
    setGoogleToken(null);
    setNotice({ type: 'info', text: 'Đã ngắt kết nối Google Sheets.' });
  };

  const saveSheetConfig = async (cfg: {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheetTitle: string;
    tabName: string;
  }) => {
    if (!adminToken) return;
    const res = await fetch('/api/admin/sheet-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(cfg),
    });
    if (!res.ok) {
      const d = (await res.json()) as { error?: string };
      throw new Error(d.error || 'Không lưu được cấu hình Sheet.');
    }
    const data = (await res.json()) as { sheetConfig: SheetConfig };
    setSheetConfig(data.sheetConfig);
  };

  const handleCreateSheet = async () => {
    if (!googleToken) return;
    setSheetBusy(true);
    setNotice(null);
    try {
      const meta = await createGoogleSheet(
        googleToken,
        'Danh sách Khách hàng - Hoạch định Tài chính'
      );
      await saveSheetConfig(meta);
      setNotice({
        type: 'ok',
        text: `Đã tạo Google Sheet "${meta.sheetTitle}" trong Drive của bạn.`,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        clearCachedToken();
        setGoogleToken(null);
        setNotice({ type: 'err', text: 'Phiên Google đã hết hạn, vui lòng đăng nhập lại.' });
      } else {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Không tạo được Google Sheet.',
        });
      }
    } finally {
      setSheetBusy(false);
    }
  };

  const handleLinkSheet = async (e: FormEvent) => {
    e.preventDefault();
    if (!googleToken) return;
    const id = extractSpreadsheetId(linkInput);
    if (!id) {
      setNotice({ type: 'err', text: 'Vui lòng dán đúng link hoặc mã Google Sheet.' });
      return;
    }
    setSheetBusy(true);
    setNotice(null);
    try {
      const meta = await getSpreadsheetMeta(googleToken, id);
      await saveSheetConfig(meta);
      setLinkInput('');
      setShowLinkForm(false);
      setNotice({
        type: 'ok',
        text: `Đã liên kết bảng tính "${meta.sheetTitle}" (tab: ${meta.tabName}).`,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        clearCachedToken();
        setGoogleToken(null);
        setNotice({ type: 'err', text: 'Phiên Google đã hết hạn, vui lòng đăng nhập lại.' });
      } else {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'Không liên kết được Google Sheet.',
        });
      }
    } finally {
      setSheetBusy(false);
    }
  };

  const unsyncedLeads = useMemo(
    () =>
      [...leads]
        .filter((item) => !item.sheetSyncedAt)
        .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)),
    [leads]
  );

  const requestAppendSync = () => {
    if (!googleToken || !sheetConfig) return;
    if (unsyncedLeads.length === 0) {
      setNotice({ type: 'info', text: 'Tất cả thông tin hiện đã được đổ về Google Sheet.' });
      return;
    }
    setConfirmState({
      title: 'Đổ dữ liệu mới về Google Sheet?',
      description: `Ứng dụng sẽ thêm ${unsyncedLeads.length} dòng chưa đồng bộ vào tab "${sheetConfig.tabName}" của bảng tính "${sheetConfig.sheetTitle}".`,
      confirmLabel: `Thêm ${unsyncedLeads.length} dòng`,
      onConfirm: async () => {
        setSheetBusy(true);
        try {
          const syncedCountBefore = leads.length - unsyncedLeads.length;
          await appendLeadsToSheet(
            googleToken,
            sheetConfig.spreadsheetId,
            sheetConfig.tabName,
            unsyncedLeads,
            syncedCountBefore
          );
          const res = await fetch('/api/admin/leads/mark-synced', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({
              items: unsyncedLeads.map((l) => ({ id: l.id, updatedAt: l.updatedAt })),
            }),
          });
          if (!res.ok) throw new Error('Đã ghi Sheet nhưng chưa cập nhật trạng thái đồng bộ.');
          await fetchLeads();
          setNotice({
            type: 'ok',
            text: `Đã đổ thành công ${unsyncedLeads.length} dòng về Google Sheet.`,
          });
        } catch (err) {
          if (err instanceof Error && err.message === 'UNAUTHORIZED') {
            clearCachedToken();
            setGoogleToken(null);
            setNotice({ type: 'err', text: 'Phiên Google đã hết hạn, vui lòng đăng nhập lại.' });
          } else {
            setNotice({
              type: 'err',
              text: err instanceof Error ? err.message : 'Đồng bộ Google Sheet thất bại.',
            });
          }
        } finally {
          setSheetBusy(false);
        }
      },
    });
  };

  const requestOverwriteSync = () => {
    if (!googleToken || !sheetConfig) return;
    setConfirmState({
      title: 'Ghi đè toàn bộ bảng tính?',
      description: `Toàn bộ cột A–H trên tab "${sheetConfig.tabName}" của "${sheetConfig.sheetTitle}" sẽ được thay thế bằng ${leads.length} bản ghi hiện có trên tab Admin.`,
      confirmLabel: 'Xác nhận ghi đè',
      danger: true,
      onConfirm: async () => {
        setSheetBusy(true);
        try {
          await overwriteAllLeadsInSheet(
            googleToken,
            sheetConfig.spreadsheetId,
            sheetConfig.tabName,
            leads
          );
          const res = await fetch('/api/admin/leads/mark-synced', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({
              items: leads.map((l) => ({ id: l.id, updatedAt: l.updatedAt })),
            }),
          });
          if (!res.ok) throw new Error('Đã ghi Sheet nhưng chưa cập nhật trạng thái.');
          await fetchLeads();
          setNotice({
            type: 'ok',
            text: `Đã đồng bộ lại toàn bộ ${leads.length} dòng vào Google Sheet.`,
          });
        } catch (err) {
          if (err instanceof Error && err.message === 'UNAUTHORIZED') {
            clearCachedToken();
            setGoogleToken(null);
            setNotice({ type: 'err', text: 'Phiên Google đã hết hạn, vui lòng đăng nhập lại.' });
          } else {
            setNotice({
              type: 'err',
              text: err instanceof Error ? err.message : 'Ghi đè Google Sheet thất bại.',
            });
          }
        } finally {
          setSheetBusy(false);
        }
      },
    });
  };

  const handleExportCsv = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/leads/export', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Không xuất được file CSV.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `danh-sach-khach-hang-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice({ type: 'ok', text: 'Đã tải xuống file CSV.' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Lỗi xuất file CSV.',
      });
    }
  };

  const requestDeleteLead = (lead: LeadRecord) => {
    setConfirmState({
      title: 'Xoá bản ghi này?',
      description: `Xoá thông tin của "${lead.name || lead.phone || 'Khách hàng'}" khỏi tab Admin? Thao tác này không thể hoàn tác.`,
      confirmLabel: 'Xoá bản ghi',
      danger: true,
      onConfirm: async () => {
        const res = await fetch(`/api/admin/leads/${encodeURIComponent(lead.id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (!res.ok) {
          setNotice({ type: 'err', text: 'Không xoá được bản ghi.' });
          return;
        }
        await fetchLeads();
        setNotice({ type: 'ok', text: 'Đã xoá bản ghi.' });
      },
    });
  };

  const requestClearAll = () => {
    if (leads.length === 0) return;
    setConfirmState({
      title: 'Xoá toàn bộ danh sách?',
      description: `Xoá tất cả ${leads.length} bản ghi đang lưu trong tab Admin? Hãy đảm bảo bạn đã đổ dữ liệu về Google Sheet hoặc xuất CSV trước.`,
      confirmLabel: `Xoá ${leads.length} dòng`,
      danger: true,
      onConfirm: async () => {
        const res = await fetch('/api/admin/leads', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (!res.ok) {
          setNotice({ type: 'err', text: 'Không xoá được danh sách.' });
          return;
        }
        await fetchLeads();
        setNotice({ type: 'ok', text: 'Đã xoá toàn bộ danh sách trong tab Admin.' });
      },
    });
  };

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.sex.toLowerCase().includes(q) ||
        item.dob.includes(q)
    );
  }, [leads, search]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Tab Quản trị Admin"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#e6c780]/40 bg-gradient-to-b from-[#072117] via-[#061b13] to-[#04130d] text-[#f4efe4] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6c780]/25 bg-black/25 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e6c780]/40 bg-[#e6c780]/15 text-[#e6c780]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-wide text-[#f6e6b0]">
                Quản trị Admin
              </h2>
              <p className="text-xs text-[#a7b9b0]">
                Thu thập thông tin khách hàng &amp; đồng bộ Google Sheets
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {adminToken && (
              <>
                <button
                  type="button"
                  onClick={() => fetchLeads()}
                  disabled={leadsLoading}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${leadsLoading ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
                <button
                  type="button"
                  onClick={handleAdminLogout}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Khoá
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng tab Admin"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 text-[#d7e2dc] transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {!adminToken ? (
            <div className="mx-auto max-w-md py-6">
              {statusLoading ? (
                <div className="flex flex-col items-center gap-3 py-10 text-[#a7b9b0]">
                  <Loader2 className="h-7 w-7 animate-spin text-[#e6c780]" />
                  <p className="text-sm">Đang kiểm tra trạng thái bảo mật...</p>
                </div>
              ) : adminStatus?.needsSetup ? (
                <form
                  onSubmit={handleSetup}
                  className="rounded-2xl border border-[#e6c780]/30 bg-white/5 p-6 shadow-lg"
                >
                  <div className="mb-4 flex items-center gap-2 text-[#f6e6b0]">
                    <Lock className="h-5 w-5" />
                    <h3 className="text-base font-bold">Thiết lập mật khẩu Admin lần đầu</h3>
                  </div>
                  <p className="mb-4 text-xs leading-relaxed text-[#b9cac2]">
                    Chưa có mật khẩu Admin trên máy chủ. Hãy tạo mật khẩu quản trị ngay bây giờ
                    (hoặc đặt biến <code className="rounded bg-black/30 px-1 text-[#e6c780]">ADMIN_PASSCODE</code> trong phần Secrets).
                  </p>
                  <label className="mb-1.5 block text-xs font-medium text-[#d3dfd9]">
                    Mật khẩu Admin mới
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    required
                    minLength={6}
                    autoFocus
                    className="mb-3 w-full rounded-xl border border-white/20 bg-black/30 px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#e6c780]"
                  />
                  <label className="mb-1.5 block text-xs font-medium text-[#d3dfd9]">
                    Nhập lại mật khẩu
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Xác nhận mật khẩu"
                    required
                    minLength={6}
                    className="mb-4 w-full rounded-xl border border-white/20 bg-black/30 px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#e6c780]"
                  />
                  {authError && (
                    <p className="mb-3 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                      {authError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#f6e6b0] via-[#d4ae55] to-[#b8893a] px-4 py-2.5 text-sm font-bold text-[#241802] shadow-lg transition hover:brightness-105 disabled:opacity-60"
                  >
                    {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Lưu mật khẩu &amp; Mở Admin
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={handleLogin}
                  className="rounded-2xl border border-[#e6c780]/30 bg-white/5 p-6 shadow-lg"
                >
                  <div className="mb-4 flex items-center gap-2 text-[#f6e6b0]">
                    <Lock className="h-5 w-5" />
                    <h3 className="text-base font-bold">Mở khoá tab Admin</h3>
                  </div>
                  <p className="mb-4 text-xs leading-relaxed text-[#b9cac2]">
                    Nhập mật khẩu quản trị để xem danh sách họ tên, ngày sinh, giới tính, số điện
                    thoại và đổ dữ liệu về Google Sheet.
                  </p>
                  <label className="mb-1.5 block text-xs font-medium text-[#d3dfd9]">
                    Mật khẩu Admin
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    required
                    autoFocus
                    className="mb-4 w-full rounded-xl border border-white/20 bg-black/30 px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#e6c780]"
                  />
                  {authError && (
                    <p className="mb-3 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                      {authError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#f6e6b0] via-[#d4ae55] to-[#b8893a] px-4 py-2.5 text-sm font-bold text-[#241802] shadow-lg transition hover:brightness-105 disabled:opacity-60"
                  >
                    {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Đăng nhập Admin
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {notice && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    notice.type === 'ok'
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                      : notice.type === 'err'
                        ? 'border-red-400/40 bg-red-500/15 text-red-100'
                        : 'border-[#e6c780]/40 bg-[#e6c780]/10 text-[#f6e6b0]'
                  }`}
                >
                  <span>{notice.text}</span>
                  <button
                    type="button"
                    onClick={() => setNotice(null)}
                    className="cursor-pointer opacity-70 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Google Sheets Sync Panel */}
              <div className="rounded-2xl border border-[#e6c780]/30 bg-white/[0.04] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                      <FileSpreadsheet className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#f6e6b0]">
                        Kết nối Google Sheet (Google Drive)
                      </h3>
                      {googleUser ? (
                        <p className="text-xs text-[#b9cac2]">
                          Đang đăng nhập: <span className="font-semibold text-white">{googleUser.email}</span>
                          {sheetConfig ? (
                            <>
                              {' '}· Bảng tính: <span className="font-semibold text-[#e6c780]">{sheetConfig.sheetTitle}</span> ({sheetConfig.tabName})
                            </>
                          ) : (
                            ' · Chưa liên kết bảng tính.'
                          )}
                        </p>
                      ) : (
                        <p className="text-xs text-[#b9cac2]">
                          Đăng nhập Google để tạo bảng tính mới hoặc đổ dữ liệu về Google Sheet trong Drive của bạn.
                        </p>
                      )}
                    </div>
                  </div>

                  {!googleUser ? (
                    <button
                      type="button"
                      className="gsi-material-button"
                      onClick={handleGoogleLogin}
                      disabled={googleSigningIn}
                    >
                      <div className="gsi-material-button-state" />
                      <div className="gsi-material-button-content-wrapper">
                        <div className="gsi-material-button-icon">
                          <svg
                            version="1.1"
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 48 48"
                            style={{ display: 'block' }}
                          >
                            <path
                              fill="#EA4335"
                              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                            />
                            <path
                              fill="#4285F4"
                              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                            />
                            <path
                              fill="#34A853"
                              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                            />
                            <path fill="none" d="M0 0h48v48H0z" />
                          </svg>
                        </div>
                        <span className="gsi-material-button-contents">
                          {googleSigningIn ? 'Đang kết nối...' : 'Sign in with Google'}
                        </span>
                      </div>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGoogleSignOut}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Đăng xuất Google
                    </button>
                  )}
                </div>

                {googleUser && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={handleCreateSheet}
                      disabled={sheetBusy}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#f6e6b0] via-[#d4ae55] to-[#b8893a] px-3.5 py-1.5 text-xs font-bold text-[#241802] transition hover:brightness-105 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tạo Google Sheet mới
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowLinkForm((v) => !v)}
                      disabled={sheetBusy}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Liên kết Sheet có sẵn
                    </button>

                    {sheetConfig && (
                      <>
                        <button
                          type="button"
                          onClick={requestAppendSync}
                          disabled={sheetBusy || unsyncedLeads.length === 0}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/30 disabled:opacity-45"
                        >
                          {sheetBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          Đổ dòng mới ({unsyncedLeads.length})
                        </button>

                        <button
                          type="button"
                          onClick={requestOverwriteSync}
                          disabled={sheetBusy || leads.length === 0}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:opacity-45"
                        >
                          Đồng bộ lại toàn bộ
                        </button>

                        <a
                          href={sheetConfig.spreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-auto inline-flex items-center gap-1 rounded-full border border-[#e6c780]/40 bg-[#e6c780]/10 px-3 py-1.5 text-xs font-semibold text-[#f6e6b0] transition hover:bg-[#e6c780]/20"
                        >
                          Mở Google Sheet
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </>
                    )}
                  </div>
                )}

                {googleUser && showLinkForm && (
                  <form onSubmit={handleLinkSheet} className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={linkInput}
                      onChange={(e) => setLinkInput(e.target.value)}
                      placeholder="Dán URL hoặc ID Google Sheet (ví dụ: https://docs.google.com/spreadsheets/d/...)"
                      className="min-w-[220px] flex-1 rounded-xl border border-white/20 bg-black/30 px-3 py-1.5 text-xs text-white outline-none focus:border-[#e6c780]"
                    />
                    <button
                      type="submit"
                      disabled={sheetBusy}
                      className="cursor-pointer rounded-xl bg-[#e6c780] px-4 py-1.5 text-xs font-bold text-[#241802] disabled:opacity-50"
                    >
                      Lưu liên kết
                    </button>
                  </form>
                )}

                {sheetConfig?.lastSyncedAt && (
                  <p className="mt-2 text-[11px] text-[#9fb3a8]">
                    Lần đổ Google Sheet gần nhất: {formatTimeVi(sheetConfig.lastSyncedAt)}
                  </p>
                )}
              </div>

              {/* Leads Table */}
              <div className="rounded-2xl border border-white/15 bg-white/[0.03] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">
                      Danh sách khách hàng ({leads.length})
                    </h3>
                    {unsyncedLeads.length > 0 && (
                      <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                        {unsyncedLeads.length} chưa đổ Sheet
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9fb3a8]" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Tìm tên, SĐT..."
                        className="w-44 rounded-full border border-white/20 bg-black/30 py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-[#e6c780]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      disabled={leads.length === 0}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-45"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Xuất CSV
                    </button>
                    <button
                      type="button"
                      onClick={requestClearAll}
                      disabled={leads.length === 0}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-red-400/35 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-500/25 disabled:opacity-45"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xoá tất cả
                    </button>
                  </div>
                </div>

                {leadsLoading && leads.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#9fb3a8]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#e6c780]" />
                    Đang tải dữ liệu...
                  </div>
                ) : filteredLeads.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 py-10 text-center text-xs text-[#9fb3a8]">
                    {leads.length === 0
                      ? 'Chưa có thông tin khách hàng nào. Khi người dùng nhập họ tên, ngày sinh, giới tính hoặc số điện thoại ở giao diện chính, dữ liệu sẽ tự động đổ về đây.'
                      : 'Không tìm thấy kết quả phù hợp với từ khoá.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-white/10">
                    <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="bg-black/35 text-[#e6c780]">
                          <th className="px-3 py-2.5 font-semibold">STT</th>
                          <th className="px-3 py-2.5 font-semibold">Họ và tên</th>
                          <th className="px-3 py-2.5 font-semibold">Ngày sinh</th>
                          <th className="px-3 py-2.5 font-semibold">Giới tính</th>
                          <th className="px-3 py-2.5 font-semibold">Số điện thoại</th>
                          <th className="px-3 py-2.5 font-semibold">Cập nhật</th>
                          <th className="px-3 py-2.5 font-semibold">Nguồn</th>
                          <th className="px-3 py-2.5 font-semibold">Sheet</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Xoá</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {filteredLeads.map((lead, idx) => (
                          <tr key={lead.id} className="transition hover:bg-white/[0.04]">
                            <td className="px-3 py-2.5 text-[#9fb3a8]">{idx + 1}</td>
                            <td className="px-3 py-2.5 font-semibold text-white">
                              {lead.name || '—'}
                            </td>
                            <td className="px-3 py-2.5 text-[#d7e2dc]">{formatDobVi(lead.dob)}</td>
                            <td className="px-3 py-2.5 text-[#d7e2dc]">{lead.sex || '—'}</td>
                            <td className="px-3 py-2.5 font-mono text-[#f6e6b0]">
                              {lead.phone || '—'}
                            </td>
                            <td className="px-3 py-2.5 text-[#b9cac2]">
                              {formatTimeVi(lead.updatedAt)}
                            </td>
                            <td className="px-3 py-2.5 text-[#b9cac2]">{sourceText(lead.source)}</td>
                            <td className="px-3 py-2.5">
                              {lead.sheetSyncedAt ? (
                                <span className="inline-flex items-center gap-1 text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Đã đổ
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-amber-200">
                                  <Clock className="h-3.5 w-3.5" />
                                  Chờ đổ
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => requestDeleteLead(lead)}
                                aria-label="Xoá bản ghi"
                                className="inline-flex cursor-pointer items-center justify-center rounded-lg p-1.5 text-red-300/80 transition hover:bg-red-500/20 hover:text-red-200"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <p className="mt-3 text-[11px] leading-relaxed text-[#95a89e]">
                  Lưu ý: Dữ liệu đang được lưu trực tiếp trên máy chủ ứng dụng. Khi cần sao lưu dài
                  hạn hoặc xem trên nhiều thiết bị, hãy bấm <b>Đổ dòng mới</b> về Google Sheet hoặc{' '}
                  <b>Xuất CSV</b> định kỳ.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#e6c780]/40 bg-[#061e15] p-5 text-[#f4efe4] shadow-2xl">
            <h4 className="text-base font-bold text-[#f6e6b0]">{confirmState.title}</h4>
            <p className="mt-2 text-xs leading-relaxed text-[#c6d6ce]">
              {confirmState.description}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmState(null)}
                className="cursor-pointer rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-50"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmState.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setConfirmState(null);
                  }
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                  confirmState.danger
                    ? 'bg-red-500 text-white hover:bg-red-600'
                    : 'bg-gradient-to-r from-[#f6e6b0] to-[#d4ae55] text-[#241802] hover:brightness-105'
                }`}
              >
                {confirmBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
