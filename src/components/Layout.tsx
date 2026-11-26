import React, { useState } from 'react';
import {
  LayoutDashboard,
  Monitor,
  Wrench,
  Network,
  Camera,
  Fingerprint,
  Zap,
  BatteryCharging,
  Package,
  CalendarCheck,
  FolderArchive,
  FileSpreadsheet,
  Users,
  Bell,
  LogOut,
  Menu,
  X,
  Building2,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { APP_BRAND_NAME, NavSectionId, ROLE_LABELS } from '../types';

interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.ElementType;
  visible: boolean;
}

export function Layout({
  activeSection,
  onSelectSection,
  children,
}: {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  children: React.ReactNode;
}) {
  const {
    userProfile,
    sites,
    selectedSite,
    setSelectedSite,
    canSwitchSites,
    isAdmin,
    isInfoCenter,
    isItOfficer,
    isSiteManager,
    canAccessCctv,
    logout,
  } = useAuth();
  const { alerts, siteName } = useData();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const isStaff = isAdmin || isInfoCenter || isItOfficer || isSiteManager;

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, visible: true },
    { id: 'assets', label: 'الأصول والأجهزة', icon: Monitor, visible: isStaff },
    { id: 'tickets', label: 'الأعطال والصيانة', icon: Wrench, visible: true },
    { id: 'network', label: 'الشبكات والإنترنت', icon: Network, visible: isStaff },
    { id: 'cctv', label: 'الكاميرات والمراقبة', icon: Camera, visible: canAccessCctv },
    { id: 'fingerprint', label: 'أجهزة البصمة', icon: Fingerprint, visible: isStaff },
    { id: 'low_current', label: 'التيار الخفيف', icon: Zap, visible: isStaff },
    { id: 'ups', label: 'أجهزة UPS', icon: BatteryCharging, visible: isStaff },
    { id: 'inventory', label: 'الأحبار وقطع الغيار', icon: Package, visible: isStaff },
    { id: 'preventive', label: 'الصيانة الوقائية', icon: CalendarCheck, visible: isStaff },
    { id: 'documents', label: 'الأرشيف والمستندات', icon: FolderArchive, visible: isStaff },
    { id: 'reports', label: 'التقارير الرسمية', icon: FileSpreadsheet, visible: isStaff },
    { id: 'ai_memos', label: 'صياغة المذكرات (AI)', icon: Sparkles, visible: isStaff },
    { id: 'admin', label: 'الصلاحيات والنسخ', icon: Users, visible: isAdmin },
  ];

  const todayFormatted = new Date().toLocaleDateString('ar-EG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const handleNavClick = (id: NavSectionId) => {
    onSelectSection(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col" dir="rtl">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 no-print">
        <div className="px-4 lg:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="فتح القائمة"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {APP_BRAND_NAME}
                </h1>
                <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
                  <span>{siteName(selectedSite)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="hidden sm:inline">{todayFormatted}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Site Selector */}
            {canSwitchSites ? (
              <div className="hidden md:flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5">
                <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
                <select
                  value={selectedSite}
                  onChange={(e) => setSelectedSite(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                  aria-label="اختيار الموقع"
                >
                  <option value="all">جميع المنشآت والوحدات</option>
                  {sites
                    .filter((s) => s.isActive)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nameAr}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg">
                <Building2 className="w-4 h-4 text-teal-700" />
                <span>{siteName(selectedSite)}</span>
              </div>
            )}

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="الإشعارات والتنبيهات"
              >
                <Bell className="w-5 h-5" />
                {alerts.length > 0 && (
                  <span className="absolute -top-0.5 -left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {alerts.length > 99 ? '99+' : alerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute left-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">التنبيهات النشطة ({alerts.length})</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      إغلاق
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {alerts.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        لا توجد تنبيهات عاجلة أو متأخرة حالياً.
                      </div>
                    ) : (
                      alerts.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            onSelectSection(a.section);
                            setNotifOpen(false);
                          }}
                          className="w-full text-right px-4 py-3 hover:bg-slate-50 transition-colors block"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-bold ${
                                a.severity === 'urgent' ? 'text-red-700' : 'text-amber-700'
                              }`}
                            >
                              {a.title}
                            </span>
                            <span className="text-[11px] text-slate-400">{siteName(a.siteId)}</span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{a.detail}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User summary */}
            <div className="hidden sm:flex flex-col items-end text-left pl-2 border-l border-slate-200">
              <span className="text-xs font-bold text-slate-900 truncate max-w-[140px]">
                {userProfile?.displayName}
              </span>
              <span className="text-[11px] text-slate-500">
                {userProfile ? ROLE_LABELS[userProfile.role] : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={logout}
              className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mobile site selector bar */}
        {canSwitchSites && (
          <div className="md:hidden px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">الموقع:</span>
            <select
              value={selectedSite}
              onChange={(e) => setSelectedSite(e.target.value)}
              className="flex-1 bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-semibold text-slate-800"
            >
              <option value="all">جميع المنشآت والوحدات</option>
              {sites
                .filter((s) => s.isActive)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameAr}
                  </option>
                ))}
            </select>
          </div>
        )}
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-l border-slate-200 shrink-0 no-print">
          <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
          </nav>
          <div className="p-4 border-t border-slate-200 text-[11px] text-slate-500">
            الإدارة الصحية بديروط · صلاحيات متعددة المستويات وعزل تام بين الوحدات
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex no-print">
            <div
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-72 max-w-[85vw] bg-white h-full shadow-xl flex flex-col z-50">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">القائمة الرئيسية</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
                {navItems
                  .filter((item) => item.visible)
                  .map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavClick(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                          active
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-x-hidden">
          <div className="max-w-7xl mx-auto space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
