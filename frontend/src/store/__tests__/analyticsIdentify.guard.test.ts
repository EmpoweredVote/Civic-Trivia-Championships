import { describe, it, expect } from 'vitest';

// PostHog identify() must never receive the account id (ev-cto P10-02, decided
// 2026-12-04). Every call must pass the accounts API's analytics_id, an HMAC of
// the account id. This scans the app's own source for identify( calls whose
// argument does not name analytics_id / analyticsId. (Vite's glob, not node:fs:
// this package has no Node types.)

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

export function badIdentifyCalls(text: string): string[] {
  const bad: string[] = [];
  const call = /(?<!function\s)(?<![\w.$])identify\(\s*([^),]*)/g;
  for (const m of text.matchAll(call)) {
    if (m[1].trim() && !/analytics_?id/i.test(m[1])) bad.push(m[0]);
  }
  return bad;
}

describe('PostHog identify() never gets the account id', () => {
  it('catches a planted call with the account id (positive control)', () => {
    expect(badIdentifyCalls('if (user.id) identify(user.id);')).toHaveLength(1);
    expect(badIdentifyCalls('identify(userId)')).toHaveLength(1);
    expect(badIdentifyCalls('identify(session.accountId)')).toHaveLength(1);
    expect(badIdentifyCalls('identify(me.analytics_id)')).toHaveLength(0);
  });

  it('finds no such call in the app source', () => {
    const files = Object.entries(SOURCES);
    expect(files.length).toBeGreaterThan(50);
    const found = files.flatMap(([f, text]) => badIdentifyCalls(text).map((c) => `${f}: ${c}`));
    expect(found).toEqual([]);
  });

  it('still sees the identify call it is guarding', () => {
    const calls = Object.values(SOURCES).filter((text) => /(?<![\w.$])identify\(/.test(text));
    expect(calls.length).toBeGreaterThan(0);
  });
});
