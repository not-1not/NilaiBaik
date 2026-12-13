import { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ThemeMode } from '../../hooks/useTheme';
import type { ClassBundle } from '../../types/nilai';
import { computeSubjectResultsForClass } from '../../utils/calculations';

interface SubjectChartPoint {
  id: string;
  name: string;
  shortName: string;
  avg: number;
  hasData: boolean;
  kktp: number;
  tuntasCount: number;
  remedialCount: number;
  scoredCount: number;
  minScore: number | null;
  maxScore: number | null;
}

function abbreviateSubjectName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 15) return trimmed;
  const words = trimmed.split(/\s+/);
  if (words.length >= 2) {
    const joined = words
      .map((w, idx) => {
        if (idx >= words.length - 1) return w;
        const lower = w.toLowerCase();
        if (lower === 'bahasa') return 'B.';
        if (lower === 'pendidikan') return 'Pend.';
        return w.length > 5 ? `${w.slice(0, 4)}.` : w;
      })
      .join(' ');
    if (joined.length <= 16) return joined;
  }
  return `${trimmed.slice(0, 14)}…`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: SubjectChartPoint }>;
}

function SubjectChartTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="bg-white dark:bg-[#111A2E] border border-slate-200/90 dark:border-slate-700 rounded-xl shadow-lg px-3.5 py-2.5 text-xs space-y-1">
      <div className="font-bold text-slate-900 dark:text-slate-100">{point.name}</div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">Rata-rata Kelas</span>
        <span
          className={`font-mono font-bold ${
            !point.hasData
              ? 'text-slate-400 dark:text-slate-500'
              : point.avg >= point.kktp
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-amber-700 dark:text-amber-300'
          }`}
        >
          {point.hasData ? point.avg.toFixed(1) : 'Belum ada nilai'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">Ambang KKTP</span>
        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{point.kktp}</span>
      </div>
      {point.hasData && (
        <>
          <div className="flex items-center justify-between gap-4 tabular-nums">
            <span className="text-slate-500 dark:text-slate-400">Rentang Nilai</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {point.minScore ?? '–'} – {point.maxScore ?? '–'}
            </span>
          </div>
          <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 tabular-nums">
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              {point.tuntasCount} Tuntas
            </span>
            <span className="text-amber-700 dark:text-amber-300 font-semibold">
              {point.remedialCount} Remedial
            </span>
          </div>
        </>
      )}
    </div>
  );
}

interface SubjectAverageChartProps {
  activeClass: ClassBundle;
  height?: number;
  theme?: ThemeMode;
}

export function SubjectAverageChart({
  activeClass,
  height = 250,
  theme = 'light',
}: SubjectAverageChartProps) {
  const isDark = theme === 'dark';
  const data = useMemo<SubjectChartPoint[]>(() => {
    const { students, subjects, scores, meta } = activeClass;
    return subjects.map((subj) => {
      const computed = computeSubjectResultsForClass(
        students,
        subj,
        scores[subj.id],
        meta.gradingConfig
      );
      const valid = Object.values(computed)
        .map((r) => r.finalScore)
        .filter((v): v is number => v !== null);
      const avg =
        valid.length > 0
          ? Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1))
          : 0;
      const tuntasCount = Object.values(computed).filter(
        (r) => r.tuntas === true
      ).length;
      const remedialCount = Object.values(computed).filter(
        (r) => r.tuntas === false
      ).length;

      return {
        id: subj.id,
        name: subj.name,
        shortName: abbreviateSubjectName(subj.name),
        avg,
        hasData: valid.length > 0,
        kktp: subj.kktp,
        tuntasCount,
        remedialCount,
        scoredCount: valid.length,
        minScore: valid.length > 0 ? Math.min(...valid) : null,
        maxScore: valid.length > 0 ? Math.max(...valid) : null,
      };
    });
  }, [activeClass]);

  if (data.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        Belum ada mata pelajaran untuk ditampilkan pada grafik.
      </div>
    );
  }

  return (
    <div
      className="w-full"
      style={{ height }}
      data-testid="recharts-subject-distribution"
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 12, right: 12, left: -16, bottom: 6 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={isDark ? '#1E293B' : '#E2E8F0'}
            vertical={false}
          />
          <XAxis
            dataKey="shortName"
            tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#475569' }}
            axisLine={{ stroke: isDark ? '#1E293B' : '#E2E8F0' }}
            tickLine={false}
            interval={0}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={<SubjectChartTooltip />}
            cursor={{ fill: isDark ? 'rgba(30, 58, 138, 0.25)' : 'rgba(239, 246, 255, 0.5)' }}
          />
          <Legend
            wrapperStyle={{
              fontSize: '12px',
              paddingTop: '8px',
              color: isDark ? '#CBD5E1' : '#475569',
            }}
          />
          <Bar
            dataKey="avg"
            name="Rata-rata Kelas"
            fill="#2563EB"
            radius={[10, 10, 10, 10]}
            maxBarSize={38}
            background={{ fill: isDark ? '#172554' : '#EFF6FF', radius: 10 }}
            isAnimationActive={false}
          >
            {data.map((entry) => (
              <Cell
                key={entry.id}
                fill={
                  !entry.hasData
                    ? isDark
                      ? '#334155'
                      : '#CBD5E1'
                    : entry.avg >= entry.kktp
                    ? '#2563EB'
                    : '#D97706'
                }
              />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="kktp"
            name="Batas KKTP"
            stroke={isDark ? '#CBD5E1' : '#0F172A'}
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={{ r: 3.5, fill: isDark ? '#CBD5E1' : '#0F172A' }}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
