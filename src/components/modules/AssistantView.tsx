import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bot,
  Check,
  Copy,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  authFetch,
  clearAssistantHistoryFromSQL,
  fetchAssistantHistoryFromSQL,
} from '../../services/firebase';
import {
  loadAssistantChatStore,
  saveAssistantChatStore,
} from '../../services/indexedDb';
import type { AssistantChatMessage, ClassBundle } from '../../types/nilai';
import {
  buildClassContextForAI,
  computeSubjectResultsForClass,
} from '../../utils/calculations';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface AssistantViewProps {
  activeClass: ClassBundle;
  user: User | null;
  sqlConfigured?: boolean;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const STARTER_PROMPTS = [
  'Analisis siswa yang perlu remedial di kelas ini dan buatkan rencana pendampingan 2 minggu.',
  'Buatkan 5 soal latihan HOTS beserta kunci jawaban sesuai TP yang belum tuntas.',
  'Bantu rangkai pesan singkat yang ramah untuk rapat paguyuban orang tua akhir semester.',
  'Berikan ide ice breaking 5 menit yang edukatif untuk siswa SD.',
];

export function AssistantView({
  activeClass,
  user,
  sqlConfigured = false,
  onNotify,
}: AssistantViewProps) {
  const [toolTab, setToolTab] = useState<'chat' | 'messages'>('chat');

  // Tool 0: Multi-turn Gemini AI Chat
  const [chatByClass, setChatByClass] = useState<
    Record<string, AssistantChatMessage[]>
  >({});
  const [chatsLoaded, setChatsLoaded] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [selectedModel, setSelectedModel] = useState<
    'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'
  >('gemini-4-hydrogen');
  const [includeClassContext, setIncludeClassContext] = useState(true);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [showClearChatConfirm, setShowClearChatConfirm] = useState(false);
  const [copiedChatId, setCopiedChatId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Tool 1: Parent Message Generator
  const [msgType, setMsgType] = useState<'remedial' | 'rapor' | 'ringkasan'>('remedial');
  const [targetStudentId, setTargetStudentId] = useState<string>(
    activeClass.students[0]?.id ?? ''
  );
  const [eventDate, setEventDate] = useState('Sabtu, 19 Desember 2026');
  const [eventTime, setEventTime] = useState('08.00 – 10.30 WIB');
  const [copiedMsg, setCopiedMsg] = useState(false);

  const classId = activeClass.meta.id;
  const chatMessages = chatByClass[classId] ?? [];

  useEffect(() => {
    setTargetStudentId((prev) =>
      activeClass.students.some((s) => s.id === prev)
        ? prev
        : activeClass.students[0]?.id ?? ''
    );
  }, [classId, activeClass.students]);

  // Hydrate assistant chats from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadAssistantChatStore();
      if (cancelled) return;
      setChatByClass((prev) => ({ ...saved, ...prev }));
      setChatsLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist local assistant chats to IndexedDB
  useEffect(() => {
    if (!chatsLoaded) return;
    void saveAssistantChatStore(chatByClass);
  }, [chatsLoaded, chatByClass]);

  // Load persisted Cloud SQL chat history when signed in and SQL is configured
  useEffect(() => {
    if (!user || !sqlConfigured) return;
    let cancelled = false;
    (async () => {
      try {
        const history = await fetchAssistantHistoryFromSQL(classId);
        if (!cancelled && history.length > 0) {
          setChatByClass((prev) => ({
            ...prev,
            [classId]: history,
          }));
        }
      } catch {
        // Silently keep local messages if offline
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, sqlConfigured, classId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length, isSendingChat]);

  const classContextString = useMemo(
    () => buildClassContextForAI(activeClass),
    [activeClass]
  );

  const handleSendChat = async (presetText?: string) => {
    const text = (presetText ?? chatInput).trim();
    if (!text || isSendingChat) return;

    const userMsg: AssistantChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const previousHistory = chatMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setChatByClass((prev) => ({
      ...prev,
      [classId]: [...(prev[classId] ?? []), userMsg],
    }));
    if (!presetText) setChatInput('');
    setIsSendingChat(true);

    try {
      const payload = {
        message: text,
        history: previousHistory,
        model: selectedModel,
        classId,
        classContext: includeClassContext ? classContextString : '',
      };

      const res = user
        ? await authFetch('/api/gemini/chat', {
            method: 'POST',
            body: JSON.stringify(payload),
          })
        : await fetch('/api/gemini/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

      const rawText = await res.text();
      let data: { reply?: string; model?: string; error?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as {
            reply?: string;
            model?: string;
            error?: string;
          };
        } catch {
          throw new Error(
            res.ok
              ? 'Respons server AI tidak valid.'
              : `Server mengembalikan status ${res.status}. Silakan coba lagi.`
          );
        }
      }

      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Asisten AI gagal merespons.');
      }

      const modelMsg: AssistantChatMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        content: data.reply,
        model: data.model ?? selectedModel,
        createdAt: new Date().toISOString(),
      };

      setChatByClass((prev) => ({
        ...prev,
        [classId]: [...(prev[classId] ?? []), modelMsg],
      }));
    } catch (err) {
      setChatByClass((prev) => ({
        ...prev,
        [classId]: (prev[classId] ?? []).filter((m) => m.id !== userMsg.id),
      }));
      if (!presetText) {
        setChatInput(text);
      }
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menghubungi Asisten AI.'
      );
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleConfirmClearChat = async () => {
    try {
      if (user && sqlConfigured) {
        await clearAssistantHistoryFromSQL(classId);
      }
      setChatByClass((prev) => ({ ...prev, [classId]: [] }));
      onNotify('info', 'Riwayat percakapan asisten telah dibersihkan.');
    } catch {
      onNotify('error', 'Gagal menghapus riwayat percakapan di database.');
    } finally {
      setShowClearChatConfirm(false);
    }
  };

  const selectedStudent =
    activeClass.students.find((s) => s.id === targetStudentId) ??
    activeClass.students[0] ??
    null;

  const studentOverallMap = useMemo(() => {
    const map: Record<
      string,
      { avg: number | null; remedialSubjects: { name: string; score: number; kktp: number }[] }
    > = {};
    const subjResults = activeClass.subjects.map((subj) => ({
      subj,
      res: computeSubjectResultsForClass(
        activeClass.students,
        subj,
        activeClass.scores[subj.id],
        activeClass.meta.gradingConfig
      ),
    }));

    for (const stu of activeClass.students) {
      let sum = 0;
      let count = 0;
      const remedialSubjects: { name: string; score: number; kktp: number }[] = [];
      for (const item of subjResults) {
        const r = item.res[stu.id];
        if (r && r.finalScore !== null) {
          sum += r.finalScore;
          count++;
          if (r.finalScore < item.subj.kktp) {
            remedialSubjects.push({
              name: item.subj.name,
              score: r.finalScore,
              kktp: item.subj.kktp,
            });
          }
        }
      }
      map[stu.id] = {
        avg: count > 0 ? sum / count : null,
        remedialSubjects,
      };
    }
    return map;
  }, [activeClass]);

  const generatedMessage = useMemo(() => {
    const { meta } = activeClass;
    const stuName = selectedStudent?.name ?? '[Nama Siswa]';
    const stuStat = selectedStudent ? studentOverallMap[selectedStudent.id] : undefined;

    if (msgType === 'remedial') {
      const remText =
        stuStat && stuStat.remedialSubjects.length > 0
          ? stuStat.remedialSubjects
              .map((r) => `- ${r.name} (Nilai: ${r.score}, KKTP: ${r.kktp})`)
              .join('\n')
          : '- Seluruh mata pelajaran sudah memenuhi KKTP (tidak ada jadwal remedial).';
      return (
        `Assalamu'alaikum Wr. Wb. / Selamat pagi Bapak/Ibu Wali Murid dari *${stuName}* (${meta.name}).\n\n` +
        `Kami dari Wali Kelas ${meta.name} ${meta.schoolIdentity.schoolName} menginformasikan hasil pemantauan belajar Ananda menjelang penutupan semester ${meta.schoolIdentity.semester}.\n\n` +
        `Berikut mata pelajaran yang memerlukan pendampingan/remedial:\n${remText}\n\n` +
        `Mohon dukungan Bapak/Ibu untuk mendampingi Ananda mengulang materi terkait di rumah sebelum jadwal perbaikan nilai dilaksanakan.\n\n` +
        `Terima kasih atas kerja samanya.\nHormat kami,\n${meta.classIdentity.teacherName}`
      );
    }

    if (msgType === 'rapor') {
      return (
        `Assalamu'alaikum Wr. Wb. / Selamat pagi Bapak/Ibu Orang Tua/Wali Murid Kelas ${meta.name} ${meta.schoolIdentity.schoolName}.\n\n` +
        `Dengan hormat, kami mengundang Bapak/Ibu untuk hadir pada kegiatan *Pembagian Laporan Hasil Belajar (Rapor) Semester ${
          meta.schoolIdentity.semester === '1' ? 'Ganjil' : 'Genap'
        } Tahun Pelajaran ${meta.schoolIdentity.academicYear}* yang akan dilaksanakan pada:\n\n` +
        `Hari/Tanggal : ${eventDate}\n` +
        `Waktu        : ${eventTime}\n` +
        `Tempat       : Ruang Kelas ${meta.name}\n\n` +
        `Kehadiran Bapak/Ibu sangat kami harapkan untuk bersama-sama mendiskusikan perkembangan belajar Ananda.\n\n` +
        `Terima kasih.\nWali Kelas ${meta.name},\n${meta.classIdentity.teacherName}`
      );
    }

    const avgLabel =
      stuStat?.avg !== null && stuStat?.avg !== undefined
        ? stuStat.avg.toFixed(1)
        : '-';
    return (
      `Yth. Bapak/Ibu Orang Tua/Wali dari *${stuName}* (${meta.name} - ${meta.schoolIdentity.schoolName}).\n\n` +
      `Berikut ringkasan perkembangan belajar Ananda pada Semester ${meta.schoolIdentity.semester} (${meta.schoolIdentity.academicYear}):\n` +
      `• Rata-rata Nilai Seluruh Mapel: *${avgLabel}*\n` +
      `• Catatan Karakter Menonjol: ${
        selectedStudent?.positiveTags.join(', ') || 'Mengikuti pembelajaran dengan baik'
      }\n` +
      `• Dimensi P5: ${selectedStudent?.p5Dimensions.join(', ') || '-'}\n\n` +
      `${
        selectedStudent?.homeroomNote
          ? `Catatan Wali Kelas:\n"${selectedStudent.homeroomNote}"\n\n`
          : ''
      }` +
      `Salam hangat,\n${meta.classIdentity.teacherName}`
    );
  }, [activeClass, msgType, selectedStudent, studentOverallMap, eventDate, eventTime]);

  return (
    <div className="space-y-6">
      {/* Tool Navigation */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-xl">
          <button
            type="button"
            onClick={() => setToolTab('chat')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              toolTab === 'chat'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Bot className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Asisten Chat AI Guru
          </button>
          <button
            type="button"
            onClick={() => setToolTab('messages')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
              toolTab === 'messages'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            Template Teks Wali Kelas
          </button>
        </div>
      </div>

      {/* Tool 0: Gemini AI Multi-Turn Teacher Chatbot */}
      {toolTab === 'chat' && (
        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col">
          {/* Chat Header Controls */}
          <div className="px-5 py-4 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Asisten Guru AI · {activeClass.meta.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Konsultasi strategi remedial, penyusunan TP, asesmen HOTS, hingga catatan rapor.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeClassContext}
                  onChange={(e) => setIncludeClassContext(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
                />
                Sertakan konteks nilai kelas
              </label>

              <select
                aria-label="Pilih mode kecerdasan asisten AI"
                value={selectedModel}
                onChange={(e) =>
                  setSelectedModel(
                    e.target.value as 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'
                  )
                }
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="gemini-4-hydrogen">Mode Cerdas (Standar)</option>
                <option value="gemini-3.5-flash-lite">Mode Cepat (Ringkas)</option>
              </select>

              {chatMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClearChatConfirm(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 hover:border-red-300 dark:hover:border-red-700 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Bersihkan
                </button>
              )}
            </div>
          </div>

          {/* Conversation Scroll Area */}
          <div className="p-5 space-y-4 min-h-[340px] max-h-[500px] overflow-y-auto bg-white dark:bg-[#111A2E]">
            {chatMessages.length === 0 ? (
              <div className="py-6 space-y-5">
                <div className="text-center max-w-lg mx-auto">
                  <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Mulai Diskusi dengan Asisten Mengajar
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Pilih salah satu topik cepat di bawah atau ketik pertanyaan Anda tentang{' '}
                    {activeClass.meta.name}.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-w-3xl mx-auto">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSendChat(prompt)}
                      className="text-left p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] hover:bg-blue-50/60 dark:hover:bg-blue-950/40 hover:border-blue-300 dark:hover:border-blue-700 text-xs text-slate-700 dark:text-slate-200 font-medium transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#0F172A] dark:bg-blue-600 text-white'
                        : 'bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                    {msg.role === 'model' && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Asisten NILAIBAIK</span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(msg.content);
                              setCopiedChatId(msg.id);
                              window.setTimeout(
                                () =>
                                  setCopiedChatId((p) => (p === msg.id ? null : p)),
                                1500
                              );
                            } catch {
                              onNotify('error', 'Gagal menyalin ke clipboard browser.');
                            }
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
                        >
                          {copiedChatId === msg.id ? (
                            <>
                              <Check className="w-3 h-3" /> Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Salin
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {isSendingChat && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3 bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Asisten AI sedang menyusun jawaban...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="p-4 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] flex items-end gap-2.5"
          >
            <textarea
              rows={2}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendChat();
                }
              }}
              placeholder="Tanyakan strategi remedial, buat soal HOTS, atau minta saran deskripsi e-Rapor..."
              aria-label="Tulis pesan untuk Asisten AI"
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || isSendingChat}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 shrink-0 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              Kirim
            </button>
          </form>
        </div>
      )}

      {/* Tool 1: Messages */}
      {toolTab === 'messages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4 self-start">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Pengaturan Pesan Orang Tua / Wali
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Jenis Template Pesan
              </label>
              <div className="space-y-2">
                {[
                  { id: 'remedial', label: 'Info Nilai Remedial / Pendampingan Belajar' },
                  { id: 'rapor', label: 'Undangan Pengambilan Rapor Semester' },
                  { id: 'ringkasan', label: 'Ringkasan Perkembangan Siswa' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMsgType(opt.id as 'remedial' | 'rapor' | 'ringkasan')}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-semibold transition-colors ${
                      msgType === opt.id
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-700 dark:border-blue-500 text-blue-900 dark:text-blue-200'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {msgType !== 'rapor' ? (
              <div>
                <label htmlFor="msg-student" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pilih Siswa
                </label>
                <select
                  id="msg-student"
                  value={selectedStudent?.id ?? ''}
                  onChange={(e) => setTargetStudentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {activeClass.students.length === 0 ? (
                    <option value="">Belum ada siswa</option>
                  ) : (
                    activeClass.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label htmlFor="msg-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Hari / Tanggal
                  </label>
                  <input
                    id="msg-date"
                    type="text"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="msg-time" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Waktu
                  </label>
                  <input
                    id="msg-time"
                    type="text"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Pratinjau Pesan Siap Kirim (WhatsApp / Surat)
              </h3>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(generatedMessage);
                    setCopiedMsg(true);
                    window.setTimeout(() => setCopiedMsg(false), 1800);
                    onNotify('success', 'Pesan berhasil disalin ke clipboard.');
                  } catch {
                    onNotify('error', 'Gagal menyalin ke clipboard browser.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                {copiedMsg ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin Pesan
                  </>
                )}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 dark:text-slate-200 bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 leading-relaxed">
              {generatedMessage}
            </pre>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={showClearChatConfirm}
        title="Bersihkan Riwayat Percakapan Asisten?"
        description="Seluruh riwayat percakapan asisten pada kelas aktif ini akan dihapus."
        confirmLabel="Ya, Bersihkan"
        onConfirm={handleConfirmClearChat}
        onCancel={() => setShowClearChatConfirm(false)}
      />
    </div>
  );
}
