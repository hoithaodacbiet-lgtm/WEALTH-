import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AdminDrawer } from './components/AdminDrawer';

const ORIGINAL_HTML_URL = '/assets/aistudio/Hoach_dinh_tai_chinh_6611add4.html';
const VISITOR_SESSION_KEY = 'km_visitor_sid';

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

export default function App() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const lastSubmittedRef = useRef<string>('');
  const cleanupRef = useRef<(() => void) | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);

  const submitProfile = useCallback(
    async (doc: Document, source: 'trang-chu' | 'nhap-lieu' | 'xem-ket-qua', force = false) => {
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
        await fetch('/api/leads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: getOrCreateSessionId(),
            ...profile,
            source,
          }),
          keepalive: true,
        });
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

  // Also ensure the latest filled fields are sent right before the admin opens the Admin drawer
  const handleOpenAdmin = () => {
    const doc = iframeRef.current?.contentDocument;
    if (doc) {
      void submitProfile(doc, 'trang-chu');
    }
    setAdminOpen(true);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#04170f]">
      {/* Exact unmodified HTML application embedded full-screen */}
      <iframe
        ref={iframeRef}
        src={ORIGINAL_HTML_URL}
        title="Hoạch định Tài chính Cá nhân"
        onLoad={attachIframeListeners}
        className="block h-full w-full border-0"
      />

      {/* Discreet Admin tab trigger outside the original HTML */}
      <button
        type="button"
        onClick={handleOpenAdmin}
        title="Mở tab Admin quản lý thông tin khách hàng"
        className="fixed bottom-4 right-4 z-40 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#e6c780]/60 bg-[#051d14]/90 px-3.5 py-2 text-xs font-bold text-[#f6e6b0] opacity-85 shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-[#082d1f] hover:opacity-100 print:hidden"
      >
        <ShieldCheck className="h-3.5 w-3.5 text-[#e6c780]" />
        Admin
      </button>

      <AdminDrawer open={adminOpen} onClose={() => setAdminOpen(false)} />
    </div>
  );
}
