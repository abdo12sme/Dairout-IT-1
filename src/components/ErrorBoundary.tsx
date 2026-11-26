import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '', isQuotaError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'حدث خطأ غير متوقع';
    let parsedMsg = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        parsedMsg = parsed.error;
      }
    } catch {
      // plain string error
    }
    const isQuotaError = parsedMsg.toLowerCase().includes('quota exceeded');
    return {
      hasError: true,
      errorMessage: parsedMsg,
      isQuotaError,
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6" dir="rtl">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-3 text-red-700">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-bold">تنبيه النظام</h2>
            </div>
            {this.state.isQuotaError ? (
              <p className="text-sm text-slate-700 leading-relaxed">
                تم الوصول إلى الحد اليومي المجاني لقاعدة البيانات. يتم إعادة تعيين الحصة اليومية تلقائياً في اليوم التالي.
              </p>
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed">
                تعذر إتمام العملية بسبب خطأ في الاتصال أو الصلاحيات:
              </p>
            )}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs font-mono text-slate-600 break-words">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة تحميل المنظومة</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
