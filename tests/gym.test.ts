// SPDX-License-Identifier: GPL-3.0-or-later
// Lõi phòng tập theo mã quy tắc BR trong docs/02-dac-ta.md.
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client, makeApp, setupOwner, type TestApp } from './helpers.ts';

let t: TestApp;
let owner: Client;
let clock = 0;
let branch = '';
const room: Record<string, string> = {};
const staff: Record<string, string> = {};
const plan: Record<string, string> = {};

/** Đặt "hôm nay" lúc `hh` giờ Việt Nam (mặc định 9h sáng). */
const setDay = (d: string, hh = 9) => {
  clock = Date.parse(`${d}T00:00:00Z`) + (hh - 7) * 3600_000;
};
const key = () => randomUUID();
const member = async (name: string, extra: Record<string, unknown> = {}) => owner.ok('POST', '/members', { name, phone: `09${Math.floor(Math.random() * 1e8)}`, ...extra });
const sell = (memberId: string, planId: string, extra: Record<string, unknown> = {}) => owner.req('POST', '/memberships', { clientKey: key(), memberId, planId, ...extra });
const checkin = (c: Client, memberId: string, extra: Record<string, unknown> = {}) => c.req('POST', '/checkins', { clientKey: key(), memberId, ...extra });
const detail = (id: string) => owner.ok('GET', `/members/${id}`);
const ms = async (id: string) => (await owner.ok('GET', `/memberships?memberId=${(await owner.ok('GET', '/memberships')).find((m: any) => m.id === id).memberId}`)).find((m: any) => m.id === id);
async function user(username: string, role: string, extra: Record<string, unknown> = {}) {
  await owner.ok('POST', '/users', { username, fullName: username, role, password: 'matkhau123', ...extra });
  const c = new Client(t.app);
  await c.login(username, 'matkhau123');
  return c;
}
async function yogaClass(extra: Record<string, unknown> = {}) {
  const c = await owner.ok('POST', '/classes', {
    code: 'YG1',
    name: 'Yoga sáng',
    style: 'Yoga',
    branchId: branch,
    roomId: room.yoga,
    coachId: staff.lan,
    capacity: 2,
    startDay: '2026-12-14',
    endDay: '2027-01-31',
    minutes: 60,
    pattern: [
      { weekday: 2, start: '18:00' },
      { weekday: 4, start: '18:00' },
    ],
    ...extra,
  });
  await owner.ok('POST', `/classes/${c.id}/generate`, {});
  return c;
}
const sessions = (classId: string) => owner.ok('GET', `/sessions?from=2026-01-01&to=2027-12-31&classId=${classId}`);

beforeEach(async () => {
  setDay('2026-12-14');
  t = await makeApp();
  (t.ctx.opts as { now?: () => number }).now = () => clock++;
  owner = await setupOwner(t.app);
  await owner.ok('PUT', '/shop', { name: 'Gym Thử', timezone: 'Asia/Ho_Chi_Minh' });
  branch = (await owner.ok('GET', '/branches'))[0].id;
  room.yoga = (await owner.ok('POST', '/rooms', { branchId: branch, name: 'Phòng yoga', capacity: 20 })).id;
  room.pt = (await owner.ok('POST', '/rooms', { branchId: branch, name: 'Khu PT', capacity: 4 })).id;
  staff.lan = (await owner.ok('POST', '/staff', { name: 'HLV Lan', ptRate: 150_000, classRate: 200_000, salePercent: 5 })).id;
  staff.hung = (await owner.ok('POST', '/staff', { name: 'HLV Hùng', ptRate: 180_000, classRate: 0, salePercent: 0 })).id;
  plan.month = (await owner.ok('POST', '/plans', { name: 'Gói 1 tháng', kind: 'time', days: 30, price: 600_000, maxFreezeDays: 15 })).id;
  plan.year = (await owner.ok('POST', '/plans', { name: 'Gói 12 tháng', kind: 'time', days: 365, price: 5_000_000, maxFreezeDays: 60 })).id;
  plan.ten = (await owner.ok('POST', '/plans', { name: 'Gói 10 buổi', kind: 'visits', days: 60, visits: 10, price: 500_000 })).id;
  plan.two = (await owner.ok('POST', '/plans', { name: 'Gói 2 buổi', kind: 'visits', days: 30, visits: 2, price: 120_000 })).id;
  plan.pt = (await owner.ok('POST', '/plans', { name: 'PT 10 buổi', kind: 'pt', days: 90, visits: 10, price: 5_000_000 })).id;
});
afterEach(async () => {
  await t.app.close();
});

describe('gói tập', () => {
  it('BR-01 gói theo thời hạn không có số buổi; gói buổi / PT bắt buộc số buổi', async () => {
    const p = await owner.ok('POST', '/plans', { name: 'Gói tuần', kind: 'time', days: 7, visits: 5, price: 150_000 });
    expect(p.visits).toBe(0);
    expect((await owner.req('POST', '/plans', { name: 'Lỗi', kind: 'visits', days: 30, price: 1 })).statusCode).toBe(422);
  });

  it('BR-02 bán gói: hạn = kích hoạt + số ngày − 1, lập phải thu, tiềm năng thành đang tập; BR-03 gửi trùng không bán hai lần', async () => {
    const m = await member('An');
    expect(m.status).toBe('lead');
    expect(m.cardCode).toBe(m.code);
    const k = key();
    const a = await owner.ok('POST', '/memberships', { clientKey: k, memberId: m.id, planId: plan.month });
    const b = await owner.ok('POST', '/memberships', { clientKey: k, memberId: m.id, planId: plan.month });
    expect(b.id).toBe(a.id);
    expect(a).toMatchObject({ startDay: '2026-12-14', endDay: '2027-01-12', state: 'valid', net: 600_000 });
    const d = await detail(m.id);
    expect(d.member.status).toBe('active');
    expect(d.memberships).toHaveLength(1);
    expect(d.totals.balance).toBe(600_000);
    // Không kích hoạt lùi ngày
    expect((await sell(m.id, plan.month, { startDay: '2026-12-01' })).statusCode).toBe(422);
  });

  it('BR-04 giảm giá: bắt buộc lý do; lễ tân giảm quá mức cần quản lý', async () => {
    const m = await member('Bình');
    expect((await sell(m.id, plan.month, { discount: 50_000 })).statusCode).toBe(422);
    const lt = await user('letan', 'frontdesk');
    expect((await lt.req('POST', '/memberships', { clientKey: key(), memberId: m.id, planId: plan.month, discount: 120_000, discountReason: 'Khách quen' })).statusCode).toBe(403);
    const ok = await lt.ok('POST', '/memberships', { clientKey: key(), memberId: m.id, planId: plan.month, discount: 60_000, discountReason: 'Khai trương' });
    expect(ok.net).toBe(540_000);
    expect((await sell(m.id, plan.month, { discount: 300_000, discountReason: 'Chủ duyệt' })).statusCode).toBe(200);
  });

  it('BR-05 hoa hồng doanh số chốt lúc bán, vào bảng tiền công; gói hủy không tính', async () => {
    const m = await member('Cường');
    const a = await (await sell(m.id, plan.year, { sellerId: staff.lan })).json();
    expect(a.commission).toBe(250_000);
    await owner.ok('PUT', `/staff/${staff.lan}`, { name: 'HLV Lan', salePercent: 10, ptRate: 150_000, classRate: 200_000 });
    const b = await (await sell(m.id, plan.month, { sellerId: staff.lan })).json();
    expect(b.commission).toBe(60_000);
    let pr = await owner.ok('GET', '/payroll?from=2026-12-01&to=2026-12-31');
    let lan = pr.rows.find((r: any) => r.staffId === staff.lan);
    expect(lan).toMatchObject({ saleAmount: 5_600_000, commission: 310_000 });
    await owner.ok('POST', `/memberships/${b.id}/cancel`, { reason: 'Khách đổi ý' });
    pr = await owner.ok('GET', '/payroll?from=2026-12-01&to=2026-12-31');
    lan = pr.rows.find((r: any) => r.staffId === staff.lan);
    expect(lan.commission).toBe(250_000);
  });

  it('BR-06 đổi mã thẻ: quét mã mới ra đúng hội viên, mã cũ hết dùng; mã trùng bị chặn', async () => {
    const m = await member('Dung');
    const n = await member('Đức');
    const c = await owner.ok('PUT', `/members/${m.id}/card`, { cardCode: 'QR0001', reason: 'Mất thẻ' });
    expect(c.cardCode).toBe('QR0001');
    expect((await owner.ok('GET', '/checkin/find?q=QR0001')).map((x: any) => x.id)).toEqual([m.id]);
    expect((await owner.req('PUT', `/members/${n.id}/card`, { cardCode: 'qr0001', reason: 'x' })).statusCode).toBe(409);
    // Tìm không dấu theo tên
    expect((await owner.ok('GET', '/checkin/find?q=duc')).map((x: any) => x.id)).toContain(n.id);
  });
});

describe('check-in', () => {
  it('BR-07 chặn khi chưa có gói, gói chưa kích hoạt, hết hạn, không được vào chi nhánh; ghi nhật ký lần bị chặn', async () => {
    const m = await member('Em');
    let r = await checkin(owner, m.id);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('NO_VALID_PLAN');
    await sell(m.id, plan.month, { startDay: '2026-12-20' });
    r = await checkin(owner, m.id);
    expect(r.json().message).toContain('chưa kích hoạt');
    setDay('2027-01-20');
    await owner.login('owner', 'owner12345'); // phiên đăng nhập 30 ngày đã hết
    r = await checkin(owner, m.id);
    expect(r.json().message).toContain('hết hạn');
    const b2 = (await owner.ok('POST', '/branches', { name: 'Cơ sở 2' })).id;
    const only2 = (await owner.ok('POST', '/plans', { name: 'Gói CS2', kind: 'time', days: 30, price: 300_000, branchId: b2 })).id;
    await sell(m.id, only2);
    r = await checkin(owner, m.id, { branchId: branch });
    expect(r.json().message).toContain('chi nhánh');
    expect((await checkin(owner, m.id, { branchId: b2 })).statusCode).toBe(200);
    const audit = await owner.ok('GET', '/audit?from=2026-12-01&to=2027-02-01&action=checkin.denied');
    expect(audit.length).toBe(4);
  });

  it('BR-08 gói buổi: lần vào đầu trong ngày trừ một lượt, vào lại không trừ; hết buổi thì chặn; gói thời hạn được ưu tiên', async () => {
    const m = await member('Giang');
    const p = await (await sell(m.id, plan.two)).json();
    const a = await (await checkin(owner, m.id, { method: 'qr' })).json();
    expect(a).toMatchObject({ counted: true, visitsLeft: 1, repeat: false });
    const b = await (await checkin(owner, m.id)).json();
    expect(b).toMatchObject({ counted: false, visitsLeft: 1, repeat: true });
    // Gửi trùng (mất mạng, bấm hai lần) không tạo thêm lượt
    const k = key();
    await checkin(owner, m.id, { clientKey: k });
    await checkin(owner, m.id, { clientKey: k });
    expect((await owner.ok('GET', '/checkins')).length).toBe(3);
    setDay('2026-12-15');
    expect((await (await checkin(owner, m.id)).json()).visitsLeft).toBe(0);
    // Hết lượt rồi vẫn vào lại trong ngày được, sang ngày sau thì bị chặn
    expect((await checkin(owner, m.id)).statusCode).toBe(200);
    setDay('2026-12-16');
    expect((await checkin(owner, m.id)).json().message).toContain('hết buổi');
    expect((await ms(p.id)).state).toBe('used_up');
    // Có thêm gói thời hạn: dùng gói thời hạn, không trừ lượt gói buổi
    await sell(m.id, plan.month);
    await sell(m.id, plan.ten);
    const c = await (await checkin(owner, m.id)).json();
    expect(c.planName).toBe('Gói 1 tháng');
    expect(c.counted).toBe(false);
  });

  it('BR-09 hủy lượt check-in nhầm trả lại lượt; lễ tân không hủy được', async () => {
    const m = await member('Hà');
    await sell(m.id, plan.ten);
    const a = await (await checkin(owner, m.id)).json();
    expect(a.visitsLeft).toBe(9);
    const lt = await user('letan', 'frontdesk');
    expect((await lt.req('POST', `/checkins/${a.id}/void`, { reason: 'Nhầm' })).statusCode).toBe(403);
    const v = await owner.ok('POST', `/checkins/${a.id}/void`, { reason: 'Quẹt nhầm thẻ' });
    expect(v.status).toBe('void');
    expect(v.visitsLeft).toBe(10);
    expect((await owner.req('POST', `/checkins/${a.id}/void`, { reason: 'x' })).statusCode).toBe(409);
  });

  it('BR-10 bật chặn khi nợ: hội viên còn nợ không vào được (quản lý vẫn cho vào)', async () => {
    const m = await member('Khánh');
    await sell(m.id, plan.month);
    await owner.ok('PUT', '/policy', { blockDebtCheckin: true });
    const tn = await user('thungan', 'cashier');
    expect((await checkin(tn, m.id)).json().message).toContain('nợ');
    await owner.ok('POST', '/fees/receipts', { clientKey: key(), memberId: m.id, amount: 600_000 });
    expect((await checkin(tn, m.id)).statusCode).toBe(200);
  });
});

describe('bảo lưu, gia hạn, nâng gói, chuyển nhượng, hủy', () => {
  it('BR-11 bảo lưu: lùi hạn đúng số ngày, chặn check-in trong thời gian bảo lưu, giới hạn tổng ngày; tập lại sớm trả ngày', async () => {
    const m = await member('Lâm');
    const p = await (await sell(m.id, plan.month)).json();
    const f = await owner.ok('POST', `/memberships/${p.id}/freeze`, { from: '2026-12-20', until: '2026-12-29', reason: 'Đi công tác' });
    expect(f.endDay).toBe('2027-01-22');
    expect((await owner.req('POST', `/memberships/${p.id}/freeze`, { from: '2027-01-05', until: '2027-01-10', reason: 'x' })).json().code).toBe('FREEZE_LIMIT');
    setDay('2026-12-22');
    expect((await checkin(owner, m.id)).json().message).toContain('bảo lưu');
    expect((await ms(p.id)).state).toBe('frozen');
    // Quay lại sớm ngày 25: trả lại 5 ngày (25..29)
    const u = await owner.ok('POST', `/memberships/${p.id}/unfreeze`, { day: '2026-12-25' });
    expect(u.endDay).toBe('2027-01-17');
    expect(u.freezeDaysUsed).toBe(5);
    setDay('2026-12-25');
    expect((await checkin(owner, m.id)).statusCode).toBe(200);
    // Gói không cho bảo lưu
    const q = await (await sell(m.id, plan.ten)).json();
    expect((await owner.req('POST', `/memberships/${q.id}/freeze`, { from: '2026-12-26', until: '2026-12-27', reason: 'x' })).json().code).toBe('FREEZE_NOT_ALLOWED');
  });

  it('BR-12 gia hạn nối tiếp: gói mới chưa kích hoạt đến khi gói cũ hết; báo cáo tỷ lệ gia hạn', async () => {
    const a = await member('Mai');
    const b = await member('Minh');
    const p = await (await sell(a.id, plan.month)).json();
    await sell(b.id, plan.month);
    const r = await (await sell(a.id, plan.month, { startDay: '2027-01-13' })).json();
    expect(r.state).toBe('pending');
    setDay('2027-01-13');
    expect((await (await checkin(owner, a.id)).json()).membershipId).toBe(r.id);
    expect((await ms(p.id)).state).toBe('expired');
    const rep = await owner.ok('GET', '/reports?from=2027-01-01&to=2027-01-31');
    expect(rep.renewal).toMatchObject({ ended: 2, renewed: 1, rate: 50 });
  });

  it('BR-13 nâng gói: ghi có giá trị còn lại, thu phần chênh; không cho đổi xuống gói rẻ hơn', async () => {
    const m = await member('Nam');
    const p = await (await sell(m.id, plan.month)).json();
    await owner.ok('POST', '/fees/receipts', { clientKey: key(), memberId: m.id, amount: 600_000 });
    setDay('2026-12-29'); // đã dùng 15/30 ngày
    expect((await ms(p.id)).remainingValue).toBe(300_000);
    expect((await owner.req('POST', `/memberships/${p.id}/upgrade`, { clientKey: key(), planId: plan.two, reason: 'x' })).json().code).toBe('DOWNGRADE');
    const u = await owner.ok('POST', `/memberships/${p.id}/upgrade`, { clientKey: key(), planId: plan.year, reason: 'Lên gói năm', sellerId: staff.lan });
    expect(u).toMatchObject({ startDay: '2026-12-29', endDay: '2027-12-28', fromMembershipId: p.id, commission: 235_000 });
    const d = await detail(m.id);
    expect(d.totals.balance).toBe(4_700_000);
    expect(d.memberships.find((x: any) => x.id === p.id).state).toBe('upgraded');
  });

  it('BR-14 chuyển nhượng: người nhận giữ hạn và số buổi còn lại, thu phí; người nhượng hết vào được', async () => {
    const a = await member('Oanh');
    const b = await member('Phúc');
    const p = await (await sell(a.id, plan.ten)).json();
    await checkin(owner, a.id);
    setDay('2026-12-15');
    await checkin(owner, a.id);
    const n = await owner.ok('POST', `/memberships/${p.id}/transfer`, { clientKey: key(), toMemberId: b.id, fee: 100_000, feePayer: 'to', reason: 'Chuyển cho em' });
    expect(n).toMatchObject({ memberId: b.id, endDay: p.endDay, visitsLeft: 8, net: 0 });
    expect((await checkin(owner, a.id)).statusCode).toBe(409);
    expect((await (await checkin(owner, b.id)).json()).visitsLeft).toBe(7);
    expect((await detail(b.id)).totals.balance).toBe(100_000);
    expect((await owner.req('POST', `/memberships/${p.id}/transfer`, { clientKey: key(), toMemberId: b.id, fee: 0, reason: 'x' })).statusCode).toBe(409);
  });

  it('BR-15 hủy gói ghi có theo tỷ lệ hoàn; BR-27 hoàn tiền không vượt số dư', async () => {
    const m = await member('Quân');
    const p = await (await sell(m.id, plan.month)).json();
    await owner.ok('POST', '/fees/receipts', { clientKey: key(), memberId: m.id, amount: 600_000 });
    // Mặc định không hoàn
    expect((await owner.req('POST', '/fees/refunds', { clientKey: key(), memberId: m.id, amount: 1, reason: 'x' })).json().code).toBe('NO_CREDIT');
    await owner.ok('POST', `/memberships/${p.id}/cancel`, { reason: 'Chuyển nhà', refundPercent: 50 });
    const d = await detail(m.id);
    expect(d.totals.balance).toBe(-300_000);
    expect((await owner.req('POST', '/fees/refunds', { clientKey: key(), memberId: m.id, amount: 400_000, reason: 'x' })).json().code).toBe('OVER_CREDIT');
    await owner.ok('POST', '/fees/refunds', { clientKey: key(), memberId: m.id, amount: 300_000, method: 'cash', reason: 'Hoàn theo chính sách' });
    expect((await detail(m.id)).totals.balance).toBe(0);
    const lt = await user('letan', 'frontdesk');
    const q = await (await sell(m.id, plan.month)).json();
    expect((await lt.req('POST', `/memberships/${q.id}/cancel`, { reason: 'x' })).statusCode).toBe(403);
  });
});

describe('lớp nhóm', () => {
  it('BR-16 sinh lịch theo tuần đến ngày kết thúc, bỏ ngày lễ; chặn trùng phòng và trùng HLV (cả buổi PT)', async () => {
    await owner.ok('PUT', '/policy', { holidays: ['2026-12-15'] });
    const c = await yogaClass();
    const s = await sessions(c.id);
    expect(s[0].day).toBe('2026-12-17');
    expect(s.length).toBe(13);
    // Sinh lại không tạo thêm
    expect((await owner.ok('POST', `/classes/${c.id}/generate`, {})).sessionsPlanned).toBe(13);
    const r = await owner.req('POST', '/classes', { code: 'ZB', name: 'Zumba', branchId: branch, roomId: room.yoga, capacity: 10, startDay: '2026-12-14', endDay: '2026-12-31', minutes: 60, pattern: [{ weekday: 4, start: '18:30' }] });
    expect((await owner.req('POST', `/classes/${r.json().id}/generate`, {})).json().code).toBe('ROOM_CONFLICT');
    // HLV Lan có buổi PT trùng giờ lớp
    const m = await member('PT');
    const p = await (await sell(m.id, plan.pt, { trainerId: staff.lan })).json();
    await owner.ok('POST', '/pt', { clientKey: key(), membershipId: p.id, day: '2026-12-31', start: '07:00', minutes: 60 });
    const z = await owner.ok('POST', '/classes', { code: 'ZB2', name: 'Zumba 2', branchId: branch, roomId: room.pt, coachId: staff.lan, capacity: 10, startDay: '2026-12-31', endDay: '2026-12-31', minutes: 60, pattern: [{ weekday: 4, start: '07:30' }] });
    expect((await owner.req('POST', `/classes/${z.id}/generate`, {})).json().code).toBe('TRAINER_CONFLICT');
  });

  it('BR-17 đặt chỗ: cần gói hợp lệ ngày học, gói PT không đặt lớp, đủ chỗ thì chặn, không đặt trùng, không đặt quá xa', async () => {
    const c = await yogaClass();
    const [s1, , , , , s6] = await sessions(c.id);
    const a = await member('A');
    const b = await member('B');
    const x = await member('X');
    const y = await member('Y');
    const book = (memberId: string, sessionId = s1.id) => owner.req('POST', '/bookings', { clientKey: key(), sessionId, memberId });
    expect((await book(a.id)).json().code).toBe('NO_VALID_PLAN');
    await sell(a.id, plan.month);
    await sell(b.id, plan.ten);
    await sell(x.id, plan.month);
    await sell(y.id, plan.pt);
    expect((await book(y.id)).json().message).toContain('PT');
    expect((await book(a.id)).statusCode).toBe(200);
    expect((await book(a.id)).json().code).toBe('ALREADY_BOOKED');
    expect((await book(b.id)).statusCode).toBe(200);
    expect((await book(x.id)).json().code).toBe('CLASS_FULL');
    expect((await book(a.id, s6.id)).json().code).toBe('TOO_EARLY');
    expect((await owner.ok('GET', `/sessions/${s1.id}`)).booked).toBe(2);
  });

  it('BR-18 hủy chỗ trước giờ học theo chính sách; trễ hơn lễ tân không hủy được, quản lý hủy có lý do', async () => {
    const c = await yogaClass();
    const [s1] = await sessions(c.id); // 2026-12-15 18:00
    const a = await member('A');
    await sell(a.id, plan.month);
    const lt = await user('letan', 'frontdesk');
    const b1 = await lt.ok('POST', '/bookings', { clientKey: key(), sessionId: s1.id, memberId: a.id });
    expect((await lt.ok('POST', `/bookings/${b1.id}/cancel`, {})).status).toBe('cancelled');
    const b2 = await lt.ok('POST', '/bookings', { clientKey: key(), sessionId: s1.id, memberId: a.id });
    setDay('2026-12-15', 17.5);
    expect((await lt.req('POST', `/bookings/${b2.id}/cancel`, {})).json().code).toBe('TOO_LATE');
    expect((await owner.req('POST', `/bookings/${b2.id}/cancel`, {})).statusCode).toBe(422);
    expect((await owner.ok('POST', `/bookings/${b2.id}/cancel`, { reason: 'Khách ốm' })).status).toBe('cancelled');
  });

  it('BR-19 điểm danh lớp: buổi xong, chốt tiền HLV; vắng không báo trừ lượt khi bật chính sách; BR-33 HLV chỉ điểm danh lớp mình', async () => {
    await owner.ok('PUT', '/policy', { noShowCountsVisit: true });
    const c = await yogaClass();
    const [s1] = await sessions(c.id);
    const a = await member('A');
    const b = await member('B');
    await sell(a.id, plan.month);
    const pb = await (await sell(b.id, plan.ten)).json();
    const ba = await owner.ok('POST', '/bookings', { clientKey: key(), sessionId: s1.id, memberId: a.id });
    const bb = await owner.ok('POST', '/bookings', { clientKey: key(), sessionId: s1.id, memberId: b.id });
    const hung = await user('hlvhung', 'trainer');
    await owner.ok('PUT', `/staff/${staff.hung}`, { name: 'HLV Hùng', userId: (await owner.ok('GET', '/users')).find((u: any) => u.username === 'hlvhung').id, ptRate: 180_000 });
    await hung.login('hlvhung', 'matkhau123');
    const items = [
      { bookingId: ba.id, status: 'attended' },
      { bookingId: bb.id, status: 'no_show' },
    ];
    // Chưa đến ngày
    expect((await owner.req('PUT', `/sessions/${s1.id}/marks`, { items })).json().code).toBe('SESSION_FUTURE');
    setDay('2026-12-15', 19);
    expect((await hung.req('PUT', `/sessions/${s1.id}/marks`, { items })).statusCode).toBe(403);
    const d = await owner.ok('PUT', `/sessions/${s1.id}/marks`, { items });
    expect(d.status).toBe('done');
    expect(d.coachPay).toBe(200_000);
    expect((await ms(pb.id)).visitsLeft).toBe(9);
    const pr = await owner.ok('GET', '/payroll?from=2026-12-01&to=2026-12-31');
    expect(pr.rows.find((r: any) => r.staffId === staff.lan)).toMatchObject({ classSessions: 1, classPay: 200_000 });
  });

  it('BR-20 hủy buổi lớp: các chỗ đã đặt tự hủy', async () => {
    const c = await yogaClass();
    const [s1] = await sessions(c.id);
    const a = await member('A');
    await sell(a.id, plan.month);
    await owner.ok('POST', '/bookings', { clientKey: key(), sessionId: s1.id, memberId: a.id });
    expect((await owner.req('POST', `/sessions/${s1.id}/cancel`, {})).statusCode).toBe(422);
    await owner.ok('POST', `/sessions/${s1.id}/cancel`, { reason: 'HLV ốm' });
    expect((await detail(a.id)).bookings[0].status).toBe('cancelled');
  });
});

describe('PT', () => {
  it('BR-21 hẹn PT: còn buổi (tính cả buổi đã hẹn), chặn trùng HLV và trùng hội viên', async () => {
    const small = (await owner.ok('POST', '/plans', { name: 'PT 2 buổi', kind: 'pt', days: 30, visits: 2, price: 1_000_000 })).id;
    const a = await member('A');
    const b = await member('B');
    const pa = await (await sell(a.id, small, { trainerId: staff.lan })).json();
    const pb = await (await sell(b.id, plan.pt, { trainerId: staff.lan })).json();
    const pt = (membershipId: string, day: string, start: string, extra: Record<string, unknown> = {}) => owner.req('POST', '/pt', { clientKey: key(), membershipId, day, start, minutes: 60, ...extra });
    expect((await pt(pa.id, '2026-12-15', '07:00')).statusCode).toBe(200);
    expect((await pt(pb.id, '2026-12-15', '07:30')).json().code).toBe('TRAINER_CONFLICT');
    expect((await pt(pa.id, '2026-12-15', '07:30', { trainerId: staff.hung })).json().code).toBe('MEMBER_CONFLICT');
    expect((await pt(pa.id, '2026-12-16', '07:00')).statusCode).toBe(200);
    expect((await pt(pa.id, '2026-12-17', '07:00')).json().code).toBe('NO_SESSIONS_LEFT');
    // Gói tập thường không hẹn PT
    const m = await (await sell(a.id, plan.month)).json();
    expect((await pt(m.id, '2026-12-18', '07:00')).statusCode).toBe(422);
  });

  it('BR-22 xác nhận buổi PT: đã tập trừ buổi + chốt tiền PT; vắng không báo trừ buổi, không tính tiền; HLV chỉ xác nhận buổi mình', async () => {
    const a = await member('A');
    const p = await (await sell(a.id, plan.pt, { trainerId: staff.lan, sellerId: staff.lan })).json();
    const s1 = await owner.ok('POST', '/pt', { clientKey: key(), membershipId: p.id, day: '2026-12-14', start: '17:00' });
    const s2 = await owner.ok('POST', '/pt', { clientKey: key(), membershipId: p.id, day: '2026-12-15', start: '17:00' });
    const hung = await user('hlvhung', 'trainer');
    await owner.ok('PUT', `/staff/${staff.hung}`, { name: 'HLV Hùng', userId: (await owner.ok('GET', '/users')).find((u: any) => u.username === 'hlvhung').id, ptRate: 180_000 });
    await hung.login('hlvhung', 'matkhau123');
    expect((await hung.req('POST', `/pt/${s1.id}/confirm`, { status: 'done' })).statusCode).toBe(403);
    expect((await owner.req('POST', `/pt/${s2.id}/confirm`, { status: 'done' })).json().code).toBe('SESSION_FUTURE');
    const c1 = await owner.ok('POST', `/pt/${s1.id}/confirm`, { status: 'done', note: 'Ngực + tay sau' });
    expect(c1).toMatchObject({ status: 'done', counted: true, ptPay: 150_000 });
    setDay('2026-12-15', 20);
    const c2 = await owner.ok('POST', `/pt/${s2.id}/confirm`, { status: 'no_show' });
    expect(c2).toMatchObject({ counted: true, ptPay: 0 });
    expect((await ms(p.id)).visitsLeft).toBe(8);
    const pr = await owner.ok('GET', '/payroll?from=2026-12-01&to=2026-12-31');
    expect(pr.rows.find((r: any) => r.staffId === staff.lan)).toMatchObject({ ptSessions: 1, ptPay: 150_000, commission: 250_000, net: 400_000 });
  });

  it('BR-23 hủy buổi PT không trừ buổi; HLV không tự hủy', async () => {
    const a = await member('A');
    const p = await (await sell(a.id, plan.pt, { trainerId: staff.lan })).json();
    const s = await owner.ok('POST', '/pt', { clientKey: key(), membershipId: p.id, day: '2026-12-16', start: '06:00' });
    expect((await ms(p.id)).ptScheduled).toBe(1);
    await owner.ok('POST', `/pt/${s.id}/cancel`, { reason: 'Khách bận' });
    const x = await ms(p.id);
    expect(x.ptScheduled).toBe(0);
    expect(x.visitsLeft).toBe(10);
  });
});

describe('thu tiền, bán kèm, tủ đồ, quỹ', () => {
  it('BR-25 thu nhiều lần (đặt cọc rồi thu nốt); BR-26 phiếu đã kiểm két không hủy được', async () => {
    const m = await member('A');
    await sell(m.id, plan.year);
    const p1 = await owner.ok('POST', '/fees/receipts', { clientKey: key(), memberId: m.id, amount: 1_000_000, note: 'Đặt cọc' });
    expect(p1.code).toMatch(/^PT261214\d{3}$/);
    expect((await detail(m.id)).totals.balance).toBe(4_000_000);
    await owner.ok('POST', '/fees/receipts', { clientKey: key(), memberId: m.id, amount: 4_000_000, method: 'transfer' });
    expect((await detail(m.id)).totals.balance).toBe(0);
    await owner.ok('POST', '/cash/count', { day: '2026-12-14', counted: 1_000_000 });
    expect((await owner.req('POST', `/fees/payments/${p1.id}/void`, { reason: 'x' })).json().code).toBe('DAY_CLOSED');
  });

  it('BR-28 khoản phải thu hủy / điều chỉnh cần quyền và lý do', async () => {
    const m = await member('A');
    await sell(m.id, plan.month);
    const ch = (await detail(m.id)).charges[0];
    const lt = await user('letan', 'frontdesk');
    expect((await lt.req('POST', `/fees/charges/${ch.id}/void`, { reason: 'x' })).statusCode).toBe(403);
    await owner.ok('POST', `/fees/charges/${ch.id}/void`, { reason: 'Bán nhầm' });
    await owner.ok('POST', '/fees/adjust', { memberId: m.id, amount: 50_000, reason: 'Phí làm thẻ' });
    expect((await detail(m.id)).totals.balance).toBe(50_000);
  });

  it('BR-29 bán kèm: thiếu tồn thì chặn, trừ tồn, vào sổ quỹ; hủy phiếu trả tồn', async () => {
    const water = await owner.ok('POST', '/products', { name: 'Nước suối', category: 'drink', price: 10_000 });
    const whey = await owner.ok('POST', '/products', { name: 'Whey 1 muỗng', category: 'supplement', price: 35_000 });
    await owner.ok('POST', '/stock', { productId: water.id, qty: 24 });
    await owner.ok('POST', '/stock', { productId: whey.id, qty: 2 });
    const tn = await user('thungan', 'cashier');
    expect((await tn.req('POST', '/sales', { clientKey: key(), items: [{ productId: whey.id, qty: 3 }] })).json().code).toBe('OUT_OF_STOCK');
    const k = key();
    const s = await tn.ok('POST', '/sales', { clientKey: k, items: [{ productId: water.id, qty: 2 }, { productId: whey.id, qty: 1 }] });
    await tn.ok('POST', '/sales', { clientKey: k, items: [{ productId: water.id, qty: 2 }] });
    expect(s).toMatchObject({ subtotal: 55_000, total: 55_000 });
    expect((await owner.ok('GET', '/products')).find((p: any) => p.id === water.id).stock).toBe(22);
    const book = await owner.ok('GET', '/cash?day=2026-12-14');
    expect(book.saleCash).toBe(55_000);
    expect(book.expected).toBe(55_000);
    expect((await tn.req('POST', `/sales/${s.id}/void`, { reason: 'x' })).statusCode).toBe(403);
    await owner.ok('POST', `/sales/${s.id}/void`, { reason: 'Khách trả lại' });
    expect((await owner.ok('GET', '/products')).find((p: any) => p.id === whey.id).stock).toBe(2);
  });

  it('BR-30 điều chỉnh giảm tồn cần lý do, không giảm quá tồn', async () => {
    const p = await owner.ok('POST', '/products', { name: 'Khăn', category: 'accessory', price: 50_000 });
    await owner.ok('POST', '/stock', { productId: p.id, qty: 5 });
    expect((await owner.req('POST', '/stock', { productId: p.id, qty: -1 })).statusCode).toBe(422);
    expect((await owner.req('POST', '/stock', { productId: p.id, qty: -9, note: 'Hỏng' })).json().code).toBe('OUT_OF_STOCK');
    expect((await owner.ok('POST', '/stock', { productId: p.id, qty: -1, note: 'Hỏng' })).stock).toBe(4);
  });

  it('BR-31 thuê tủ: tủ đang thuê bị chặn; tiền thuê + cọc vào công nợ; trả tủ ghi có cọc, giữ cọc cần lý do', async () => {
    await owner.ok('POST', '/lockers', { branchId: branch, code: '01' });
    const l = (await owner.ok('GET', '/lockers'))[0];
    const a = await member('A');
    const b = await member('B');
    const r = await owner.ok('POST', '/lockers/rent', { clientKey: key(), lockerId: l.id, memberId: a.id, from: '2026-12-14', until: '2027-01-13', fee: 100_000, deposit: 50_000 });
    expect((await owner.req('POST', '/lockers/rent', { clientKey: key(), lockerId: l.id, memberId: b.id, from: '2026-12-14', until: '2027-01-13', fee: 100_000 })).json().code).toBe('LOCKER_BUSY');
    expect((await detail(a.id)).totals.balance).toBe(150_000);
    expect((await owner.req('POST', `/lockers/rentals/${r.id}/return`, { keepDeposit: true })).statusCode).toBe(422);
    await owner.ok('POST', `/lockers/rentals/${r.id}/return`, {});
    expect((await detail(a.id)).totals.balance).toBe(100_000);
    expect((await owner.ok('GET', '/lockers'))[0].rental).toBeNull();
  });

  it('BR-36 sổ quỹ: tiền mặt gói + bán kèm + thu khác − chi − hoàn, kiểm két ghi chênh lệch', async () => {
    const m = await member('A');
    await sell(m.id, plan.month);
    await owner.ok('POST', '/fees/receipts', { clientKey: key(), memberId: m.id, amount: 600_000 });
    await owner.ok('POST', '/cash/entries', { kind: 'out', category: 'Điện nước', amount: 100_000 });
    const b = await owner.ok('GET', '/cash?day=2026-12-14');
    expect(b.expected).toBe(500_000);
    const c = await owner.ok('POST', '/cash/count', { day: '2026-12-14', counted: 490_000 });
    expect(c.count.diff).toBe(-10_000);
    setDay('2026-12-15');
    expect((await owner.ok('GET', '/cash?day=2026-12-15')).opening).toBe(490_000);
  });
});

describe('kiểm soát chung', () => {
  it('BR-32 kỳ lương đã chốt: không xác nhận buổi PT / điểm danh trong kỳ; mở chốt cần lý do', async () => {
    const a = await member('A');
    const p = await (await sell(a.id, plan.pt, { trainerId: staff.lan })).json();
    const s = await owner.ok('POST', '/pt', { clientKey: key(), membershipId: p.id, day: '2026-12-14', start: '17:00' });
    setDay('2026-12-16');
    const per = await owner.ok('POST', '/payroll/periods', { from: '2026-12-01', to: '2026-12-15' });
    expect((await owner.req('POST', `/pt/${s.id}/confirm`, { status: 'done' })).json().code).toBe('PERIOD_CLOSED');
    expect((await owner.req('POST', `/payroll/periods/${per.id}/reopen`, {})).statusCode).toBe(422);
    await owner.ok('POST', `/payroll/periods/${per.id}/reopen`, { reason: 'Sót buổi PT' });
    expect((await owner.ok('POST', `/pt/${s.id}/confirm`, { status: 'done' })).status).toBe('done');
  });

  it('BR-34 tài khoản gắn chi nhánh chỉ thấy hội viên chi nhánh đó', async () => {
    const b2 = (await owner.ok('POST', '/branches', { name: 'Cơ sở 2' })).id;
    const a = await member('Ở CS1', { branchId: branch });
    const lt2 = await user('letan2', 'frontdesk', { branchId: b2 });
    expect((await lt2.req('GET', `/members/${a.id}`)).statusCode).toBe(403);
    const mine = await lt2.ok('POST', '/members', { name: 'Ở CS2', branchId: branch });
    const list = await lt2.ok('GET', '/members');
    expect(list.map((x: any) => x.id)).toEqual([mine.id]);
    expect(mine.branchId).toBe(b2);
  });

  it('BR-35 nhật ký ghi người, lý do, giá trị cũ / mới khi hủy, giảm giá, bảo lưu', async () => {
    const m = await member('A');
    const p = await (await sell(m.id, plan.month, { discount: 50_000, discountReason: 'Sinh nhật' })).json();
    await owner.ok('POST', `/memberships/${p.id}/freeze`, { from: '2026-12-20', until: '2026-12-21', reason: 'Ốm' });
    const log = await owner.ok('GET', '/audit?from=2026-12-01&to=2026-12-31');
    const actions = log.map((x: any) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['membership.sell', 'charge.create', 'membership.freeze']));
    expect(log.find((x: any) => x.action === 'membership.freeze').meta).toMatchObject({ reason: 'Ốm', endBefore: '2027-01-12', endAfter: '2027-01-14' });
    const lt = await user('letan', 'frontdesk');
    expect((await lt.req('GET', '/audit?from=2026-12-01&to=2026-12-31')).statusCode).toBe(403);
  });

  it('BR-37 nhắc gói sắp hết hạn hoặc sắp hết buổi; đã gia hạn thì không nhắc', async () => {
    const a = await member('A');
    const b = await member('B');
    const c = await member('C');
    await sell(a.id, plan.month);
    await sell(b.id, plan.two);
    await sell(c.id, plan.year);
    setDay('2027-01-08');
    let list = await owner.ok('GET', '/memberships/expiring');
    expect(list.map((x: any) => x.memberName).sort()).toEqual(['A', 'B']);
    await sell(a.id, plan.month, { startDay: '2027-01-13' });
    list = await owner.ok('GET', '/memberships/expiring');
    expect(list.map((x: any) => x.memberName)).toEqual(['B']);
  });

  it('BR-38 chỉ số cơ thể chỉ ghi khi hội viên đồng ý', async () => {
    const m = await member('A');
    expect((await owner.req('POST', `/members/${m.id}/metrics`, { day: '2026-12-14', weight: 70 })).json().code).toBe('NO_CONSENT');
    await owner.ok('PUT', `/members/${m.id}`, { name: 'A', metricsConsent: true });
    const list = await owner.ok('POST', `/members/${m.id}/metrics`, { day: '2026-12-14', weight: 70.5, bodyFat: 22 });
    expect(list[0]).toMatchObject({ weight: 70.5, bodyFat: 22 });
  });

  it('báo cáo: hội viên hoạt động, check-in, bán gói, bán kèm, công suất lớp; xuất Excel', async () => {
    const m = await member('A');
    await sell(m.id, plan.month);
    await checkin(owner, m.id);
    const c = await yogaClass();
    const [s1] = await sessions(c.id);
    await owner.ok('POST', '/bookings', { clientKey: key(), sessionId: s1.id, memberId: m.id });
    const r = await owner.ok('GET', '/reports?from=2026-12-01&to=2026-12-31');
    expect(r).toMatchObject({ activeMembers: 1, newMembers: 1, sold: 1, charged: 600_000, debtTotal: 600_000, debtMembers: 1 });
    expect(r.checkins.total).toBe(1);
    expect(r.classes[0]).toMatchObject({ code: 'YG1', booked: 1 });
    for (const u of ['/reports/export?from=2026-12-01&to=2026-12-31', '/payroll/export?from=2026-12-01&to=2026-12-31', '/members/export', '/fees/debts/export']) {
      const x = await owner.req('GET', u);
      expect(x.statusCode).toBe(200);
      expect(x.headers['content-type']).toContain('spreadsheetml');
    }
  });
});
