import { readFileSync } from 'node:fs';
import type { UsageSettings } from '../src/types';

export interface AccountLimits {
  dailyTokenLimit: number;
  dailyMessageLimit: number;
}
export function accountLimits(username: string): AccountLimits {
  const users = JSON.parse(readFileSync('users', 'utf8'));
  const user = users.find((item: any) => item.username === username);
  if (!user) throw Error('Account not found');
  const limits = user.limits ?? {};
  const read = (field: string, fallback: number) => {
    const value = limits[field];
    if (value === undefined) return fallback;
    if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid account limits');
    return value;
  };
  return {
    dailyTokenLimit: read('dailyTokenLimit', 60000),
    dailyMessageLimit: read('dailyMessageLimit', 100)
  };
}
export function effectiveLimits(admin: AccountLimits, ...preferences: Array<Partial<UsageSettings> | undefined>): AccountLimits {
  const result = {...admin};
  for (const settings of preferences) {
    for (const field of ['dailyTokenLimit','dailyMessageLimit'] as const) {
      const value = settings?.[field];
      if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
        result[field] = Math.min(result[field], value);
      }
    }
  }
  return result;
}
