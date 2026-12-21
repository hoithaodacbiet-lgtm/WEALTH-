import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { readApiJson } from '../lib/http';
import type { PlanningAuthStatus } from '../lib/types';

interface PlanningLoginModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => Promise<void>;
}

export function PlanningLoginModal({
  open,
  onClose,
  onAuthenticated,
}: PlanningLoginModalProps) {
  const [status, setStatus] = useState<PlanningAuthStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setServerError(null);
    setError(null);
    try {
      const res = await fetch('/api/planning/status', { cache: 'no-store' });
      const parsed = await readApiJson<PlanningAuthStatus & { error?: string }>(res);
      if (!parsed.isJson || !parsed.data) {
        setStatus(null);
        setServerError(
          parsed.error || 'Không kết nối được máy chủ đăng nhập. Vui lòng thử lại.'
        );
        return;
      }
      if (!res.ok) {
        setStatus(null);
        setServerError(
          parsed.data.error || 'Không kiểm tra được trạng thái đăng nhập.'
        );
        return;
      }
      setStatus(parsed.data);
    } catch {
      setStatus(null);
      setServerError('Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError(null);
    setServerError(null);
    void loadStatus();
  }, [open, loadStatus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const isSetup = Boolean(status?.needsSetup);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || statusLoading || !status) return;

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    if (isSetup) {
      if (cleanUser.replace(/\s+/g, '').length < 3) {
        setError('Tên đăng nhập phải từ 3 ký tự trở lên.');
        return;
      }
      if (password.length < 6) {
        setError('Mật khẩu phải từ 6 ký tự trở lên.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu nhập lại không khớp.');
        return;
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      const endpoint = isSetup ? '/api/planning/setup' : '/api/planning/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const parsed = await readApiJson<{ ok?: boolean; token?: string; error?: string }>(res);
      if (!parsed.isJson || !parsed.data) {
        setServerError(
          parsed.error || 'Máy chủ không phản hồi đúng định dạng. Vui lòng thử lại.'
        );
        return;
      }
      if (!res.ok || !parsed.data.token) {
        setError(parsed.data.error || 'Tên đăng nhập hoặc mật khẩu không đúng.');
        if (res.status === 409) {
          void loadStatus();
        }
        return;
      }

      await onAuthenticated(parsed.data.token);
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể đăng nhập lúc này. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isSetup ? 'Thiết lập tài khoản Hoạch định' : 'Đăng nhập Hoạch định Tài chính'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020c08]/80 p-4 backdrop-blur-md"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[#e6c780]/45 bg-gradient-to-br from-[#0d3325] via-[#072017] to-[#04120d] text-[#f4efe4] shadow-[0_30px_80px_rgba(0,0,0,0.75)]"
      >
        {/* Top gold bar */}
        <div className="h-[3px] w-full bg-gradient-to-r from-[#b8893a] via-[#fff2b8] to-[#b8893a]" />

        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Đóng hộp thoại đăng nhập"
          className="absolute right-4 top-4 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#e6c780]/25 bg-black/25 text-[#f6e6b0] transition hover:bg-[#e6c780]/20 disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="px-7 pb-7 pt-8">
          <div className="mb-5 flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e6c780]/45 bg-[#e6c780]/15 text-[#f6e6b0] shadow-inner">
              {serverError ? (
                <AlertCircle className="h-6 w-6 text-amber-300" />
              ) : isSetup ? (
                <ShieldCheck className="h-6 w-6" />
              ) : (
                <Lock className="h-6 w-6" />
              )}
            </div>
            <p className="text-[10px] font-bold uppercase tracking-[0.26em] text-[#e6c780]">
              WEALTH ANALYTICS - TUYEN NGUYEN
            </p>
            <h2 className="font-serif-luxury mt-1.5 text-2xl font-extrabold text-white">
              {serverError
                ? 'Không kết nối được máy chủ'
                : isSetup
                  ? 'Thiết lập tài khoản'
                  : 'Đăng nhập Hoạch định'}
            </h2>
            {!serverError && (
              <p className="mt-1.5 text-xs leading-relaxed text-[#c6dad0]">
                {isSetup
                  ? 'Lần đầu sử dụng: vui lòng thiết lập tên đăng nhập và mật khẩu để bảo vệ nội dung hoạch định.'
                  : 'Nhập đúng tên đăng nhập và mật khẩu để mở toàn bộ công cụ hoạch định tài chính.'}
              </p>
            )}
          </div>

          {statusLoading ? (
            <div className="flex flex-col items-center justify-center py-8 text-[#f6e6b0]">
              <Loader2 className="h-6 w-6 animate-spin" />
              <p className="mt-2 text-xs text-[#c6dad0]">Đang kiểm tra trạng thái...</p>
            </div>
          ) : serverError ? (
            <div className="space-y-4">
              <div
                role="alert"
                className="rounded-2xl border border-amber-400/35 bg-amber-950/35 px-4 py-3.5 text-xs leading-relaxed text-amber-100"
              >
                {serverError}
              </div>
              <button
                type="button"
                onClick={() => void loadStatus()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#fff2b8] via-[#d4a84b] to-[#b8893a] px-6 py-3 text-sm font-extrabold tracking-wide text-[#2b1e03] shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition hover:brightness-105"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Thử kết nối lại</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="planning-login-user"
                  className="mb-1.5 block text-xs font-semibold text-[#f2e2b3]"
                >
                  Tên đăng nhập
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#e6c780]/75" />
                  <input
                    id="planning-login-user"
                    type="text"
                    autoFocus
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nhập tên đăng nhập"
                    className="w-full rounded-xl border border-[#e6c780]/30 bg-black/30 py-3 pl-10 pr-4 text-sm text-white placeholder-[#93aca0] outline-none transition focus:border-[#e6c780] focus:ring-2 focus:ring-[#e6c780]/25"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="planning-login-pass"
                  className="mb-1.5 block text-xs font-semibold text-[#f2e2b3]"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#e6c780]/75" />
                  <input
                    id="planning-login-pass"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="w-full rounded-xl border border-[#e6c780]/30 bg-black/30 py-3 pl-10 pr-11 text-sm text-white placeholder-[#93aca0] outline-none transition focus:border-[#e6c780] focus:ring-2 focus:ring-[#e6c780]/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer p-1 text-[#d4c390] transition hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isSetup && (
                <div>
                  <label
                    htmlFor="planning-login-confirm"
                    className="mb-1.5 block text-xs font-semibold text-[#f2e2b3]"
                  >
                    Nhập lại mật khẩu
                  </label>
                  <div className="relative">
                    <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#e6c780]/75" />
                    <input
                      id="planning-login-confirm"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu"
                      className="w-full rounded-xl border border-[#e6c780]/30 bg-black/30 py-3 pl-10 pr-4 text-sm text-white placeholder-[#93aca0] outline-none transition focus:border-[#e6c780] focus:ring-2 focus:ring-[#e6c780]/25"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-400/40 bg-red-950/50 px-3.5 py-2.5 text-xs font-medium text-red-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#fff2b8] via-[#d4a84b] to-[#b8893a] px-6 py-3.5 text-sm font-extrabold tracking-wide text-[#2b1e03] shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isSetup ? 'Lưu và vào Hoạch định' : 'Đăng nhập vào Hoạch định'}</span>
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
