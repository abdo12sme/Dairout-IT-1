import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, type Content } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase projectId from firebase-applet-config.json for ID token verification
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const rawCfg = fs.readFileSync(cfgPath, 'utf8');
  const parsedCfg = JSON.parse(rawCfg) as { projectId?: string };
  firebaseProjectId = parsedCfg.projectId || '';
} catch {
  firebaseProjectId = '';
}

// Cache Google's Firebase securetoken public x509 certificates
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Failed to load auth certificates (${resp.status})`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function decodeBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !firebaseProjectId) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8')) as {
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (payload.iat && payload.iat > nowSec + 300) return null;
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigBuffer = decodeBase64Url(parts[2]);
    const validSig = verifier.verify(cert, sigBuffer);
    if (!validSig) return null;

    return {
      uid: payload.sub,
      email: payload.email || '',
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

interface AuthenticatedRequest extends Request {
  authUser?: VerifiedFirebaseUser;
}

async function requireFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول بحساب موثق لإتمام الطلب.' });
    return;
  }
  req.authUser = user;
  next();
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const RECIPIENT_INSTRUCTIONS: Record<string, string> = {
  abu_karim_director:
    'الجهة المخاطبة: السيد الدكتور / مدير مركز طب أسرة أبو كريم. يجب أن تكون المذكرة موجهة رسمياً لمدير المركز بصيغة إدارية حكومية مصرية مناسبة للوحدات والمراكز الصحية.',
  bawit_director:
    'الجهة المخاطبة: السيد الدكتور / مدير وحدة طب أسرة باويط. يجب أن تكون المذكرة موجهة رسمياً لمدير الوحدة بصيغة إدارية حكومية مصرية مناسبة لوحدات الرعاية الأساسية.',
  dairout_info_center:
    'الجهة المخاطبة: السيد الدكتور / مدير الإدارة الصحية بديروط — عناية السادة / قسم مركز المعلومات بالإدارة الصحية بديروط. يجب أن تراعي التسلسل الإداري من المنشأة الصحية (أبو كريم أو باويط) إلى الإدارة الصحية بديروط وقسم مركز المعلومات.',
};

const MEMO_CATEGORY_LABELS: Record<string, string> = {
  fault_report: 'مذكرة عرض عطل فني وطلب صيانة',
  supply_request: 'مذكرة طلب احتياجات ومستلزمات وأحبار',
  low_current_referral: 'مذكرة إحالة أنظمة تيار خفيف / UPS لجهة مختصة',
  network_fingerprint: 'مذكرة حالة الشبكة والإنترنت وأجهزة البصمة',
  periodic_report: 'مذكرة رفع تقرير دوري وإنجاز أعمال IT',
  handover_custody: 'مذكرة تسليم واستلام أو نقل عهدة أجهزة',
  custom: 'مذكرة رسمية مخصصة',
};

interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

interface GroundingSource {
  title: string;
  uri: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/chat', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'خدمة الذكاء الاصطناعي غير مهيأة حالياً. يرجى التحقق من GEMINI_API_KEY في Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      messages?: unknown;
      recipientType?: unknown;
      recipientLabel?: unknown;
      siteLabel?: unknown;
      memoCategory?: unknown;
      modelMode?: unknown;
      useSearchGrounding?: unknown;
      contextSummary?: unknown;
      senderName?: unknown;
    };

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'يجب إرسال رسالة واحدة على الأقل.' });
      return;
    }

    const sanitizedTurns: ChatTurnInput[] = body.messages
      .slice(-20)
      .filter(
        (m): m is { role: 'user' | 'model'; text: string } =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as { role?: unknown }).role === 'user' || (m as { role?: unknown }).role === 'model') &&
          typeof (m as { text?: unknown }).text === 'string' &&
          (m as { text: string }).text.trim().length > 0
      )
      .map((m) => ({
        role: m.role,
        text: m.text.trim().slice(0, 6000),
      }));

    if (sanitizedTurns.length === 0 || sanitizedTurns[sanitizedTurns.length - 1].role !== 'user') {
      res.status(400).json({ error: 'آخر رسالة في المحادثة يجب أن تكون من المستخدم.' });
      return;
    }

    const rawRecipientType =
      typeof body.recipientType === 'string' ? body.recipientType.trim().slice(0, 100) : 'dairout_info_center';
    const recipientLabel =
      typeof body.recipientLabel === 'string' ? body.recipientLabel.trim().slice(0, 140) : '';
    const recipientInstruction =
      rawRecipientType in RECIPIENT_INSTRUCTIONS
        ? RECIPIENT_INSTRUCTIONS[rawRecipientType]
        : recipientLabel
        ? `الجهة المخاطبة: السيد الدكتور / ${recipientLabel}. يجب أن تكون المذكرة موجهة رسمياً بصيغة إدارية حكومية مصرية مناسبة للوحدات والمراكز الصحية التابعة للإدارة الصحية بديروط.`
        : RECIPIENT_INSTRUCTIONS.dairout_info_center;
    const siteLabel =
      typeof body.siteLabel === 'string' && body.siteLabel.trim()
        ? body.siteLabel.trim().slice(0, 120)
        : 'جميع المنشآت والوحدات الصحية بديروط';
    const memoCategory =
      typeof body.memoCategory === 'string' && body.memoCategory in MEMO_CATEGORY_LABELS
        ? body.memoCategory
        : 'custom';
    const useSearchGrounding = Boolean(body.useSearchGrounding);
    const modelMode = body.modelMode === 'fast' && !useSearchGrounding ? 'fast' : 'standard';
    const modelName = modelMode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    const senderName =
      typeof body.senderName === 'string' && body.senderName.trim()
        ? body.senderName.trim().slice(0, 120)
        : 'مسؤول تكنولوجيا المعلومات';
    const contextSummary =
      typeof body.contextSummary === 'string' && body.contextSummary.trim()
        ? body.contextSummary.trim().slice(0, 3500)
        : '';

    const systemInstruction = [
      'أنت مستشار إداري وفني متخصص في صياغة المذكرات والخطابات الحكومية المصرية لقطاع الرعاية الصحية الأولية وتكنولوجيا المعلومات والتيار الخفيف.',
      'تعمل ضمن منظومة Dairout IT Team التابعة للإدارة الصحية بديروط – مديرية الشئون الصحية.',
      `المنشأة / النطاق الحالي: ${siteLabel}.`,
      `مقدم المذكرة: ${senderName} (مسؤول تكنولوجيا المعلومات).`,
      recipientInstruction,
      `تصنيف المذكرة المطلوب غالباً: ${MEMO_CATEGORY_LABELS[memoCategory]}.`,
      contextSummary
        ? `البيانات التشغيلية الفعلية الحالية من قاعدة البيانات (استخدمها بدقة عند الإشارة إلى الأكواد أو الأعداد أو الأعطال دون اختلاق بيانات غير موجودة):\n${contextSummary}`
        : 'لا تختلق أرقاماً أو أكواد أجهزة غير مذكورة؛ وإذا احتجت تفاصيل إضافية اترك موضعاً واضحاً مثل [يُذكر الرقم المسلسل] أو اسأل المستخدم.',
      'قواعد الصياغة عند كتابة مذكرة رسمية:',
      '1. ابدأ بالتحية الرسمية المناسبة للجهة المخاطبة (السيد الدكتور / ... تحية طيبة وبعد،،).',
      '2. اذكر الموضوع بوضوح وبأسلوب إداري مصري رصين ومباشر.',
      '3. نظّم العرض في نقاط واضحة (الوضع الراهن / الملاحظات الفنية / المطلوب أو التوصية).',
      '4. اختم بعبارة التفضل باتخاذ اللازم ورفع المذكرة للاعتماد.',
      '5. حافظ على الرد باللغة العربية الفصحى الإدارية السليمة.',
    ].join('\n');

    const latestMessage = sanitizedTurns[sanitizedTurns.length - 1].text;
    const priorHistory: Content[] = sanitizedTurns.slice(0, -1).map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    }));

    try {
      const chat = ai.chats.create({
        model: modelName,
        history: priorHistory,
        config: {
          systemInstruction,
          ...(useSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const response = await chat.sendMessage({ message: latestMessage });
      const reply = response.text?.trim() || 'لم يتم استلام نص من النموذج. يرجى المحاولة مرة أخرى.';

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seenUris = new Set<string>();
      const sources: GroundingSource[] = [];
      for (const chunk of rawChunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title || uri || 'مصدر مرجعي';
        if (uri && (uri.startsWith('https://') || uri.startsWith('http://')) && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({ title, uri });
        }
      }

      res.json({
        reply,
        sources,
        modelUsed: modelName,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      let userMessage = 'حدث خطأ أثناء الاتصال بخدمة الذكاء الاصطناعي.';
      let status = 500;
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
        status = 403;
        userMessage = 'تعذر التحقق من مفتاح Gemini API. يرجى مراجعة الإعدادات في Settings > Secrets.';
      } else if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        status = 429;
        userMessage = 'تم تجاوز حد الطلبات المؤقت لخدمة الذكاء الاصطناعي. يرجى الانتظار قليلاً والمحاولة مجدداً.';
      }
      res.status(status).json({ error: userMessage, detail: msg });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
