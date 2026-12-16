// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu mẫu để thử phần mềm, tạo qua API như người dùng thật (không ghi thẳng vào DB).
//   node scripts/seed-demo.mjs http://127.0.0.1:48160 [tệp-tài-khoản]
// Máy chủ chưa thiết lập: script tạo tài khoản chủ với mật khẩu ngẫu nhiên.
// Đã thiết lập: đặt GY_SEED_USER và GY_SEED_PASS là tài khoản chủ.
// Mật khẩu các tài khoản mẫu chỉ ghi vào tệp (mặc định .devdata/tai-khoan-mau.txt), không in ra màn hình.
// Gói bán từ hôm nay (phần mềm không cho kích hoạt lùi ngày), nên lịch sử chỉ có các lượt của ngày chạy script.
// CHỈ DÙNG ĐỂ THỬ: đừng chạy trên dữ liệu thật của phòng tập.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:48160').replace(/\/$/, '');
const outFile = resolve(process.argv[3] || '.devdata/tai-khoan-mau.txt');
const API = `${base}/api/v1`;
const pw = () => randomBytes(9).toString('base64url');

let cookie = '';
let csrf = '';
async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': csrf, origin: base },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return data;
}
const get = (p) => call('GET', p);
const post = (p, b) => call('POST', p, b ?? {});
const put = (p, b) => call('PUT', p, b ?? {});
const key = () => randomBytes(12).toString('hex');

const accounts = [];
const status = await get('/setup/status');
let ownerUser = process.env.GY_SEED_USER;
let ownerPass = process.env.GY_SEED_PASS;
if (!status.setup) {
  ownerUser = 'chuphongtap';
  ownerPass = pw();
  await post('/setup', { fullName: 'Chủ phòng tập (mẫu)', username: ownerUser, password: ownerPass, setupToken: process.env.GY_SETUP_TOKEN });
  accounts.push(['Chủ phòng tập', ownerUser, ownerPass]);
} else if (!ownerUser || !ownerPass) {
  console.error('Máy chủ đã thiết lập: đặt GY_SEED_USER và GY_SEED_PASS (tài khoản chủ) rồi chạy lại.');
  process.exit(1);
}
const me = await post('/auth/login', { username: ownerUser, password: ownerPass });
csrf = me.csrfToken;
const { day: today } = await get('/today');
const addDays = (d, n) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

// ---------- phòng tập, chi nhánh, phòng / khu tập
await put('/shop', { ...(await get('/shop')), name: 'HOLO Fitness & Yoga (mẫu)', address: '25 Lê Văn Lương, Thanh Xuân, Hà Nội', phone: '0243 555 0202' });
await put('/policy', { ...(await get('/policy')), transferFee: 300_000, refundPercent: 50 });
const [branch] = await get('/branches');
const rooms = {};
for (const [name, capacity] of [
  ['Sàn tạ', 60],
  ['Phòng Yoga', 20],
  ['Phòng Group X', 25],
  ['Khu PT', 6],
])
  rooms[name] = (await post('/rooms', { branchId: branch.id, name, capacity, active: true })).id;

// ---------- gói tập
const plan = async (code, name, kind, days, visits, price, maxFreezeDays, allowClasses = true) =>
  (await post('/plans', { code, name, kind, days, visits, price, branchId: null, allowClasses, maxFreezeDays, description: '', active: true })).id;
const P = {
  trial: await plan('THU7', 'Tập thử 7 ngày', 'time', 7, 0, 150_000, 0),
  m1: await plan('G1T', 'Gói 1 tháng', 'time', 30, 0, 600_000, 7),
  m3: await plan('G3T', 'Gói 3 tháng', 'time', 90, 0, 1_600_000, 15),
  m12: await plan('G12T', 'Gói 12 tháng', 'time', 365, 0, 5_400_000, 45),
  v12: await plan('L12', 'Thẻ 12 buổi', 'visits', 60, 12, 720_000, 0),
  v30: await plan('L30', 'Thẻ 30 buổi', 'visits', 120, 30, 1_650_000, 15),
  pt10: await plan('PT10', 'PT 10 buổi', 'pt', 60, 10, 5_000_000, 14, false),
  pt20: await plan('PT20', 'PT 20 buổi', 'pt', 120, 20, 9_000_000, 30, false),
};

// ---------- nhân sự + tài khoản
const user = async (username, fullName, role) => {
  const password = pw();
  const u = await post('/users', { username, fullName, role, branchId: null, password, active: true });
  accounts.push([fullName, username, password]);
  return u.id;
};
const staff = async (name, phone, o = {}) =>
  (await post('/staff', { name, phone, userId: o.userId ?? null, isTrainer: o.trainer ?? false, ptRate: o.pt ?? 0, classRate: o.cls ?? 0, salePercent: o.sale ?? 0, sort: 0, active: true })).id;
const tMinh = await staff('HLV Trần Quang Minh', '0912000111', { trainer: true, pt: 250_000, cls: 200_000, sale: 5, userId: await user('hlvminh', 'HLV Trần Quang Minh', 'trainer') });
const tLan = await staff('HLV Nguyễn Thu Lan', '0912000222', { trainer: true, pt: 300_000, cls: 250_000, sale: 5 });
const tTuan = await staff('HLV Lê Anh Tuấn', '0912000333', { trainer: true, pt: 0, cls: 220_000 });
const sTrang = await staff('Phạm Thu Trang', '0912000444', { sale: 3, userId: await user('letan', 'Phạm Thu Trang', 'frontdesk') });
await staff('Lê Văn Nam', '0912000555', { userId: await user('thungan', 'Lê Văn Nam', 'cashier') });

// ---------- hội viên
const people = [
  ['Nguyễn Minh Anh', 'female', '1996-03-12'],
  ['Trần Đức Huy', 'male', '1990-11-02'],
  ['Lê Phương Linh', 'female', '1998-07-21'],
  ['Phạm Gia Bảo', 'male', '1993-05-30'],
  ['Đỗ Khánh Vy', 'female', '2000-01-14'],
  ['Vũ Hoàng Long', 'male', '1988-09-09'],
  ['Bùi Thanh Tâm', 'female', '1995-12-01'],
  ['Ngô Bảo Ngọc', 'female', '1997-04-18'],
  ['Hoàng Nhật Minh', 'male', '1992-08-25'],
  ['Đặng Thùy Dung', 'female', '1985-10-10'],
  ['Phan Quốc Khánh', 'male', '2000-02-02'],
  ['Mai Hải Yến', 'female', '1994-06-06'],
  ['Trịnh Công Sơn', 'male', '1987-12-24'],
  ['Lý Thu Trang', 'female', '1999-03-03'],
  ['Cao Minh Quân', 'male', '1991-07-07'],
  ['Tạ Ngọc Hân', 'female', '2001-09-15'],
];
const M = [];
for (const [i, [name, gender, birthDay]] of people.entries()) {
  const m = await post('/members', {
    name,
    gender,
    birthDay,
    phone: `09881110${String(i).padStart(2, '0')}`,
    email: '',
    emergencyName: i % 3 === 0 ? 'Người nhà' : '',
    emergencyPhone: i % 3 === 0 ? `09771110${String(i).padStart(2, '0')}` : '',
    branchId: branch.id,
    source: ['Facebook', 'Người quen giới thiệu', 'Đi ngang qua', 'Google'][i % 4],
    metricsConsent: i % 2 === 0,
    status: 'lead',
    note: '',
  });
  M.push(m.id);
}
// Hai khách tiềm năng chưa mua gói
for (const [i, name] of ['Kiều Anh Thư', 'Lương Văn Đạt'].entries())
  await post('/members', { name, phone: `097700010${i}`, status: 'lead', source: 'Facebook', branchId: branch.id });

// ---------- bán gói + thu tiền
const sell = (i, planId, o = {}) =>
  post('/memberships', { clientKey: key(), memberId: M[i], planId, startDay: o.start ?? today, trainerId: o.trainer ?? null, sellerId: o.seller ?? sTrang, discount: o.discount ?? 0, discountReason: o.reason ?? '', note: '' });
const pay = (i, amount, method = 'cash') => post('/fees/receipts', { clientKey: key(), memberId: M[i], membershipId: null, amount, method, note: '' });
const S = {};
S[0] = await sell(0, P.m12, { discount: 400_000, reason: 'Khuyến mãi khai trương' });
await pay(0, 5_000_000, 'transfer');
S[1] = await sell(1, P.m3);
await pay(1, 1_600_000);
S[2] = await sell(2, P.v12);
await pay(2, 720_000);
S[3] = await sell(3, P.pt10, { trainer: tMinh, seller: tMinh });
await sell(3, P.m3);
await pay(3, 3_000_000, 'card'); // đặt cọc, còn nợ
S[4] = await sell(4, P.m1);
await pay(4, 600_000, 'transfer');
S[5] = await sell(5, P.v30);
await pay(5, 1_650_000);
S[6] = await sell(6, P.m3, { discount: 100_000, reason: 'Hội viên giới thiệu bạn' });
await pay(6, 1_500_000);
S[7] = await sell(7, P.pt20, { trainer: tLan, seller: tLan });
await sell(7, P.m12);
await pay(7, 14_400_000, 'transfer');
S[8] = await sell(8, P.trial);
await pay(8, 150_000);
S[9] = await sell(9, P.m1);
await pay(9, 600_000);
S[10] = await sell(10, P.m3);
await pay(10, 1_000_000); // còn nợ
S[11] = await sell(11, P.v12);
await pay(11, 720_000);
S[12] = await sell(12, P.m1);
await pay(12, 600_000);
S[13] = await sell(13, P.m12);
await pay(13, 5_400_000, 'transfer');
S[14] = await sell(14, P.trial);
await pay(14, 150_000);
S[15] = await sell(15, P.m3);
await pay(15, 1_600_000, 'card');

// Gia hạn nối tiếp (gói mới chưa kích hoạt đến khi gói cũ hết), bảo lưu, nâng gói, chuyển nhượng
await sell(4, P.m3, { start: addDays(S[4].endDay, 1) });
await pay(4, 1_600_000);
await post(`/memberships/${S[6].id}/freeze`, { from: addDays(today, 3), until: addDays(today, 12), reason: 'Đi công tác' });
await post(`/memberships/${S[9].id}/upgrade`, { clientKey: key(), planId: P.m3, sellerId: sTrang, trainerId: null, discount: 0, discountReason: '', reason: 'Khách muốn tập dài hơn' });
await pay(9, 1_000_000); // trả phần chênh
const viet = await post('/members', { name: 'Đinh Quốc Việt', phone: '0977000555', status: 'lead', branchId: branch.id });
await post(`/memberships/${S[12].id}/transfer`, { clientKey: key(), toMemberId: viet.id, fee: 300_000, feePayer: 'to', reason: 'Chuyển công tác, nhượng lại cho bạn' });

// ---------- check-in hôm nay
for (const i of [0, 1, 2, 3, 5, 7, 8, 10, 11, 13, 15]) await post('/checkins', { clientKey: key(), memberId: M[i], membershipId: null, branchId: branch.id, method: i % 2 ? 'qr' : 'search' });
await post('/checkins', { clientKey: key(), memberId: M[2], membershipId: null, branchId: branch.id, method: 'qr' }); // vào lại trong ngày: không trừ thêm

// ---------- lớp nhóm: từ hôm nay đến 3 tháng sau
const end = addDays(today, 90);
const cls = async (code, name, style, roomId, coachId, capacity, minutes, pattern) => {
  const c = await post('/classes', { code, name, style, branchId: branch.id, roomId, coachId, capacity, startDay: today, endDay: end, minutes, coachRate: null, pattern, status: 'open', note: '' });
  await post(`/classes/${c.id}/generate`, {});
  return c.id;
};
const kYs = await cls('YOGA-S', 'Yoga sáng', 'Yoga', rooms['Phòng Yoga'], tLan, 15, 60, [
  { weekday: 1, start: '06:30' },
  { weekday: 3, start: '06:30' },
  { weekday: 5, start: '06:30' },
]);
await cls('YOGA-T', 'Yoga tối', 'Yoga', rooms['Phòng Yoga'], tLan, 15, 60, [
  { weekday: 2, start: '18:00' },
  { weekday: 4, start: '18:00' },
]);
const kZb = await cls('ZUMBA', 'Zumba tối', 'Zumba', rooms['Phòng Group X'], tTuan, 20, 60, [
  { weekday: 1, start: '19:00' },
  { weekday: 3, start: '19:00' },
  { weekday: 5, start: '19:00' },
]);
await cls('PUMP', 'Body Pump cuối tuần', 'Body Pump', rooms['Phòng Group X'], tMinh, 18, 60, [
  { weekday: 6, start: '08:00' },
  { weekday: 7, start: '08:00' },
]);
// Đặt chỗ các buổi sắp tới (trong 7 ngày)
for (const [classId, who] of [
  [kYs, [0, 2, 6, 11, 13]],
  [kZb, [1, 4, 5, 10, 15]],
]) {
  const ss = (await get(`/sessions?from=${addDays(today, 1)}&to=${addDays(today, 7)}&classId=${classId}`)).slice(0, 2);
  for (const s of ss) for (const i of who) await post('/bookings', { clientKey: key(), sessionId: s.id, memberId: M[i], membershipId: null }).catch(() => undefined);
}

// ---------- PT: hẹn các buổi tới
for (const [ms, trainer, hour] of [
  [S[3], tMinh, '17:00'],
  [S[7], tLan, '10:00'],
]) {
  for (const d of [1, 3, 5]) await post('/pt', { clientKey: key(), membershipId: ms.id, trainerId: trainer, roomId: rooms['Khu PT'], day: addDays(today, d), start: hour, minutes: 60, note: '' });
}

// ---------- chỉ số cơ thể (hội viên đã đồng ý)
for (const i of [0, 2, 4]) await post(`/members/${M[i]}/metrics`, { day: today, weight: 52 + i * 3, bodyFat: 24 - i, muscle: 20 + i, waist: 68 + i, note: 'Đo lần đầu' });

// ---------- bán kèm
const product = async (sku, name, category, unit, price, stock) => {
  const p = await post('/products', { sku, name, category, unit, price, active: true });
  await post('/stock', { productId: p.id, qty: stock, note: 'Nhập hàng đầu kỳ' });
  return p.id;
};
const pWater = await product('NS500', 'Nước suối 500ml', 'drink', 'chai', 10_000, 120);
const pRevive = await product('RV', 'Nước điện giải', 'drink', 'chai', 15_000, 60);
const pWhey = await product('WHEY1', 'Whey protein (gói 1 lần)', 'supplement', 'gói', 45_000, 40);
const pBar = await product('BAR', 'Thanh protein', 'supplement', 'thanh', 35_000, 30);
await product('KHAN', 'Khăn tập', 'accessory', 'cái', 50_000, 20);
await product('GANG', 'Găng tay tập tạ', 'accessory', 'đôi', 150_000, 10);
const sale = (items, o = {}) => post('/sales', { clientKey: key(), memberId: o.member ?? null, branchId: branch.id, items, discount: 0, discountReason: '', method: o.method ?? 'cash', note: '' });
await sale([{ productId: pWater, qty: 2 }]);
await sale([{ productId: pWhey, qty: 1 }, { productId: pWater, qty: 1 }], { member: M[1] });
await sale([{ productId: pRevive, qty: 3 }], { method: 'transfer' });
await sale([{ productId: pBar, qty: 2 }], { member: M[7], method: 'card' });

// ---------- tủ đồ
for (let n = 1; n <= 24; n++) await post('/lockers', { branchId: branch.id, code: String(n).padStart(2, '0'), active: true, note: '' });
const lockers = (await get('/lockers')).sort((x, y) => x.code.localeCompare(y.code));
for (const [n, i] of [
  [0, 0],
  [3, 7],
  [7, 13],
])
  await post('/lockers/rent', { clientKey: key(), lockerId: lockers[n].id, memberId: M[i], from: today, until: addDays(today, 29), fee: 100_000, deposit: 50_000 });
await pay(0, 150_000);

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(
  outFile,
  `Tài khoản mẫu HOLO Gym (${base}) — CHỈ ĐỂ THỬ, xóa tệp này sau khi dùng.\n\n` + accounts.map(([n, u, p]) => `${n}\n  tên đăng nhập: ${u}\n  mật khẩu: ${p}\n`).join('\n'),
  { mode: 0o600 },
);
console.log(`Đã tạo dữ liệu mẫu: ${people.length + 3} hội viên, 8 gói, 4 lớp nhóm, buổi PT, check-in, bán kèm, tủ đồ.`);
console.log(`Tài khoản và mật khẩu ghi ở: ${outFile}`);
