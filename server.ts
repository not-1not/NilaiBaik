import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type, type Content } from '@google/genai';
import { isSqlConfigured } from './src/db/index.ts';
import {
  appendChatTurnForUid,
  clearChatMessagesForUid,
  deleteClassForUid,
  getChatMessagesForUid,
  getClassesForUid,
  getOrCreateUser,
  getRaporTemplateStoreForUid,
  upsertClassForUid,
  upsertRaporTemplateStoreForUid,
} from './src/db/workspace.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import type { ClassBundle, RaporTemplateStore } from './src/types/nilai.ts';
import { normalizeRaporTemplate } from './src/utils/raporTemplates.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi. Periksa panel Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'nilaibaik-api',
      sqlConfigured: isSqlConfigured,
    });
  });

  const requireSqlConfigured: express.RequestHandler = (_req, res, next) => {
    if (!isSqlConfigured) {
      res.status(503).json({
        error: 'Cloud SQL belum dikonfigurasi pada server.',
        code: 'SQL_NOT_CONFIGURED',
      });
      return;
    }
    next();
  };

  // --- Cloud SQL PostgreSQL Class & User Sync Routes ---

  app.get('/api/classes', requireSqlConfigured, requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const photoUrl = typeof req.user!.picture === 'string' ? req.user!.picture : '';

      const dbUser = await getOrCreateUser(uid, email, displayName, photoUrl);
      const classRows = await getClassesForUid(uid);

      res.json({
        user: {
          id: dbUser.id,
          uid: dbUser.uid,
          email: dbUser.email,
          displayName: dbUser.displayName,
        },
        classes: classRows,
      });
    } catch (error) {
      console.error('GET /api/classes error:', error);
      const message =
        error instanceof Error ? error.message : 'Gagal memuat data kelas.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/classes/sync', requireSqlConfigured, requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const photoUrl = typeof req.user!.picture === 'string' ? req.user!.picture : '';

      const body = req.body as {
        bundle?: ClassBundle;
        bundles?: ClassBundle[];
      };

      const list: ClassBundle[] = Array.isArray(body.bundles)
        ? body.bundles
        : body.bundle
        ? [body.bundle]
        : [];

      if (list.length === 0) {
        res.status(400).json({ error: 'Data kelas tidak ditemukan pada permintaan.' });
        return;
      }

      const dbUser = await getOrCreateUser(uid, email, displayName, photoUrl);
      for (const b of list) {
        if (!b?.meta?.id) continue;
        await upsertClassForUid(dbUser.id, b);
      }

      res.json({ ok: true, syncedCount: list.length });
    } catch (error) {
      console.error('POST /api/classes/sync error:', error);
      const message =
        error instanceof Error ? error.message : 'Gagal menyinkronkan data kelas.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/classes/:clientId', requireSqlConfigured, requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const clientId = String(req.params.clientId || '').trim();
      if (!clientId) {
        res.status(400).json({ error: 'ID kelas tidak valid.' });
        return;
      }
      await deleteClassForUid(uid, clientId);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/classes/:clientId error:', error);
      const message =
        error instanceof Error ? error.message : 'Gagal menghapus kelas.';
      res.status(500).json({ error: message });
    }
  });

  // --- Assistant Chat History (Cloud SQL) ---

  app.get('/api/assistant/history', requireSqlConfigured, requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const classId = String(req.query.classId || '').trim();
      if (!classId) {
        res.status(400).json({ error: 'Parameter classId wajib diisi.' });
        return;
      }
      const messages = await getChatMessagesForUid(uid, classId);
      res.json({ messages });
    } catch (error) {
      console.error('GET /api/assistant/history error:', error);
      res.status(500).json({ error: 'Gagal memuat riwayat percakapan.' });
    }
  });

  app.delete('/api/assistant/history', requireSqlConfigured, requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const classId = String(req.query.classId || '').trim();
      if (!classId) {
        res.status(400).json({ error: 'Parameter classId wajib diisi.' });
        return;
      }
      await clearChatMessagesForUid(uid, classId);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/assistant/history error:', error);
      res.status(500).json({ error: 'Gagal menghapus riwayat percakapan.' });
    }
  });

  // --- Cloud SQL Rapor Templates Sync ---

  app.get('/api/templates', requireSqlConfigured, requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const photoUrl = typeof req.user!.picture === 'string' ? req.user!.picture : '';

      await getOrCreateUser(uid, email, displayName, photoUrl);
      const store = await getRaporTemplateStoreForUid(uid);
      res.json({ store });
    } catch (error) {
      console.error('GET /api/templates error:', error);
      const message =
        error instanceof Error ? error.message : 'Gagal memuat template rapor.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/templates/sync', requireSqlConfigured, requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
      const photoUrl = typeof req.user!.picture === 'string' ? req.user!.picture : '';

      const body = req.body as { store?: RaporTemplateStore };
      if (!body.store) {
        res.status(400).json({ error: 'Data template rapor tidak ditemukan.' });
        return;
      }

      const sanitized: RaporTemplateStore = {
        activeTemplateId:
          typeof body.store.activeTemplateId === 'string' &&
          body.store.activeTemplateId.trim()
            ? body.store.activeTemplateId.trim()
            : 'builtin_km_resmi_2hal',
        customTemplates: Array.isArray(body.store.customTemplates)
          ? body.store.customTemplates.map((t) =>
              normalizeRaporTemplate(
                t as unknown as Record<string, unknown>,
                t.name || 'Template Rapor'
              )
            )
          : [],
      };

      const dbUser = await getOrCreateUser(uid, email, displayName, photoUrl);
      await upsertRaporTemplateStoreForUid(dbUser.id, sanitized);
      res.json({ ok: true, count: sanitized.customTemplates.length });
    } catch (error) {
      console.error('POST /api/templates/sync error:', error);
      const message =
        error instanceof Error ? error.message : 'Gagal menyinkronkan template rapor.';
      res.status(500).json({ error: message });
    }
  });

  // --- Gemini AI Multi-Turn Teacher Assistant ---

  app.post('/api/gemini/chat', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        message?: string;
        history?: { role: 'user' | 'model'; content: string }[];
        model?: string;
        classId?: string;
        classContext?: string;
      };

      const userMessage = (body.message ?? '').trim();
      if (!userMessage) {
        res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
        return;
      }

      const selectedModel =
        body.model && ALLOWED_GEMINI_MODELS.has(body.model)
          ? body.model
          : 'gemini-4-hydrogen';

      const systemInstruction =
        'Anda adalah Asisten Guru SD profesional bernama Asisten NILAIBAIK yang ahli dalam Kurikulum Merdeka Indonesia, penyusunan Tujuan Pembelajaran (TP), asesmen formatif/sumatif (NH, ASTS, ASAS), strategi remedial & pengayaan, deskripsi e-Rapor yang santun dan konstruktif, serta analisis hasil belajar.\n' +
        'Aturan jawaban:\n' +
        '- Gunakan bahasa Indonesia yang jelas, ramah, terstruktur, dan langsung dapat dipraktikkan oleh guru SD.\n' +
        '- Jika menyusun soal, rubrik, atau deskripsi e-Rapor, sesuaikan dengan Fase Kurikulum Merdeka (Fase A kelas 1-2, Fase B kelas 3-4, Fase C kelas 5-6).\n' +
        '- Jangan mengarang data siswa fiktif jika konteks kelas sudah diberikan; rujuk konteks kelas secara akurat.' +
        (body.classContext
          ? `\n\nKonteks Kelas Aktif Saat Ini:\n${body.classContext.slice(0, 3500)}`
          : '');

      const rawHistory = (Array.isArray(body.history) ? body.history : [])
        .slice(-16)
        .filter((h) => h && typeof h.content === 'string' && h.content.trim().length > 0)
        .map((h) => ({
          role: (h.role === 'model' ? 'model' : 'user') as 'user' | 'model',
          text: h.content.trim(),
        }));

      const mergedTurns: { role: 'user' | 'model'; text: string }[] = [];
      for (const item of rawHistory) {
        const last = mergedTurns[mergedTurns.length - 1];
        if (last && last.role === item.role) {
          last.text = `${last.text}\n\n${item.text}`;
        } else {
          mergedTurns.push({ role: item.role, text: item.text });
        }
      }
      while (mergedTurns.length > 0 && mergedTurns[0].role !== 'user') {
        mergedTurns.shift();
      }
      if (mergedTurns.length > 0 && mergedTurns[mergedTurns.length - 1].role === 'user') {
        mergedTurns.pop();
      }

      const historyContents: Content[] = mergedTurns.map((h) => ({
        role: h.role,
        parts: [{ text: h.text }],
      }));

      const ai = getGeminiClient();
      const chat = ai.chats.create({
        model: selectedModel,
        history: historyContents,
        config: {
          systemInstruction,
          ...(selectedModel === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const response = await chat.sendMessage({ message: userMessage });
      const replyText = (response.text ?? '').trim();

      if (!replyText) {
        res.status(502).json({ error: 'Asisten AI tidak mengembalikan jawaban.' });
        return;
      }

      // Persist turn to Cloud SQL if configured and user is authenticated
      if (isSqlConfigured && req.user && body.classId) {
        try {
          const dbUser = await getOrCreateUser(
            req.user.uid,
            req.user.email ?? '',
            typeof req.user.name === 'string' ? req.user.name : '',
            typeof req.user.picture === 'string' ? req.user.picture : ''
          );
          await appendChatTurnForUid(
            dbUser.id,
            body.classId,
            userMessage,
            replyText,
            selectedModel
          );
        } catch (persistErr) {
          console.warn('Non-fatal chat persist warning:', persistErr);
        }
      }

      res.json({
        reply: replyText,
        model: selectedModel,
      });
    } catch (error: unknown) {
      console.error('POST /api/gemini/chat error:', error);
      const msg =
        error instanceof Error ? error.message : 'Gagal menghubungi layanan AI.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/gemini/generate-tool', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        task?: 'kisi_soal' | 'homeroom_note' | 'erapor_polish';
        prompt?: string;
        fast?: boolean;
      };

      const prompt = (body.prompt ?? '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Prompt tidak boleh kosong.' });
        return;
      }

      const model = body.fast ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
      const ai = getGeminiClient();

      const systemInstruction =
        body.task === 'homeroom_note'
          ? 'Anda adalah wali kelas SD berpengalaman di Indonesia. Tulis satu paragraf catatan wali kelas yang hangat, memotivasi, spesifik, dan santun untuk rapor siswa Kurikulum Merdeka.'
          : body.task === 'erapor_polish'
          ? 'Anda ahli penulisan capaian kompetensi e-Rapor Kurikulum Merdeka SD. Susun kalimat deskripsi rapor yang ringkas, baku, positif pada capaian tertinggi, dan konstruktif pada aspek yang perlu pendampingan.'
          : 'Anda adalah Guru SD ahli Kurikulum Merdeka Indonesia. Susun draf naskah soal lengkap beserta kunci jawaban dan rubrik penskoran yang siap pakai untuk dicetak atau dibagikan.';

      const response = await ai.models.generateContent({
        model,
        contents: prompt.slice(0, 6000),
        config: {
          systemInstruction,
          ...(model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        res.status(502).json({ error: 'Layanan AI tidak mengembalikan hasil.' });
        return;
      }

      res.json({ text, model });
    } catch (error: unknown) {
      console.error('POST /api/gemini/generate-tool error:', error);
      const msg =
        error instanceof Error ? error.message : 'Gagal memproses permintaan AI.';
      res.status(500).json({ error: msg });
    }
  });

  // --- Gemini AI Batch Generation (1 Class e-Rapor Descriptions or Homeroom Notes) ---
  app.post('/api/gemini/batch-generate', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        task?: 'erapor_batch' | 'homeroom_batch';
        subjectName?: string;
        className?: string;
        phase?: string;
        items?: {
          studentId: string;
          studentName: string;
          context: string;
        }[];
      };

      const items = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
      if (items.length === 0) {
        res.status(400).json({ error: 'Daftar siswa untuk diproses AI masih kosong.' });
        return;
      }

      const task = body.task === 'homeroom_batch' ? 'homeroom_batch' : 'erapor_batch';
      const ai = getGeminiClient();

      const systemInstruction =
        task === 'homeroom_batch'
          ? 'Anda adalah wali kelas SD berpengalaman di Indonesia. Untuk setiap siswa dalam daftar JSON input, tulis 1 paragraf (2-3 kalimat) catatan wali kelas berbahasa Indonesia yang santun, spesifik menyebut karakter/kehadiran/capaian siswa, memotivasi, dan tidak mengulang-ulang frasa yang identik antarsiswa.'
          : `Anda ahli penulisan deskripsi capaian kompetensi e-Rapor Kurikulum Merdeka SD (${body.phase || 'SD'}) untuk mata pelajaran ${body.subjectName || 'Umum'}. Untuk setiap siswa dalam daftar input, susun 2 kalimat baku yang ringkas (maksimal 280 karakter): kalimat pertama memuji capaian tertinggi sesuai TP/nilai, kalimat kedua memberi saran penguatan konstruktif tanpa menyebut angka mentah bila tidak diminta.`;

      const payloadPrompt = JSON.stringify(
        items.map((it) => ({
          studentId: it.studentId,
          studentName: it.studentName,
          context: it.context.slice(0, 450),
        }))
      );

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Proses seluruh ${items.length} siswa berikut dan kembalikan teks hasil untuk setiap studentId:\n${payloadPrompt}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    studentId: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                  required: ['studentId', 'text'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Layanan AI batch tidak mengembalikan hasil.' });
        return;
      }

      let parsed: { items?: { studentId: string; text: string }[] };
      try {
        parsed = JSON.parse(rawText) as { items?: { studentId: string; text: string }[] };
      } catch {
        res.status(502).json({
          error: 'Format keluaran AI batch tidak valid. Silakan ulangi kembali.',
        });
        return;
      }

      const validItems = Array.isArray(parsed.items)
        ? parsed.items.filter(
            (x) =>
              x &&
              typeof x.studentId === 'string' &&
              typeof x.text === 'string' &&
              x.text.trim().length > 0
          )
        : [];

      if (validItems.length === 0) {
        res.status(502).json({ error: 'Tidak ada deskripsi siswa yang dihasilkan AI.' });
        return;
      }

      res.json({
        items: validItems,
        model: 'gemini-4-hydrogen',
      });
    } catch (error: unknown) {
      console.error('POST /api/gemini/batch-generate error:', error);
      const msg =
        error instanceof Error ? error.message : 'Gagal menjalankan AI batch 1 kelas.';
      res.status(500).json({ error: msg });
    }
  });

  // --- Gemini Multimodal OCR PDF / Image -> Rapor Template ---
  const ALLOWED_OCR_MIMES = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
  ]);

  app.post('/api/gemini/ocr-rapor-template', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        fileBase64?: string;
        mimeType?: string;
        fileName?: string;
      };

      const rawMime = (body.mimeType || '').toLowerCase().trim();
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!ALLOWED_OCR_MIMES.has(mimeType)) {
        res.status(400).json({
          error:
            'Format file tidak didukung. Gunakan file PDF (.pdf) atau gambar (.png, .jpg, .webp).',
        });
        return;
      }

      const rawBase64 = (body.fileBase64 || '')
        .replace(/^data:[^;]+;base64,/, '')
        .trim();

      if (!rawBase64) {
        res.status(400).json({ error: 'Konten file kosong.' });
        return;
      }

      // ~10 MB binary limit
      if (rawBase64.length > 14 * 1024 * 1024) {
        res.status(413).json({
          error: 'Ukuran file terlalu besar untuk OCR (maksimal 10 MB).',
        });
        return;
      }

      const fileName = (body.fileName || 'Rapor Import').trim();
      const baseTitleName = fileName.replace(/\.[^.]+$/, '') || 'Template OCR';
      const ai = getGeminiClient();

      const prompt =
        'Analisis dokumen rapor sekolah (PDF/gambar) ini secara menyeluruh menggunakan OCR visual dan struktur tata letaknya.\n' +
        'Ekstrak seluruh elemen desain/template rapor agar dapat dipakai mencetak nilai siswa di aplikasi NILAIBAIK:\n' +
        '1. Judul utama rapor (misal: "LAPORAN HASIL BELAJAR" atau judul lain di dokumen).\n' +
        '2. Apakah tata letaknya 2 halaman (twoPageLayout: true jika ada halaman 1 & halaman 2 atau tanda tangan berada di halaman berikutnya) dan apakah identitas murid diulang di halaman 2.\n' +
        '3. Label kolom identitas kiri dan kanan (misal: Nama Murid, NIS/NISN, Sekolah, Alamat, Kelas, Fase, Semester, Tahun Ajaran).\n' +
        '4. Nama subheader pengelompokan mata pelajaran (misal: "Mata Pelajaran Wajib", atau kosong jika tidak ada), penomoran mapel, serta daftar nama mata pelajaran yang terdeteksi.\n' +
        '5. Keberadaan dan judul bagian Kokurikuler / P5, contoh nama kegiatan kokurikuler yang tertera, bagian Ekstrakurikuler beserta itemnya (ubah nama siswa asli di keterangan menjadi placeholder {nama}), Ketidakhadiran, Catatan Wali Kelas, Keterangan Kenaikan Kelas (beserta teks prefix dan isi defaultnya), Tanggapan Orang Tua/Wali Murid.\n' +
        '6. Teks kota & tanggal tanda tangan (misal: "Wonogiri, 20 Juni 2026" jika tertera), label 3 kolom tanda tangan (kiri, tengah, kanan), dan footer nomor halaman.\n' +
        'Berikan ringkasan analisis singkat di ocrNotes dalam bahasa Indonesia.';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: rawBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          systemInstruction:
            'Anda adalah analis tata letak dokumen pendidikan Indonesia (e-Rapor / Kurikulum Merdeka). Kembalikan hasil ekstraksi template secara akurat dalam JSON sesuai skema tanpa teks tambahan di luar JSON.',
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: {
                type: Type.STRING,
                description: 'Nama template singkat yang deskriptif berdasarkan dokumen.',
              },
              description: {
                type: Type.STRING,
                description: 'Deskripsi ringkas struktur template yang terdeteksi.',
              },
              twoPageLayout: { type: Type.BOOLEAN },
              repeatHeaderOnPage2: { type: Type.BOOLEAN },
              documentTitle: { type: Type.STRING },
              showSchoolBanner: { type: Type.BOOLEAN },
              metadataLabels: {
                type: Type.OBJECT,
                properties: {
                  studentNameLabel: { type: Type.STRING },
                  nisNisnLabel: { type: Type.STRING },
                  schoolLabel: { type: Type.STRING },
                  addressLabel: { type: Type.STRING },
                  classLabel: { type: Type.STRING },
                  phaseLabel: { type: Type.STRING },
                  semesterLabel: { type: Type.STRING },
                  academicYearLabel: { type: Type.STRING },
                },
              },
              subjectGroupLabel: { type: Type.STRING },
              showSubjectNumbers: { type: Type.BOOLEAN },
              firstSubjectNumberOnly: { type: Type.BOOLEAN },
              showKktpSubtext: { type: Type.BOOLEAN },
              showKokurikuler: { type: Type.BOOLEAN },
              kokurikulerTitle: { type: Type.STRING },
              kokurikulerActivityName: { type: Type.STRING },
              showEkstrakurikuler: { type: Type.BOOLEAN },
              ekstrakurikulerTitle: { type: Type.STRING },
              ekstrakurikulerItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    description: { type: Type.STRING },
                  },
                },
              },
              showAttendance: { type: Type.BOOLEAN },
              attendanceTitle: { type: Type.STRING },
              showHomeroomNote: { type: Type.BOOLEAN },
              homeroomNoteTitle: { type: Type.STRING },
              showPromotionBanner: { type: Type.BOOLEAN },
              promotionPrefix: { type: Type.STRING },
              promotionTextOverride: { type: Type.STRING },
              showParentResponse: { type: Type.BOOLEAN },
              parentResponseTitle: { type: Type.STRING },
              cityDateText: { type: Type.STRING },
              signatureLeftLabel: { type: Type.STRING },
              signatureCenterLabel: { type: Type.STRING },
              signatureRightLabel: { type: Type.STRING },
              showPageFooter: { type: Type.BOOLEAN },
              detectedSubjectsSummary: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              ocrNotes: { type: Type.STRING },
            },
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Layanan OCR AI tidak mengembalikan struktur template.',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        res.status(502).json({
          error: 'Hasil OCR AI tidak berbentuk JSON yang valid. Coba ulangi lagi.',
        });
        return;
      }

      const template = normalizeRaporTemplate(
        {
          ...parsed,
          id: `ocr_${Date.now()}`,
          source: 'ocr',
          sourceFileName: fileName,
          updatedAt: new Date().toISOString(),
        },
        `Template OCR · ${baseTitleName}`
      );

      res.json({
        template,
        model: 'gemini-4-hydrogen',
      });
    } catch (error: unknown) {
      console.error('POST /api/gemini/ocr-rapor-template error:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Gagal menjalankan OCR template rapor PDF.';
      res.status(500).json({ error: msg });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api')) {
        next(err);
        return;
      }
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const type =
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        typeof (err as { type?: unknown }).type === 'string'
          ? (err as { type: string }).type
          : '';
      if (status === 413 || type === 'entity.too.large') {
        res.status(413).json({
          error: 'Ukuran file atau payload melebihi batas maksimal server (15 MB).',
        });
        return;
      }
      if (err instanceof SyntaxError && status === 400) {
        res.status(400).json({ error: 'Format JSON permintaan tidak valid.' });
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Terjadi kesalahan pada server API.';
      res.status(status >= 400 ? status : 500).json({ error: message });
    }
  );

  // --- Vite / Static Frontend Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`NILAIBAIK server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
