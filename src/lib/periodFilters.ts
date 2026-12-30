export type PeriodFilter = 'hoje' | '7d' | '15d' | 'mes';
export type ChartGranularity = 'dia' | 'semana' | 'mes';

export const PERIOD_FILTER_OPTIONS: Array<{ value: PeriodFilter; label: string }> = [
  { value: 'hoje', label: 'Hoje' },
  { value: '7d', label: 'Últimos 7 dias' },
  { value: '15d', label: 'Últimos 15 dias' },
  { value: 'mes', label: 'Ano / Mês' },
];

export const CHART_GRANULARITY_OPTIONS: Array<{
  value: ChartGranularity;
  label: string;
}> = [
  { value: 'dia', label: 'Dia da semana' },
  { value: 'semana', label: 'Semana do mês' },
  { value: 'mes', label: 'Mês do ano' },
];

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTH_LABELS = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function parseLocalIsoDate(isoDate: string): Date {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isDateInPeriod(
  isoDate: string,
  filter: PeriodFilter,
  yearMonth: string
): boolean {
  const dateOnly = isoDate.slice(0, 10);
  const today = todayIsoDate();

  if (filter === 'hoje') return dateOnly === today;

  if (filter === 'mes') {
    return dateOnly.slice(0, 7) === yearMonth;
  }

  const days = filter === '7d' ? 6 : 14;
  const start = parseLocalIsoDate(today);
  start.setDate(start.getDate() - days);
  const target = parseLocalIsoDate(dateOnly);
  const end = parseLocalIsoDate(today);
  return target >= start && target <= end;
}

export interface ChartBucket {
  key: string;
  label: string;
  value: number;
  count: number;
}

export function buildChartBuckets<T>(
  items: T[],
  getDate: (item: T) => string,
  getValue: (item: T) => number,
  granularity: ChartGranularity
): ChartBucket[] {
  if (granularity === 'dia') {
    const buckets: ChartBucket[] = WEEKDAY_LABELS.map((label, idx) => ({
      key: String(idx),
      label,
      value: 0,
      count: 0,
    }));
    for (const item of items) {
      const day = parseLocalIsoDate(getDate(item)).getDay();
      buckets[day].value += getValue(item);
      buckets[day].count += 1;
    }
    return buckets;
  }

  if (granularity === 'semana') {
    const buckets: ChartBucket[] = [1, 2, 3, 4, 5].map((week) => ({
      key: String(week),
      label: `Sem ${week}`,
      value: 0,
      count: 0,
    }));
    for (const item of items) {
      const dayOfMonth = parseLocalIsoDate(getDate(item)).getDate();
      const idx = Math.min(4, Math.floor((dayOfMonth - 1) / 7));
      buckets[idx].value += getValue(item);
      buckets[idx].count += 1;
    }
    return buckets;
  }

  const buckets: ChartBucket[] = MONTH_LABELS.map((label, idx) => ({
    key: String(idx),
    label,
    value: 0,
    count: 0,
  }));
  for (const item of items) {
    const month = parseLocalIsoDate(getDate(item)).getMonth();
    buckets[month].value += getValue(item);
    buckets[month].count += 1;
  }
  return buckets;
}
