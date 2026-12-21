import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { AdminDrawer } from './components/AdminDrawer';
import { CoverScreen } from './components/CoverScreen';
import { PlanningLoginModal } from './components/PlanningLoginModal';

const VISITOR_SESSION_KEY = 'km_visitor_sid';
const BRAND_LABEL = 'WEALTH ANALYTICS - TUYEN NGUYEN';
const TUYEN_TAB_ID = 'tab-tuyen-nguyen';
const TUYEN_AVATAR_URL = '/assets/aistudio/image_01b488d2.png';

function ensureTuyenNguyenTab(doc: Document): void {
  const tabsNav = doc.getElementById('tabs');
  if (!tabsNav) return;
  if (doc.getElementById(TUYEN_TAB_ID)) return;

  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.id = TUYEN_TAB_ID;
  btn.title = 'Xem trang giới thiệu chuyên gia Tuyền Nguyễn';
  btn.style.display = 'inline-flex';
  btn.style.alignItems = 'center';
  btn.style.gap = '7px';
  btn.style.borderColor = 'rgba(230, 199, 128, 0.55)';

  const avatar = doc.createElement('img');
  avatar.src = TUYEN_AVATAR_URL;
  avatar.alt = '';
  avatar.style.width = '20px';
  avatar.style.height = '20px';
  avatar.style.borderRadius = '9999px';
  avatar.style.objectFit = 'cover';
  avatar.style.objectPosition = 'top';
  avatar.style.border = '1px solid rgba(230, 199, 128, 0.85)';
  avatar.style.flexShrink = '0';

  const label = doc.createElement('span');
  label.textContent = 'Tuyền Nguyễn';

  btn.appendChild(avatar);
  btn.appendChild(label);

  const homeTab = tabsNav.querySelector('button[data-t="home"]');
  if (homeTab) {
    tabsNav.insertBefore(btn, homeTab);
  } else {
    tabsNav.prepend(btn);
  }
}

function getOrCreateSessionId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const fresh =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(VISITOR_SESSION_KEY, fresh);
    return fresh;
  } catch {
    return `sid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

interface ProfileSnapshot {
  name: string;
  dob: string;
  sex: string;
  phone: string;
}

function readProfileFromIframe(doc: Document): ProfileSnapshot {
  const val = (selector: string): string => {
    const el = doc.querySelector<HTMLInputElement | HTMLSelectElement>(selector);
    return el ? el.value.trim() : '';
  };

  return {
    name: val('#pn') || val('[data-pf="name"]'),
    dob: val('#pd') || val('[data-pf="dob"]'),
    sex: val('#ps') || val('[data-pf="sex"]'),
    phone: val('#pp') || val('[data-pf="phone"]'),
  };
}

function applyBrandText(doc: Document): void {
  doc.querySelectorAll('.brand small, #cover .kk, .dh small').forEach((el) => {
    if (el.textContent?.trim() === 'WEALTH ANALYTICS') {
      el.textContent = BRAND_LABEL;
    }
  });
}

export default function App() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const lastSubmittedRef = useRef<string>('');
  const cleanupRef = useRef<(() => void) | null>(null);
  const planningTokenRef = useRef<string | null>(null);

  const [adminOpen, setAdminOpen] = useState(false);
  const [showCover, setShowCover] = useState(true);
  const [loginOpen, setLoginOpen] = useState(false);
  // Planning session token & fetched HTML kept strictly in React memory (never localStorage/sessionStorage)
  const [planningToken, setPlanningToken] = useState<string | null>(null);
  const [planningHtml, setPlanningHtml] = useState<string | null>(null);

  useEffect(() => {
    planningTokenRef.current = planningToken;
  }, [planningToken]);

  const submitProfile = useCallback(
    async (doc: Document, source: 'trang-chu' | 'nhap-lieu' | 'xem-ket-qua', force = false) => {
      const token = planningTokenRef.current;
      if (!token) return;
      const profile = readProfileFromIframe(doc);
      if (!profile.name && !profile.dob && !profile.sex && !profile.phone) {
        return;
      }
      const signature = JSON.stringify(profile);
      if (!force && signature === lastSubmittedRef.current) {
        return;
      }
      lastSubmittedRef.current = signature;

      try {
        const res = await fetch('/api/leads', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            sessionId: getOrCreateSessionId(),
            ...profile,
            source,
          }),
          keepalive: true,
        });
        if (res.status === 401) {
          lastSubmittedRef.current = '';
          setPlanningToken(null);
          setPlanningHtml(null);
          setShowCover(true);
          setLoginOpen(true);
        }
      } catch {
        // Allow retry on next interaction if network hiccups
        lastSubmittedRef.current = '';
      }
    },
    []
  );

  const attachIframeListeners = useCallback(() => {
    cleanupRef.current?.();
    const iframe = iframeRef.current;
    if (!iframe) return;

    let doc: Document | null = null;
    try {
      doc = iframe.contentDocument;
    } catch {
      return;
    }
    if (!doc) return;

    const currentDoc = doc;

    // Immediately hide the original built-in cover so the user sees the Tuyền Nguyễn luxury cover once
    const innerCover = currentDoc.getElementById('cover');
    if (innerCover) {
      innerCover.classList.add('off');
    }

    // Add a "Tuyền Nguyễn" tab right before "Trang chủ" at runtime
    ensureTuyenNguyenTab(currentDoc);

    // Update visible brand label & PDF print headers without altering the HTML file
    applyBrandText(currentDoc);
    const pdoc = currentDoc.getElementById('pdoc');
    const brandObserver = pdoc
      ? new MutationObserver(() => applyBrandText(currentDoc))
      : null;
    if (pdoc && brandObserver) {
      brandObserver.observe(pdoc, { childList: true, subtree: true });
    }

    const isProfileElement = (target: EventTarget | null): 'trang-chu' | 'nhap-lieu' | null => {
      if (!(target instanceof Element)) return null;
      if (
        target.id === 'pn' ||
        target.id === 'pd' ||
        target.id === 'ps' ||
        target.id === 'pp'
      ) {
        return 'trang-chu';
      }
      if (target.hasAttribute('data-pf')) {
        return 'nhap-lieu';
      }
      return null;
    };

    const scheduleSave = (source: 'trang-chu' | 'nhap-lieu') => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        void submitProfile(currentDoc, source);
      }, 700);
    };

    const onInput = (e: Event) => {
      const src = isProfileElement(e.target);
      if (src) scheduleSave(src);
    };

    const onChange = (e: Event) => {
      const src = isProfileElement(e.target);
      if (src) {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        void submitProfile(currentDoc, src);
      }
    };

    const onFocusOut = (e: Event) => {
      const src = isProfileElement(e.target);
      if (src) {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        void submitProfile(currentDoc, src);
      }
    };

    const onClick = (e: Event) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest(`#${TUYEN_TAB_ID}`)) {
        // Prevent the embedded HTML's tab handler from calling go(undefined)
        e.preventDefault();
        e.stopPropagation();
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        void submitProfile(currentDoc, 'trang-chu');
        setShowCover(true);
        return;
      }
      if (target.closest('#bGo')) {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        void submitProfile(currentDoc, 'xem-ket-qua', true);
      } else if (target.closest('#tabs button')) {
        void submitProfile(currentDoc, 'trang-chu');
      }
    };

    // Delegate at document level so dynamically re-rendered inputs in Nhập liệu tab are always captured
    currentDoc.addEventListener('input', onInput, true);
    currentDoc.addEventListener('change', onChange, true);
    currentDoc.addEventListener('focusout', onFocusOut, true);
    currentDoc.addEventListener('click', onClick, true);

    cleanupRef.current = () => {
      brandObserver?.disconnect();
      currentDoc.removeEventListener('input', onInput, true);
      currentDoc.removeEventListener('change', onChange, true);
      currentDoc.removeEventListener('focusout', onFocusOut, true);
      currentDoc.removeEventListener('click', onClick, true);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [submitProfile]);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  const handleStart = () => {
    if (planningToken && planningHtml) {
      const doc = iframeRef.current?.contentDocument;
      if (doc) {
        doc.getElementById('cover')?.classList.add('off');
        applyBrandText(doc);
        ensureTuyenNguyenTab(doc);
      }
      setShowCover(false);
      return;
    }
    setLoginOpen(true);
  };

  const handleAuthenticated = async (token: string) => {
    const res = await fetch('/api/planning/content', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      let message = 'Không thể tải nội dung Hoạch định Tài chính.';
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/json')) {
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) message = data.error;
        } catch {
          // Keep generic message
        }
      }
      throw new Error(message);
    }
    if (res.headers.get('x-planning-content') !== '1') {
      throw new Error(
        'Máy chủ chưa trả về đúng nội dung Hoạch định Tài chính. Vui lòng mở đường link ứng dụng được xuất bản trực tiếp từ AI Studio.'
      );
    }
    const html = await res.text();
    planningTokenRef.current = token;
    setPlanningToken(token);
    setPlanningHtml(html);
    setLoginOpen(false);
    setShowCover(false);
  };

  const handleLogoutPlanning = async () => {
    const currentToken = planningTokenRef.current;
    const doc = iframeRef.current?.contentDocument;
    if (doc && currentToken) {
      await submitProfile(doc, 'trang-chu');
    }
    cleanupRef.current?.();
    if (currentToken) {
      try {
        await fetch('/api/planning/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentToken}` },
        });
      } catch {
        // Clear local state regardless of network hiccup
      }
    }
    planningTokenRef.current = null;
    lastSubmittedRef.current = '';
    setPlanningToken(null);
    setPlanningHtml(null);
    setShowCover(true);
  };

  // Also ensure the latest filled fields are sent right before the admin opens the Admin drawer
  const handleOpenAdmin = () => {
    const doc = iframeRef.current?.contentDocument;
    if (doc && planningTokenRef.current) {
      void submitProfile(doc, 'trang-chu');
    }
    setAdminOpen(true);
  };

  const isUnlocked = Boolean(planningToken && planningHtml);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#04170f]">
      {/* Exact unmodified HTML application is only fetched and mounted after login */}
      {isUnlocked && planningHtml && (
        <iframe
          ref={iframeRef}
          srcDoc={planningHtml}
          title="Hoạch định Tài chính Cá nhân"
          onLoad={attachIframeListeners}
          className="block h-full w-full border-0"
        />
      )}

      {/* Luxury cover screen featuring Tuyền Nguyễn */}
      <AnimatePresence>
        {showCover && (
          <CoverScreen
            visible={showCover}
            onStart={handleStart}
            isUnlocked={isUnlocked}
            onLogout={() => void handleLogoutPlanning()}
          />
        )}
      </AnimatePresence>

      {/* Login modal gating access to Hoạch định */}
      <AnimatePresence>
        {loginOpen && (
          <PlanningLoginModal
            open={loginOpen}
            onClose={() => setLoginOpen(false)}
            onAuthenticated={handleAuthenticated}
          />
        )}
      </AnimatePresence>

      {/* Discreet top-right controls outside the original HTML */}
      <div className="fixed top-4 right-4 z-40 flex items-center gap-2 print:hidden">
        {isUnlocked && !showCover && (
          <button
            type="button"
            onClick={() => void handleLogoutPlanning()}
            title="Đăng xuất khỏi phần Hoạch định"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#e6c780]/45 bg-[#051d14]/90 px-3 py-2 text-xs font-semibold text-[#f2e2b3] opacity-85 shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-[#082d1f] hover:opacity-100"
          >
            <LogOut className="h-3.5 w-3.5 text-[#e6c780]" />
            <span className="hidden sm:inline">Đăng xuất</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleOpenAdmin}
          title="Mở tab Admin quản lý thông tin khách hàng"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#e6c780]/60 bg-[#051d14]/90 px-3.5 py-2 text-xs font-bold text-[#f6e6b0] opacity-85 shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-[#082d1f] hover:opacity-100"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[#e6c780]" />
          Admin
        </button>
      </div>

      <AdminDrawer open={adminOpen} onClose={() => setAdminOpen(false)} />
    </div>
  );
}
