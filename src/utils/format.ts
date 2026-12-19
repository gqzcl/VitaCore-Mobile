export function formatRelativeTime(iso?: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (diffSec < 60 && diffSec >= -30) return '刚刚';
  if (diffSec >= 60 && diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec >= 3600 && diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec >= 86400 && diffSec < 86400 * 14) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatShortDateTime(iso?: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function safePrettyJson(value: unknown, maxLen = 1200): string {
  if (value === undefined || value === null) return '';
  try {
    const str = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return str.length > maxLen ? `${str.slice(0, maxLen)}\n…` : str;
  } catch {
    return String(value);
  }
}

export function isolationLabel(policy?: string): string {
  switch (policy) {
    case 'work_isolated':
      return '工作隔离';
    case 'incognito':
      return '无痕隐私';
    case 'full':
      return '全量记忆';
    default:
      return policy || '默认';
  }
}

export function isolationTone(policy?: string): 'indigo' | 'violet' | 'green' | 'neutral' {
  switch (policy) {
    case 'work_isolated':
      return 'indigo';
    case 'incognito':
      return 'violet';
    case 'full':
      return 'green';
    default:
      return 'neutral';
  }
}

export function isUnauthorizedError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'kind' in err &&
      (err as { kind?: string }).kind === 'unauthorized'
  );
}
