import React, { useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  Globe,
  Printer,
  Copy,
  Check,
  Archive,
  RotateCcw,
  FileText,
  ExternalLink,
  Zap,
  Database,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { recordAuditLog } from '../../lib/audit';
import { BLUEPRINT_LIMITS, clampString, generateDocId, todayIsoDate } from '../../lib/validation';
import {
  APP_BRAND_NAME,
  ASSET_STATUS_LABELS,
  DocumentType,
  INVENTORY_CATEGORY_LABELS,
  LOW_CURRENT_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
} from '../../types';
import { SectionHeader } from '../ui/SharedUI';

type RecipientTarget = string;
type MemoCategory =
  | 'fault_report'
  | 'supply_request'
  | 'low_current_referral'
  | 'network_fingerprint'
  | 'periodic_report'
  | 'handover_custody'
  | 'custom';

interface GroundingSource {
  title: string;
  uri: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  sources?: GroundingSource[];
  modelUsed?: string;
}

interface RecipientMeta {
  id: RecipientTarget;
  label: string;
  formalAddressee: string;
  approvalTitle: string;
}

const INFO_CENTER_RECIPIENT: RecipientMeta = {
  id: 'dairout_info_center',
  label: 'الإدارة الصحية بديروط – قسم مركز المعلومات',
  formalAddressee:
    'السيد الدكتور / مدير الإدارة الصحية بديروط\nعناية السادة / رئيس وأعضاء قسم مركز المعلومات بالإدارة الصحية بديروط',
  approvalTitle: 'تأشيرة واعتماد الإدارة الصحية بديروط / قسم مركز المعلومات',
};

const MEMO_CATEGORY_OPTIONS: Array<{ id: MemoCategory; label: string; defaultDocType: DocumentType }> = [
  { id: 'fault_report', label: 'مذكرة عرض عطل فني وطلب صيانة', defaultDocType: 'fault_memo' },
  { id: 'supply_request', label: 'مذكرة طلب احتياجات وأحبار وقطع غيار', defaultDocType: 'supply_request' },
  { id: 'low_current_referral', label: 'مذكرة إحالة أنظمة تيار خفيف / UPS لجهة مختصة', defaultDocType: 'inspection_report' },
  { id: 'network_fingerprint', label: 'مذكرة حالة الشبكة والإنترنت وأجهزة البصمة', defaultDocType: 'maintenance_report' },
  { id: 'periodic_report', label: 'مذكرة رفع تقرير دوري وإنجاز أعمال IT', defaultDocType: 'maintenance_report' },
  { id: 'handover_custody', label: 'مذكرة تسليم واستلام أو نقل عهدة أجهزة', defaultDocType: 'handover' },
  { id: 'custom', label: 'موضوع إداري / فني مخصص', defaultDocType: 'other' },
];

export function AiMemosView() {
  const { firebaseUser, userProfile, sites, selectedSite, canManageTech, isAdmin } = useAuth();
  const {
    assets,
    tickets,
    networkDevices,
    internetOutages,
    fingerprintDevices,
    lowCurrentSystems,
    upsUnits,
    inventoryItems,
    siteName,
  } = useData();

  const recipientOptions = useMemo<RecipientMeta[]>(() => {
    const activeSites = sites.filter((s) => s.isActive);
    const siteRecipients: RecipientMeta[] = activeSites.map((s) => {
      const id =
        s.id === 'abu_karim'
          ? 'abu_karim_director'
          : s.id === 'bawit'
          ? 'bawit_director'
          : `site_${s.id}`;
      return {
        id,
        label: `مدير ${s.nameAr}`,
        formalAddressee: `السيد الدكتور / مدير ${s.nameAr}`,
        approvalTitle: `اعتماد مدير ${s.nameAr}`,
      };
    });
    return [...siteRecipients, INFO_CENTER_RECIPIENT];
  }, [sites]);

  const defaultRecipient: RecipientTarget =
    selectedSite === 'abu_karim'
      ? 'abu_karim_director'
      : selectedSite === 'bawit'
      ? 'bawit_director'
      : selectedSite === 'all'
      ? 'dairout_info_center'
      : `site_${selectedSite}`;

  const [recipientType, setRecipientType] = useState<RecipientTarget>(defaultRecipient);
  const [memoCategory, setMemoCategory] = useState<MemoCategory>('fault_report');
  const [modelMode, setModelMode] = useState<'standard' | 'fast'>('standard');
  const [useSearchGrounding, setUseSearchGrounding] = useState(false);
  const [includeLiveContext, setIncludeLiveContext] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: 'مرحباً بك في مساعد صياغة المذكرات الرسمية. اختر الجهة المخاطبة (مدير الوحدة أو المركز أو الإدارة الصحية بديروط – قسم مركز المعلومات) واكتب طلبك أو استخدم الأزرار السريعة لصياغة مذكرة رسمية معتمدة من واقع البيانات الحالية.',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Printable official memo state
  const [memoRef, setMemoRef] = useState(`IT-${todayIsoDate().replace(/-/g, '')}-01`);
  const [memoDate, setMemoDate] = useState(todayIsoDate());
  const [memoSubject, setMemoSubject] = useState('مذكرة عرض فنية بشأن أعمال تكنولوجيا المعلومات والتيار الخفيف');
  const [memoBody, setMemoBody] = useState(
    'تحية طيبة وبعد،،\n\nبرجاء التكرم بالإحاطة أنه تم رصد الموقف الفني الموضح أدناه، ونرفع لسيادتكم هذه المذكرة للتفضل بالاطلاع والتوجيه باتخاذ اللازم.'
  );
  const [copied, setCopied] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveSuccess, setArchiveSuccess] = useState('');
  const [archiveSiteId, setArchiveSiteId] = useState(
    selectedSite !== 'all' ? selectedSite : sites.find((s) => s.isActive)?.id || 'abu_karim'
  );

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const recipientMeta = useMemo(
    () => recipientOptions.find((r) => r.id === recipientType) || INFO_CENTER_RECIPIENT,
    [recipientOptions, recipientType]
  );

  const liveContextSummary = useMemo(() => {
    if (!includeLiveContext) return '';
    const stoppedAssets = assets.filter(
      (a) => a.status === 'stopped' || a.status === 'needs_maintenance' || a.status === 'out_of_service'
    );
    const openTickets = tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed');
    const lowStock = inventoryItems.filter((i) => i.currentQuantity <= i.minThreshold);
    const ongoingOutages = internetOutages.filter((o) => o.status === 'ongoing');
    const netIssues = networkDevices.filter((n) => n.status !== 'operational');
    const fpIssues = fingerprintDevices.filter(
      (f) => f.connectionStatus !== 'connected' || f.syncStatus === 'failed'
    );
    const upsIssues = upsUnits.filter(
      (u) => u.operationalStatus !== 'operational' || u.batteryStatus !== 'healthy' || u.needsSpecialist
    );
    const lcNeeds = lowCurrentSystems.filter(
      (l) => Boolean(l.needsAndRequests) || l.operationalStatus !== 'operational'
    );

    const lines: string[] = [
      `النطاق الحالي: ${siteName(selectedSite)}`,
      `إجمالي الأصول المسجلة: ${assets.length} (متوقفة أو تحتاج صيانة: ${stoppedAssets.length})`,
    ];

    if (stoppedAssets.length > 0) {
      lines.push(
        'أبرز الأجهزة المتوقفة / المحتاجة صيانة: ' +
          stoppedAssets
            .slice(0, 6)
            .map((a) => `${a.assetCode} (${a.name} - ${ASSET_STATUS_LABELS[a.status]} - ${siteName(a.siteId)})`)
            .join('؛ ')
      );
    }
    if (openTickets.length > 0) {
      lines.push(
        `بلاغات الأعطال المفتوحة (${openTickets.length}): ` +
          openTickets
            .slice(0, 6)
            .map(
              (t) =>
                `${t.ticketNumber} [${TICKET_PRIORITY_LABELS[t.priority]}]: ${t.problemDescription.slice(0, 60)}`
            )
            .join('؛ ')
      );
    }
    if (lowStock.length > 0) {
      lines.push(
        `نواقص المخزون والأحبار (${lowStock.length}): ` +
          lowStock
            .slice(0, 6)
            .map(
              (i) =>
                `${i.name} [${INVENTORY_CATEGORY_LABELS[i.category]}]: الرصيد ${i.currentQuantity} ${i.unit} (الحد الأدنى ${i.minThreshold})`
            )
            .join('؛ ')
      );
    }
    if (ongoingOutages.length > 0 || netIssues.length > 0) {
      lines.push(
        `حالة الشبكة والإنترنت: انقطاعات جارية (${ongoingOutages.length})، أجهزة شبكة بها ملاحظات (${netIssues.length})`
      );
    }
    if (fpIssues.length > 0) {
      lines.push(
        `أجهزة البصمة التي تحتاج متابعة (${fpIssues.length}): ` +
          fpIssues.slice(0, 4).map((f) => `${f.deviceCode} (${f.name})`).join('؛ ')
      );
    }
    if (upsIssues.length > 0) {
      lines.push(
        `وحدات UPS التي تحتاج تدخل (${upsIssues.length}): ` +
          upsIssues.slice(0, 4).map((u) => `${u.upsCode} (${u.name})`).join('؛ ')
      );
    }
    if (lcNeeds.length > 0) {
      lines.push(
        `ملاحظات/احتياجات التيار الخفيف (${lcNeeds.length}): ` +
          lcNeeds
            .slice(0, 4)
            .map(
              (l) =>
                `${l.name} [${LOW_CURRENT_CATEGORY_LABELS[l.systemCategory]}]: ${
                  l.needsAndRequests || l.faultsSummary || 'يحتاج فحص'
                }`
            )
            .join('؛ ')
      );
    }
    return lines.join('\n');
  }, [
    includeLiveContext,
    assets,
    tickets,
    inventoryItems,
    internetOutages,
    networkDevices,
    fingerprintDevices,
    upsUnits,
    lowCurrentSystems,
    selectedSite,
    siteName,
  ]);

  const sendMessage = async (promptOverride?: string) => {
    const textToSend = (promptOverride ?? inputText).trim();
    if (!textToSend || loading || !firebaseUser) return;

    setErrorMsg('');
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: textToSend,
    };

    const historyToSend = [...messages.filter((m) => m.id !== 'welcome'), userMsg];
    setMessages((prev) => [...prev, userMsg]);
    if (!promptOverride) setInputText('');
    setLoading(true);

    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);

    try {
      const idToken = await firebaseUser.getIdToken();
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          messages: historyToSend.map((m) => ({ role: m.role, text: m.text })),
          recipientType,
          recipientLabel: recipientMeta.label,
          siteLabel: siteName(selectedSite),
          memoCategory,
          modelMode,
          useSearchGrounding,
          contextSummary: liveContextSummary,
          senderName: userProfile?.displayName || 'مسؤول تكنولوجيا المعلومات',
        }),
      });

      const data = (await resp.json()) as {
        reply?: string;
        sources?: GroundingSource[];
        modelUsed?: string;
        error?: string;
      };

      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'تعذر الحصول على رد من المساعد الذكي.');
      }

      const botMsg: ChatMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: data.reply,
        sources: data.sources || [],
        modelUsed: data.modelUsed,
      };
      setMessages((prev) => [...prev, botMsg]);

      // Extract optional subject line if generated, and populate memo preview smoothly
      applyReplyToMemo(data.reply);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setLoading(false);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    }
  };

  const applyReplyToMemo = (text: string) => {
    const lines = text.split('\n');
    const subjectLine = lines.find(
      (l) => l.trim().startsWith('الموضوع:') || l.trim().startsWith('الموضوع :')
    );
    if (subjectLine) {
      const cleanSubj = subjectLine.replace(/^الموضوع\s*:\s*/, '').replace(/\*\*/g, '').trim();
      if (cleanSubj) setMemoSubject(cleanSubj);
    } else {
      const catLabel = MEMO_CATEGORY_OPTIONS.find((c) => c.id === memoCategory)?.label;
      if (catLabel) setMemoSubject(catLabel);
    }
    setMemoBody(text.replace(/\*\*/g, '').trim());
  };

  const handleCopyMemo = async () => {
    const fullText = [
      'الإدارة الصحية بديروط',
      siteName(selectedSite),
      `التاريخ: ${memoDate} | المرجع: ${memoRef}`,
      '',
      recipientMeta.formalAddressee,
      `الموضوع: ${memoSubject}`,
      '',
      memoBody,
      '',
      `مقدمه لسيادتكم: ${userProfile?.displayName || 'مسؤول تكنولوجيا المعلومات'}`,
      recipientMeta.approvalTitle,
    ].join('\n');

    await navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleArchiveMemo = async () => {
    if (!userProfile || !canManageTech) return;
    setArchiving(true);
    setArchiveSuccess('');
    setErrorMsg('');

    const targetSite = selectedSite !== 'all' ? selectedSite : archiveSiteId;
    const docType =
      MEMO_CATEGORY_OPTIONS.find((c) => c.id === memoCategory)?.defaultDocType || 'fault_memo';
    const id = generateDocId('memo');

    try {
      await setDoc(doc(db, 'documents', id), {
        siteId: targetSite,
        title: clampString(`${memoSubject} (${memoRef})`, 160),
        docType,
        linkedEntityType: 'site',
        linkedEntityId: targetSite,
        linkedEntityCode: clampString(memoRef, 80),
        fileName: '',
        mimeType: '',
        fileDataUrl: '',
        externalUrl: '',
        notes: clampString(
          `موجه إلى: ${recipientMeta.label}\n${memoBody}`,
          BLUEPRINT_LIMITS.NOTES > 800 ? 800 : BLUEPRINT_LIMITS.NOTES
        ),
        uploadedBy: userProfile.uid,
        uploadedByName: clampString(userProfile.displayName, 120),
        createdAt: serverTimestamp(),
      });

      await recordAuditLog({
        userId: userProfile.uid,
        userName: userProfile.displayName,
        action: 'أرشفة مذكرة AI',
        module: 'صياغة المذكرات الرسمية',
        targetId: id,
        details: `${recipientMeta.label} - ${memoSubject}`,
        siteId: targetSite,
      });

      setArchiveSuccess('تم حفظ المذكرة في الأرشيف الإلكتروني بنجاح.');
      setTimeout(() => setArchiveSuccess(''), 3500);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `documents/${id}`);
    } finally {
      setArchiving(false);
    }
  };

  const handleResetChat = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'model',
        text: 'تم بدء محادثة جديدة. حدد الجهة المخاطبة وموضوع المذكرة وسأقوم بصياغتها وتعديلها معك خطوة بخطوة.',
      },
    ]);
    setErrorMsg('');
  };

  const quickPrompts = [
    'اكتب مذكرة رسمية كاملة بناءً على البيانات التشغيلية الحالية في المنظومة.',
    'صياغة مذكرة عاجلة لطلب أحبار وقطع الغيار الناقصة حالياً.',
    'اختصر الصياغة واجعلها أكثر رسمية ومناسبة للعرض المباشر.',
    'أضف توصية فنية بإحالة العطل إلى قسم مركز المعلومات بالإدارة الصحية بديروط.',
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="المساعد الذكي لصياغة المذكرات الرسمية (AI)"
        description="صياغة وتحرير المذكرات الرسمية الموجهة لمدير الوحدة أو المركز الصحي، أو الإدارة الصحية بديروط (قسم مركز المعلومات)"
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={handleCopyMemo}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'تم النسخ' : 'نسخ نص المذكرة'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
          </div>
        }
      />

      {/* Settings & Target Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 no-print">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1">الجهة المخاطبة بالمذكرة *</label>
            <select
              value={recipientType}
              onChange={(e) => setRecipientType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {recipientOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">تصنيف المذكرة</label>
            <select
              value={memoCategory}
              onChange={(e) => setMemoCategory(e.target.value as MemoCategory)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {MEMO_CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">نموذج الذكاء الاصطناعي</label>
            <select
              value={useSearchGrounding ? 'standard' : modelMode}
              disabled={useSearchGrounding}
              onChange={(e) => setModelMode(e.target.value as 'standard' | 'fast')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
            >
              <option value="standard">Gemini 4 Hydrogen (متكامل)</option>
              <option value="fast">Gemini 3.1 Flash Lite (سريع)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-100 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
            <input
              type="checkbox"
              checked={includeLiveContext}
              onChange={(e) => setIncludeLiveContext(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <Database className="w-3.5 h-3.5 text-teal-700" />
            <span>إرفاق ملخص حي من أعطال وأصول ومخزون الموقع</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
            <input
              type="checkbox"
              checked={useSearchGrounding}
              onChange={(e) => setUseSearchGrounding(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <Globe className="w-3.5 h-3.5 text-sky-700" />
            <span>تفعيل البحث المرجعي عبر Google (Search Grounding)</span>
          </label>
        </div>
      </div>

      {/* Main Split Workspace: Multi-turn Chat + Official Printable Memo */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Multi-turn Gemini Chat Thread */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl flex flex-col h-[680px] no-print overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-700" />
              <span className="text-sm font-bold text-slate-900">محادثة الصياغة الذكية</span>
            </div>
            <button
              type="button"
              onClick={handleResetChat}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 px-2 py-1 rounded hover:bg-slate-200/60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>محادثة جديدة</span>
            </button>
          </div>

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[92%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-900 border border-slate-200'
                  }`}
                >
                  {msg.text}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-slate-300/80 space-y-1">
                      <p className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                        <Globe className="w-3 h-3 text-sky-700" />
                        <span>مصادر البحث المرجعي (Google):</span>
                      </p>
                      <ul className="space-y-1">
                        {msg.sources.map((src) => (
                          <li key={src.uri}>
                            <a
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-teal-800 hover:underline break-all"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span>{src.title}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {msg.role === 'model' && msg.id !== 'welcome' && (
                  <div className="mt-1.5 flex items-center gap-3 text-[11px]">
                    <button
                      type="button"
                      onClick={() => applyReplyToMemo(msg.text)}
                      className="text-teal-700 hover:text-teal-900 font-semibold"
                    >
                      اعتماد في قالب المذكرة الرسمية
                    </button>
                    {msg.modelUsed && (
                      <span className="text-slate-400 font-mono">{msg.modelUsed}</span>
                    )}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-end flex-col">
                <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-teal-700 animate-pulse" />
                  <span>جارٍ صياغة المذكرة...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {errorMsg && (
            <div className="mx-4 mb-2 p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
              {errorMsg}
            </div>
          )}

          {/* Quick Prompt Suggestions */}
          <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/70 flex gap-2 overflow-x-auto">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(qp)}
                className="shrink-0 px-2.5 py-1 bg-white border border-slate-300 hover:border-teal-600 text-[11px] text-slate-700 rounded-lg transition-colors"
              >
                {qp}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 border-t border-slate-200 bg-white flex items-end gap-2"
          >
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="اكتب موضوع المذكرة أو التعديلات المطلوبة (مثال: اكتب مذكرة لمركز المعلومات بديروط بخصوص تعطل راوتر باويط وطلب بديل)..."
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <button
              type="submit"
              disabled={loading || !inputText.trim()}
              className="px-4 py-2.5 bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>إرسال</span>
            </button>
          </form>
        </div>

        {/* Printable Official Memo Sheet */}
        <div className="xl:col-span-6 space-y-4">
          {/* Editable Metadata Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">رقم المرجع / الصادر</label>
              <input
                type="text"
                value={memoRef}
                onChange={(e) => setMemoRef(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">التاريخ</label>
              <input
                type="date"
                value={memoDate}
                onChange={(e) => setMemoDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            {selectedSite === 'all' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">حفظ للأرشيف تبع وحدة</label>
                <select
                  value={archiveSiteId}
                  onChange={(e) => setArchiveSiteId(e.target.value)}
                  disabled={!isAdmin && userProfile?.assignedSite !== 'all'}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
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
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">عنوان / موضوع المذكرة</label>
              <input
                type="text"
                value={memoSubject}
                onChange={(e) => setMemoSubject(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            {canManageTech && (
              <div className="sm:col-span-3 flex items-center justify-between gap-3 pt-1">
                {archiveSuccess ? (
                  <span className="text-xs text-emerald-700 font-semibold">{archiveSuccess}</span>
                ) : (
                  <span className="text-[11px] text-slate-500">يمكنك تعديل النص مباشرة داخل الورقة الرسمية قبل الطباعة أو الأرشفة</span>
                )}
                <button
                  type="button"
                  disabled={archiving}
                  onClick={handleArchiveMemo}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 text-white text-xs font-semibold rounded-lg hover:bg-slate-900 disabled:opacity-50 shrink-0"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>{archiving ? 'جارٍ الحفظ...' : 'أرشفة في الأرشيف الإلكتروني'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Official Printable Document */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 print-container">
            <div className="border-b-2 border-slate-900 pb-4 flex items-start justify-between gap-4">
              <div className="space-y-1 text-xs">
                <p className="font-bold text-slate-900">مديرية الشئون الصحية — الإدارة الصحية بديروط</p>
                <p className="font-semibold text-teal-800">{siteName(selectedSite)}</p>
                <p className="text-slate-600 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>{APP_BRAND_NAME} · وحدة تكنولوجيا المعلومات والتيار الخفيف</span>
                </p>
              </div>
              <div className="text-xs text-slate-700 space-y-1 text-left">
                <div>
                  المرجع: <strong className="font-mono">{memoRef}</strong>
                </div>
                <div>
                  التاريخ: <strong className="font-mono">{memoDate}</strong>
                </div>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <div className="font-bold text-slate-900 whitespace-pre-line leading-relaxed">
                {recipientMeta.formalAddressee}
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-xs">
                <span className="font-bold text-slate-800">الموضوع: </span>
                <span className="text-slate-900 font-semibold">{memoSubject}</span>
              </div>
            </div>

            <div>
              <textarea
                rows={14}
                value={memoBody}
                onChange={(e) => setMemoBody(e.target.value)}
                className="w-full text-xs sm:text-sm text-slate-900 leading-7 bg-transparent border border-dashed border-slate-200 rounded-lg p-3 focus:outline-none focus:border-teal-600 print:border-none print:p-0 resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 border-t border-slate-300 text-xs">
              <div className="space-y-4">
                <p className="font-bold text-slate-900">مقدمه لسيادتكم / مسؤول تكنولوجيا المعلومات</p>
                <p className="text-slate-600">الاسم: {userProfile?.displayName}</p>
                <p className="text-slate-500">التوقيع: ...........................................</p>
              </div>
              <div className="space-y-4">
                <p className="font-bold text-slate-900">{recipientMeta.approvalTitle}</p>
                <p className="text-slate-600">التوجيه / القرار: ...................................</p>
                <p className="text-slate-500">التوقيع والختم: ...................................</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
