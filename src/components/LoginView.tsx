import React, { useState } from 'react';
import {
  ShieldCheck,
  Building2,
  LogIn,
  UserCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { APP_BRAND_NAME, DEFAULT_SITES, SITE_TYPE_LABELS } from '../types';

function translateAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('auth/invalid-credential') ||
    raw.includes('auth/wrong-password') ||
    raw.includes('auth/user-not-found')
  ) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (raw.includes('auth/invalid-email')) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  if (raw.includes('auth/user-disabled')) {
    return 'تم تعطيل هذا الحساب من قِبل مدير النظام.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'تم إيقاف المحاولات مؤقتاً لكثرة المحاولات الخاطئة. يرجى الانتظار والمحاولة مجدداً.';
  }
  if (raw.includes('auth/network-request-failed')) {
    return 'تعذر الاتصال بخدمة المصادقة. يرجى التحقق من اتصال الإنترنت.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور غير مفعّل في Firebase Console.';
  }
  return raw || 'تعذر إتمام تسجيل الدخول.';
}

export function LoginView() {
  const {
    firebaseUser,
    needsOnboarding,
    userProfile,
    loginWithEmail,
    resetPassword,
    logout,
    completeOnboarding,
    sites,
    connectionOk,
  } = useAuth();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Email/Password login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);

  // Onboarding state (for accounts created in Firebase Console on first login)
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [assignedSite, setAssignedSite] = useState('abu_karim');
  const [department, setDepartment] = useState('');
  const [phone, setPhone] = useState('');

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return;
    }
    setBusy(true);
    setError('');
    setInfoMsg('');
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('يرجى إدخال البريد الإلكتروني لإرسال رابط إعادة تعيين كلمة المرور.');
      return;
    }
    setBusy(true);
    setError('');
    setInfoMsg('');
    try {
      await resetPassword(email);
      setInfoMsg('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني بنجاح.');
      setResetMode(false);
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('يرجى إدخال الاسم الكامل.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await completeOnboarding({ displayName, assignedSite, department, phone });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ بيانات الحساب');
    } finally {
      setBusy(false);
    }
  };

  const availableSites = sites.length > 0 ? sites : DEFAULT_SITES;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 sm:p-6" dir="rtl">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* Right side: Institutional Identity */}
        <div className="lg:col-span-6 bg-slate-900 text-white p-8 sm:p-10 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2.5 text-teal-400">
              <ShieldCheck className="w-7 h-7" />
              <span className="text-sm font-semibold tracking-wide">الإدارة الصحية بديروط · منظومة متكاملة</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-white">
                {APP_BRAND_NAME}
                <span className="block text-teal-400 text-base sm:text-lg font-semibold mt-1.5">
                  منظومة إدارة تكنولوجيا المعلومات والتيار الخفيف للمنشآت الصحية
                </span>
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                منظومة مركزية تكاملية لإدارة الأصول والأعطال والشبكات وأنظمة التيار الخفيف وربط الوحدات والمراكز بمركز معلومات الإدارة الصحية بديروط.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-3">
              <p className="text-xs font-semibold text-slate-400">الوحدات والمراكز الصحية المرتبطة بالمنظومة</p>
              <div className="space-y-2.5 max-h-44 overflow-y-auto pl-1">
                {availableSites
                  .filter((s) => ('isActive' in s ? s.isActive : true))
                  .map((s) => (
                    <div key={s.id} className="flex items-center gap-3 text-sm text-slate-200">
                      <Building2 className="w-4 h-4 text-teal-400 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate">{s.nameAr}</span>
                        {'siteType' in s && s.siteType && (
                          <span className="block text-[11px] text-slate-400">
                            {SITE_TYPE_LABELS[s.siteType]}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono text-slate-400 shrink-0">{s.siteCode}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-slate-800 text-xs text-slate-400">
            هيكل صلاحيات متدرج: مدير النظام · مركز معلومات الإدارة · مسؤولو الوحدات
          </div>
        </div>

        {/* Left side: Email/Password Auth / Onboarding / Disabled Notice */}
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center">
          {!connectionOk && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              تعذر التحقق من اتصال قاعدة البيانات حالياً. يرجى التأكد من اتصال الإنترنت.
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              {infoMsg}
            </div>
          )}

          {!firebaseUser ? (
            resetMode ? (
              <form onSubmit={handlePasswordReset} className="space-y-5">
                <div>
                  <div className="flex items-center gap-2 text-teal-700">
                    <KeyRound className="w-5 h-5" />
                    <h2 className="text-xl font-bold text-slate-900">استعادة كلمة المرور</h2>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    أدخل البريد الإلكتروني المسجل ليتم إرسال رابط إعادة تعيين كلمة المرور.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">البريد الإلكتروني</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@domain.com"
                      className="w-full pr-9 pl-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(false);
                      setError('');
                    }}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    العودة لتسجيل الدخول
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                  >
                    {busy ? 'جارٍ الإرسال...' : 'إرسال رابط الاستعادة'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleEmailLogin} className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">تسجيل الدخول إلى المنظومة</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    أدخل البريد الإلكتروني وكلمة المرور المعتمدين من مدير النظام.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">البريد الإلكتروني</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      dir="ltr"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="user@dairout-it.org"
                      className="w-full pr-9 pl-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">كلمة المرور</label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setError('');
                        setInfoMsg('');
                      }}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      dir="ltr"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pr-9 pl-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2.5 px-5 py-3 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{busy ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}</span>
                </button>

                <div className="text-xs text-slate-500 leading-relaxed pt-3 border-t border-slate-100">
                  إنشاء حسابات المستخدمين وإدارة الصلاحيات متاحان لمدير النظام فقط. يتم توثيق جميع العمليات داخل سجل التدقيق (Audit Log).
                </div>
              </form>
            )
          ) : needsOnboarding ? (
            <form onSubmit={handleOnboardingSubmit} className="space-y-4">
              <div className="flex items-center gap-2 text-teal-700">
                <UserCheck className="w-5 h-5" />
                <h2 className="text-lg font-bold text-slate-900">استكمال بيانات الموظف</h2>
              </div>
              <p className="text-xs text-slate-500">
                يرجى تحديد اسمك والوحدة الصحية التابع لها. سيتم تفعيل حسابك وفق وحدة العمل المحددة ويمكن لمدير النظام ترقية الصلاحية أو تعديلها لاحقاً.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل *</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  placeholder="مثال: د. أحمد محمود"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الوحدة / المركز التابع له *</label>
                <select
                  value={assignedSite}
                  onChange={(e) => setAssignedSite(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 bg-white"
                >
                  {availableSites
                    .filter((s) => ('isActive' in s ? s.isActive : true))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nameAr}
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">القسم / العيادة</label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    placeholder="مثال: الاستقبال / الصيدلية"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 font-mono"
                    placeholder="01xxxxxxxxx"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={logout}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  تسجيل الخروج
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {busy ? 'جارٍ الحفظ...' : 'حفظ والدخول للنظام'}
                </button>
              </div>
            </form>
          ) : userProfile && !userProfile.isActive ? (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-red-700">الحساب موقوف حالياً</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                تم إيقاف صلاحية الدخول لهذا الحساب من قبل مدير النظام. يرجى التواصل مع الإدارة المركزية لتفعيل الحساب.
              </p>
              <button
                type="button"
                onClick={logout}
                className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg"
              >
                تسجيل الخروج
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
