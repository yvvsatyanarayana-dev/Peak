import { BlockedItem } from '@/types/models';

export interface UrlMatchResult {
  matched: boolean;
  rule: BlockedItem | null;
  reason: string;
}

export function normalizeUrlForMatch(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '');
}

export function isValidRegexPattern(pattern: string): { ok: boolean; error?: string } {
  const clean = pattern.trim();
  if (!clean) return { ok: false, error: 'Pattern cannot be empty.' };
  if (clean.length > 180) return { ok: false, error: 'Pattern is too long (max 180 chars).' };
  // Reject obvious catastrophic backtracking (ReDoS) constructs
  if (/([+*?}]|\{\d+,?\d*\})\s*\)[+*?{]/.test(clean) || /\(\?[=!]/.test(clean)) {
    return { ok: false, error: 'Nested quantifiers are blocked for performance safety.' };
  }
  try {
    new RegExp(clean, 'i');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    };
  }
}

export function matchUrlRule(rawUrl: string, rule: BlockedItem): boolean {
  if (!rule.isEnabled || rule.isWhitelisted) return false;
  const full = normalizeUrlForMatch(rawUrl);
  if (!full) return false;
  const host = full.split('/')[0].split('?')[0];
  const pattern = rule.identifier.trim();
  if (!pattern) return false;

  switch (rule.type) {
    case 'website': {
      const target = normalizeUrlForMatch(pattern).split('/')[0];
      return host === target || host.endsWith(`.${target}`);
    }
    case 'keyword': {
      return full.includes(pattern.toLowerCase());
    }
    case 'url_path': {
      const target = normalizeUrlForMatch(pattern);
      return full.startsWith(target) || full.includes(target);
    }
    case 'regex': {
      try {
        const re = new RegExp(pattern, 'i');
        return re.test(full) || re.test(rawUrl.trim());
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

export function evaluateUrlAgainstRules(
  rawUrl: string,
  items: BlockedItem[]
): UrlMatchResult {
  const clean = rawUrl.trim();
  if (!clean) return { matched: false, rule: null, reason: 'Enter a URL to test live.' };

  const webRules = items.filter(
    (i) =>
      i.isEnabled &&
      !i.isWhitelisted &&
      (i.type === 'website' || i.type === 'keyword' || i.type === 'url_path' || i.type === 'regex')
  );

  for (const rule of webRules) {
    if (matchUrlRule(clean, rule)) {
      const typeLabel =
        rule.type === 'url_path'
          ? 'URL path'
          : rule.type === 'regex'
            ? 'Regex'
            : rule.type === 'keyword'
              ? 'Keyword'
              : 'Domain';
      return {
        matched: true,
        rule,
        reason: `Blocked by ${typeLabel}: ${rule.identifier}`,
      };
    }
  }

  return {
    matched: false,
    rule: null,
    reason: 'Allowed — no active rule matched this URL.',
  };
}
