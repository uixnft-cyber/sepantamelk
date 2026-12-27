import {
  Building2,
  HardHat,
  FolderKanban,
  Home,
  KeyRound,
  MessageSquare,
  Phone,
  PlusSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AuthUser } from '../types';

interface AppBottomNavProps {
  currentPath: string;
  authUser: AuthUser | null;
  onNavigate: (path: string) => void;
  onQuickAction?: (action: string) => void;
}

export function AppBottomNav({
  currentPath,
  authUser,
  onNavigate,
  onQuickAction,
}: AppBottomNavProps) {
  const isConsultantDashboard = currentPath === '/consultant' && authUser?.role === 'consultant';
  const isAdminDashboard = currentPath === '/admin' && authUser?.role === 'admin';

  if (isConsultantDashboard) {
    const items = [
      { key: 'all', label: 'همه فایل‌ها', icon: FolderKanban },
      { key: 'add', label: 'فایل جدید', icon: PlusSquare, accent: true },
      { key: 'approved', label: 'تاییدشده', icon: Building2 },
      { key: 'home', label: 'سایت اصلی', icon: Home },
    ];
    return (
      <nav
        aria-label="منوی سریع پنل مشاور"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white/95 backdrop-blur-sm border-t border-[#D9A441]/40 px-2 flex items-center justify-around"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (item.key === 'home') {
                  onNavigate('/');
                } else {
                  onQuickAction?.(item.key);
                }
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                item.accent ? 'text-[#009F9B]' : 'text-[#454545]/80 hover:text-[#007E7A]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-center leading-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    );
  }

  if (isAdminDashboard) {
    const items = [
      { key: 'properties', label: 'مدیریت فایل‌ها', icon: FolderKanban },
      { key: 'add', label: 'افزودن فایل', icon: PlusSquare, accent: true },
      { key: 'consultants', label: 'مشاوران', icon: Users },
      { key: 'inquiries', label: 'درخواست‌ها', icon: MessageSquare },
      { key: 'home', label: 'سایت', icon: ShieldCheck },
    ];
    return (
      <nav
        aria-label="منوی سریع پنل مدیر کل"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white/95 backdrop-blur-sm border-t border-[#D9A441]/40 px-1 flex items-center justify-around"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (item.key === 'home') {
                  onNavigate('/');
                } else {
                  onQuickAction?.(item.key);
                }
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                item.accent ? 'text-[#009F9B]' : 'text-[#454545]/80 hover:text-[#007E7A]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-center leading-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    );
  }

  const publicItems = [
    { path: '/', label: 'خانه', icon: Home },
    { path: '/sale', label: 'فروش', icon: Building2 },
    { path: '/rent', label: 'اجاره', icon: KeyRound },
    { path: '/partnership', label: 'مشارکت و ساخت', icon: HardHat },
    { path: '/contact', label: 'تماس', icon: Phone },
  ];

  return (
    <nav
      aria-label="نوار اپلیکیشنی پایین صفحه"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white/95 backdrop-blur-sm border-t border-[#D9A441]/40 px-2 flex items-center justify-around"
    >
      {publicItems.map((item) => {
        const Icon = item.icon;
        const active = currentPath === item.path || (currentPath === "/land" && item.path === "/partnership");
        return (
          <button
            key={item.path}
            type="button"
            onClick={() => onNavigate(item.path)}
            className={`flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors ${
              active ? 'text-[#009F9B]' : 'text-[#454545]/75 hover:text-[#007E7A]'
            }`}
          >
            <Icon className={`w-4 h-4 ${active ? 'text-[#009F9B]' : 'text-[#D9A441]'}`} />
            <span className="text-center leading-tight">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
