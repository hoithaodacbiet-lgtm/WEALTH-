import { motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  GraduationCap,
  HeartHandshake,
  Lock,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from 'lucide-react';

interface CoverScreenProps {
  visible: boolean;
  onStart: () => void;
  isUnlocked?: boolean;
  onLogout?: () => void;
}

const WEALTH_PILLARS = [
  { label: 'Gia đình yêu thương', icon: HeartHandshake },
  { label: 'Dự phòng y tế', icon: Stethoscope },
  { label: 'Viện phí & bảo hiểm', icon: ShieldCheck },
  { label: 'Sức khoẻ bền vững', icon: Sparkles },
];

export function CoverScreen({ visible, onStart, isUnlocked = false, onLogout }: CoverScreenProps) {
  if (!visible) return null;

  return (
    <motion.div
      role="dialog"
      aria-label="Trang bìa WEALTH ANALYTICS - TUYEN NGUYEN"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className="fixed inset-0 z-30 overflow-y-auto bg-[radial-gradient(ellipse_at_72%_40%,rgba(230,199,128,0.14),transparent_48%),radial-gradient(ellipse_at_15%_10%,rgba(20,99,63,0.52),transparent_50%),radial-gradient(ellipse_at_50%_100%,#062519,#02100b_70%)] text-[#f4efe4] print:hidden"
    >
      {/* Subtle luxury inset frame */}
      <div className="pointer-events-none fixed inset-3 rounded-2xl border border-[#e6c780]/30 shadow-[inset_0_0_0_1px_rgba(230,199,128,0.08)] sm:inset-4" />

      <div className="relative mx-auto flex min-h-full w-full max-w-[1220px] items-center px-6 py-16 sm:px-10 lg:px-12 lg:py-10">
        <div className="grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Left Column: Brand, Headline, Motto, Wealth Pillars & CTA */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left"
          >
            {/* Kicker */}
            <div className="mb-4 flex items-center gap-3">
              <span className="h-px w-8 bg-gradient-to-r from-transparent to-[#e6c780]" />
              <p className="text-[11px] font-bold tracking-[0.28em] text-[#e6c780] sm:text-xs">
                WEALTH ANALYTICS - TUYEN NGUYEN
              </p>
              <span className="h-px w-8 bg-gradient-to-l from-transparent to-[#e6c780] lg:hidden" />
            </div>

            {/* Hero Title */}
            <h1 className="font-serif-luxury text-[26px] font-extrabold leading-[1.18] tracking-[-0.015em] text-white sm:text-[40px] lg:text-[38px] xl:text-[45px]">
              <span className="block whitespace-nowrap">Hoạch định Tài chính</span>
              <span className="gold-shimmer-text block whitespace-nowrap">
                Cá nhân &amp; Gia đình
              </span>
            </h1>

            <p className="mt-4 max-w-lg text-sm italic leading-relaxed text-[#cfe9dc]/95 sm:text-base">
              Bảo vệ người thân hôm nay, vững vàng tương lai mai sau
            </p>

            {/* Advisor Motto */}
            <blockquote className="mt-6 max-w-lg border-l-2 border-[#e6c780] bg-white/[0.03] px-4 py-3 text-left text-xs font-medium tracking-[0.04em] text-[#f2e2b3] sm:text-[13px]">
              “Hiểu tâm lý, vững tài chính — Giữ trọn giá trị, truyền đời an tâm”
            </blockquote>

            {/* 4 Original Wealth Pillars presented cleanly */}
            <div className="mt-6 grid w-full max-w-lg grid-cols-2 gap-x-5 gap-y-3 border-y border-[#e6c780]/20 py-4 text-left">
              {WEALTH_PILLARS.map(({ label, icon: Icon }) => (
                <div key={label} className="flex items-center gap-2.5 text-xs font-medium text-[#ddebe4] sm:text-[13px]">
                  <Icon className="h-4 w-4 shrink-0 text-[#e6c780]" strokeWidth={1.75} />
                  <span>{label}</span>
                </div>
              ))}
            </div>

            {/* CTA */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4 lg:justify-start">
              <button
                type="button"
                onClick={onStart}
                className="group inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-gradient-to-br from-[#fff2b8] via-[#d4a84b] to-[#b8893a] px-8 py-4 text-sm font-extrabold tracking-wide text-[#2b1e03] shadow-[0_14px_34px_rgba(0,0,0,0.55),0_0_0_4px_rgba(230,199,128,0.22)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(0,0,0,0.6),0_0_0_5px_rgba(230,199,128,0.34)] active:translate-y-0 sm:text-base"
              >
                {!isUnlocked && <Lock className="h-4 w-4 text-[#2b1e03]/85" />}
                <span>{isUnlocked ? 'Tiếp tục hoạch định' : 'Bắt đầu hoạch định'}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>

              {isUnlocked && onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#e6c780]/40 bg-black/25 px-4 py-3 text-xs font-semibold text-[#f2e2b3] transition hover:border-[#e6c780] hover:bg-[#e6c780]/15"
                >
                  <LogOut className="h-3.5 w-3.5 text-[#e6c780]" />
                  <span>Đăng xuất</span>
                </button>
              )}
            </div>
          </motion.div>

          {/* Right Column: Luxury Executive Profile Card for Tuyền Nguyễn */}
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6"
          >
            <div className="relative overflow-hidden rounded-3xl border border-[#e6c780]/40 bg-gradient-to-br from-[#0d3325]/92 via-[#072017]/94 to-[#04120d]/96 shadow-[0_30px_70px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,242,184,0.22)] backdrop-blur-md">
              {/* Top gold accent bar */}
              <div className="h-[3px] w-full bg-gradient-to-r from-[#b8893a] via-[#fff2b8] to-[#b8893a]" />

              {/* Portrait + Identity Header */}
              <div className="grid sm:grid-cols-12">
                {/* Crisp Portrait Frame */}
                <div className="relative sm:col-span-5">
                  <div className="relative aspect-[4/4.3] w-full overflow-hidden bg-[#1a2621] sm:h-full sm:aspect-auto sm:min-h-[250px]">
                    <img
                      src="/assets/aistudio/image_01b488d2.png"
                      alt="Chuyên gia Tuyền Nguyễn"
                      className="h-full w-full object-cover object-top"
                    />
                    {/* Soft luxury blend overlay */}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#061d14] via-transparent to-transparent sm:bg-gradient-to-r sm:from-transparent sm:via-transparent sm:to-[#082218]/90" />
                    <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-[#e6c780]/25" />
                  </div>
                </div>

                {/* Name & Council Title */}
                <div className="flex flex-col justify-center px-6 pb-5 pt-2 sm:col-span-7 sm:py-6 sm:pl-5 sm:pr-6">
                  <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#e6c780]">
                    Chuyên gia hoạch định
                  </p>
                  <h2 className="font-serif-luxury mt-1 text-2xl font-extrabold tracking-wide text-white sm:text-[30px]">
                    TUYỀN NGUYỄN
                  </h2>
                  <div className="my-3 h-px w-14 bg-gradient-to-r from-[#e6c780] to-transparent" />
                  <p className="text-[13px] font-semibold leading-snug text-[#f6e6b0]">
                    Chuyên gia Hội đồng tư vấn đầu tư, pháp lý và tài chính
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#b7cbc1]">
                    Thuộc Viện Khoa học Quản trị Nhân lực và Ứng dụng Trí tuệ Nhân tạo (IHRAI)
                  </p>
                </div>
              </div>

              {/* Credentials Section */}
              <div className="space-y-3.5 border-t border-[#e6c780]/20 bg-black/20 px-6 py-5">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#e6c780]/35 bg-[#e6c780]/12 text-[#f6e6b0]">
                    <GraduationCap className="h-4 w-4" />
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#edf3ef]">
                    Tốt nghiệp Cử nhân ngành Tài chính Ngân hàng.
                  </p>
                </div>

                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#e6c780]/35 bg-[#e6c780]/12 text-[#f6e6b0]">
                    <Award className="h-4 w-4" />
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#dde9e3]">
                    <span className="font-semibold text-white">11 năm kinh nghiệm</span> trong lĩnh
                    vực tài chính ngân hàng, bảo hiểm và bất động sản đi kèm với các chứng chỉ
                    chuyên môn <span className="text-[#f6e6b0]">VFCA, CFP Level 1 Việt Nam, MFA Hoa Kỳ</span>,
                    Chứng chỉ hành nghề Chứng khoán, BĐS, Hàng hóa, Bảo hiểm...
                  </p>
                </div>
              </div>

              {/* Contact Strip */}
              <div className="flex flex-col gap-2.5 border-t border-[#e6c780]/30 bg-gradient-to-r from-[#062d26] via-[#093d35] to-[#062d26] px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <a
                  href="tel:0931136935"
                  className="inline-flex items-center gap-2 text-xs font-bold tracking-wider text-white transition hover:text-[#f6e6b0]"
                >
                  <Phone className="h-3.5 w-3.5 text-[#e6c780]" />
                  <span>0931 136 935</span>
                </a>
                <span className="hidden h-3.5 w-px bg-[#e6c780]/35 sm:inline-block" />
                <a
                  href="mailto:TUYEN.NGUYEN2@FIDT.VN"
                  className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[#f2e2b3] transition hover:text-white"
                >
                  <Mail className="h-3.5 w-3.5 text-[#e6c780]" />
                  <span>TUYEN.NGUYEN2@FIDT.VN</span>
                </a>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
