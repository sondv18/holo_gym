// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn của HOLO Gym (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

/** Mọi ngày có thể có dữ liệu (phiếu thu, lượt check-in). */
const ALL = 'from=2000-01-01&to=2099-12-31';

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const [shop, plans, members, memberships, report, payments] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/shop')),
    safe(() => apiGet<unknown[]>('/plans')),
    has('member.view') ? safe(() => apiGet<unknown[]>('/members')) : undefined,
    has('member.view') ? safe(() => apiGet<unknown[]>('/memberships')) : undefined,
    has('report.view') ? safe(() => apiGet<{ checkins?: { total: number } }>(`/reports?${ALL}`)) : undefined,
    has('fee.view') ? safe(() => apiGet<{ kind?: string; status: string }[]>(`/fees/payments?${ALL}`)) : undefined,
  ]);
  return {
    gymInfo: shop ? !!(shop.phone?.trim() || shop.address?.trim()) : undefined,
    hasPlan: Array.isArray(plans) ? plans.length > 0 : undefined,
    hasMember: Array.isArray(members) ? members.length > 0 : undefined,
    hasMembership: Array.isArray(memberships) ? memberships.length > 0 : undefined,
    hasCheckin: report?.checkins ? report.checkins.total > 0 : undefined,
    hasPayment: Array.isArray(payments) ? payments.some((p) => p.status === 'done' && p.kind !== 'refund') : undefined,
  };
}
