// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { commissionOf, countWords, daysBetween, endDayOf, normalizeSearch, overlaps, permissionsOf, planDates, remainingValue, roleCan, translate, weekdayOf } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Lớp yoga buổi sáng')).toBe(4);
  });

  it('quyền theo vai trò (đặc tả mục 11)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'fee.refund')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('frontdesk', 'membership.sell')).toBe(true);
    expect(roleCan('frontdesk', 'membership.cancel')).toBe(false);
    expect(roleCan('frontdesk', 'checkin.void')).toBe(false);
    expect(roleCan('cashier', 'checkin')).toBe(true);
    expect(roleCan('cashier', 'class.mark')).toBe(false);
    expect(permissionsOf('trainer')).toEqual(['schedule.view', 'class.mark', 'pt.confirm']);
  });

  it('BR-02 hạn gói = ngày kích hoạt + số ngày − 1', () => {
    expect(endDayOf('2026-12-15', 30)).toBe('2027-01-13');
    expect(daysBetween('2026-12-15', '2027-01-13')).toBe(29);
  });

  it('BR-16 sinh lịch theo mẫu tuần đến ngày kết thúc, bỏ ngày lễ; giờ chạm mép không trùng', () => {
    // 2026-12-14 là thứ Hai
    expect(weekdayOf('2026-12-14')).toBe(1);
    const d = planDates('2026-12-14', '2026-12-28', [{ weekday: 3, start: '18:00' }, { weekday: 1, start: '18:00' }], 60, ['2026-12-16']);
    expect(d.map((x) => x.day)).toEqual(['2026-12-14', '2026-12-21', '2026-12-23', '2026-12-28']);
    expect(d[0]).toMatchObject({ startMin: 1080, endMin: 1140 });
    expect(overlaps(480, 570, 540, 600)).toBe(true);
    expect(overlaps(480, 570, 570, 660)).toBe(false);
  });

  it('BR-13 giá trị còn lại theo ngày (gói thời hạn) và theo lượt (gói buổi, không vượt phần ngày)', () => {
    const base = { net: 3_000_000, startDay: '2026-12-01', endDay: '2026-12-30', today: '2026-12-16', visitsTotal: 0, visitsUsed: 0 };
    expect(remainingValue({ ...base, kind: 'time' })).toBe(1_500_000);
    expect(remainingValue({ ...base, kind: 'visits', visitsTotal: 10, visitsUsed: 8 })).toBe(600_000);
    expect(remainingValue({ ...base, kind: 'visits', visitsTotal: 10, visitsUsed: 0 })).toBe(1_500_000);
    expect(remainingValue({ ...base, kind: 'time', today: '2026-11-01' })).toBe(3_000_000);
  });

  it('BR-05 hoa hồng làm tròn đồng', () => {
    expect(commissionOf(1_234_567, 5)).toBe(61_728);
    expect(commissionOf(1_000_000, 2.5)).toBe(25_000);
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});
