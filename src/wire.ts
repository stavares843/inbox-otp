// cy.task sends JSON, so patterns and dates travel as tagged objects.
export interface WirePattern {
  $regexp: string;
  flags: string;
}

const PATTERN_KEYS = ['subject', 'match', 'pattern'] as const;

export function toWire(options: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = { ...options };
  for (const key of PATTERN_KEYS) {
    const v = out[key];
    if (v instanceof RegExp) out[key] = { $regexp: v.source, flags: v.flags } satisfies WirePattern;
    else if (typeof v === 'function') throw new TypeError(`inbox-otp: ${key} cannot be a function in Cypress; use a string or RegExp`);
  }
  if (typeof out['filter'] === 'function') throw new TypeError('inbox-otp: filter cannot be used in Cypress');
  if (out['since'] instanceof Date) out['since'] = out['since'].toISOString();
  return out;
}

export function fromWire(options: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = { ...options };
  for (const key of PATTERN_KEYS) {
    const v = out[key] as WirePattern | undefined;
    if (v && typeof v === 'object' && typeof v.$regexp === 'string') out[key] = new RegExp(v.$regexp, v.flags);
  }
  return out;
}
