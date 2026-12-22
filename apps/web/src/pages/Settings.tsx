// SPDX-License-Identifier: GPL-3.0-or-later
// Cài đặt: 4 tab gọn. Màn rộng dàn các khối thành nhiều cột; màn hẹp xếp dọc.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { VN_BANKS, type Policy, type ShopDto } from '@gym/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Appearance } from '../components/Appearance.tsx';
import { LegalSummary } from '../components/Terms.tsx';
import { fmtDateTime, fmtNum } from '../lib/format.ts';
import { Button, Card, Field, Input, Loading, PageHeader, Select, Tabs } from '../components/ui.tsx';
import { OnboardingSettingsCard } from '../onboarding/index.ts';
import { OrdersExcel } from '../components/OrdersExcel.tsx';

type Tab = 'shop' | 'backup' | 'appearance' | 'account';
const ALIAS: Record<string, Tab> = { about: 'account' };

export default function Settings() {
  const can = useApp((s) => s.can);
  // Giữ tab trên địa chỉ (?tab=): đổi ngôn ngữ vẽ lại cả ứng dụng nhưng vẫn ở đúng tab
  const [sp, setSp] = useSearchParams();
  const items: { id: Tab; label: string }[] = [
    ...(can('settings.manage') ? [{ id: 'shop' as Tab, label: t('Phòng tập & chính sách') }] : []),
    ...(can('settings.manage') ? [{ id: 'backup' as Tab, label: t('Sao lưu') }] : []),
    { id: 'appearance', label: t('Giao diện & ngôn ngữ') },
    { id: 'account', label: t('Tài khoản & điều khoản') },
  ];
  const want = sp.get('tab') ?? '';
  const tab: Tab = items.find((i) => i.id === (ALIAS[want] ?? want))?.id ?? items[0]!.id;
  const setTab = (v: Tab) => setSp({ tab: v }, { replace: true });
  return (
    <div>
      <PageHeader title={t('Cài đặt')} />
      <Tabs value={tab} onChange={setTab} items={items} />
      {tab === 'shop' && <Shop />}
      {tab === 'backup' && (
        <div className="space-y-4">
          <Backups />
          <OrdersExcel />
        </div>
      )}
      {tab === 'appearance' && <Appearance />}
      {tab === 'account' && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="space-y-4">
            <Account />
            <OnboardingSettingsCard />
          </div>
          <Card title={t('Điều khoản sử dụng và miễn trừ trách nhiệm')}>
            <LegalSummary />
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------- phòng tập: thông tin, chính sách, chuyển khoản, in phiếu; một nút Lưu cho cả tab
function Shop() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const pq = useQuery({ queryKey: ['policy'], queryFn: () => api.get<Policy>('/policy') });
  const [f, setF] = useState<ShopDto | null>(null);
  const [pol, setPol] = useState<Policy | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  useEffect(() => {
    if (pq.data) setPol(pq.data);
  }, [pq.data]);
  if (!f || !pol) return <Loading />;
  const dirty = JSON.stringify(f) !== JSON.stringify(q.data) || JSON.stringify(pol) !== JSON.stringify(pq.data);
  const save = async () => {
    setBusy(true);
    try {
      await Promise.all([api.put('/shop', f), api.put('/policy', pol)]);
      await Promise.all(['shop', 'policy'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const rule = (k: 'blockDebtCheckin' | 'noShowCountsVisit' | 'ptNoShowCounts', label: string, hint: string) => (
    <label className="flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 hover:border-brand-300">
      <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={pol[k]} onChange={(e) => setPol({ ...pol, [k]: e.target.checked })} />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-slate-500">{hint}</span>
      </span>
    </label>
  );
  const num = (k: 'refundPercent' | 'maxDiscountPercent' | 'transferFee' | 'bookAheadDays' | 'cancelBeforeMinutes' | 'expiryRemindDays', max: number) => (
    <Input type="number" min={0} max={max} value={pol[k]} onChange={(e) => setPol({ ...pol, [k]: Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))) })} />
  );
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">{t('Hiện trên giao diện và phiếu thu in ra.')}</p>
        <Button data-tour="settings-save" onClick={save} loading={busy} disabled={!dirty}>
          {dirty ? t('Lưu thay đổi') : t('Đã lưu')}
        </Button>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card tour="settings-shop" title={t('Thông tin phòng tập')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên phòng tập')} className="sm:col-span-2">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label={t('Địa chỉ')}>
              <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            </Field>
            <Field label={t('Múi giờ')} hint={t('Dùng để tính ngày của lịch tập, check-in và phiếu thu. Để trống: theo giờ của máy chạy phần mềm.')} className="sm:col-span-2">
              <Input value={f.timezone} placeholder="Asia/Ho_Chi_Minh" onChange={(e) => setF({ ...f, timezone: e.target.value })} />
            </Field>
          </div>
        </Card>
        <Card tour="settings-policy" title={t('Chính sách phòng tập')}>
          <div className="space-y-3">
            {rule('blockDebtCheckin', t('Chặn check-in khi hội viên còn nợ'), t('Bật: hội viên còn nợ tiền không check-in được cho tới khi thanh toán. Tắt: chỉ cảnh báo ở quầy.'))}
            {rule('noShowCountsVisit', t('Đặt lớp rồi vắng không báo vẫn trừ lượt'), t('Áp dụng cho gói theo số buổi. Hủy chỗ đúng hạn thì không trừ.'))}
            {rule('ptNoShowCounts', t('Vắng buổi PT không báo vẫn trừ buổi'), t('Bật: hội viên không đến buổi PT đã hẹn mất buổi đó, HLV vẫn được tính công.'))}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Mở đặt chỗ lớp trước (ngày)')}>{num('bookAheadDays', 60)}</Field>
              <Field label={t('Hủy chỗ phải trước giờ lớp (phút)')} hint={t('Hủy sát hơn cần quyền quản lý và lý do.')}>
                {num('cancelBeforeMinutes', 2880)}
              </Field>
              <Field label={t('Nhắc gói sắp hết hạn trước (ngày)')}>{num('expiryRemindDays', 90)}</Field>
              <Field label={t('Phí chuyển nhượng gói gợi ý (đồng)')}>{num('transferFee', 100_000_000)}</Field>
              <Field label={t('Tỷ lệ hoàn khi hủy gói (%)')} hint={t('Phần trăm giá trị còn lại được ghi có khi hủy gói.')}>
                {num('refundPercent', 100)}
              </Field>
              <Field label={t('Giảm giá tối đa không cần quản lý (%)')} hint={t('Lễ tân, thu ngân giảm quá mức này sẽ bị chặn; quản lý và chủ phòng tập không giới hạn.')}>
                {num('maxDiscountPercent', 100)}
              </Field>
            </div>
            <Field label={t('Ngày nghỉ lễ')} hint={t('Mỗi dòng một ngày dạng YYYY-MM-DD. Khi sinh lịch lớp nhóm sẽ bỏ qua các ngày này.')}>
              <textarea
                className="min-h-24 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                defaultValue={pol.holidays.join('\n')}
                onBlur={(e) => setPol({ ...pol, holidays: e.target.value.split(/\s+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) })}
              />
            </Field>
          </div>
        </Card>
        <Card tour="settings-bank" title={t('Tài khoản nhận chuyển khoản')}>
          <p className="mb-3 text-sm text-slate-500">{t('Khi thu tiền bằng chuyển khoản, màn thu tiền hiện mã VietQR đúng số tiền. Mã tạo ngay trên máy, không cần mạng.')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Ngân hàng')}>
              <Select value={f.bankBin} onChange={(e) => setF({ ...f, bankBin: e.target.value })}>
                <option value="">{t('Chưa chọn')}</option>
                {VN_BANKS.map((b) => (
                  <option key={b.bin} value={b.bin}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Số tài khoản')}>
              <Input value={f.bankAccountNo} onChange={(e) => setF({ ...f, bankAccountNo: e.target.value.trim() })} />
            </Field>
            <Field label={t('Tên chủ tài khoản')} className="sm:col-span-2">
              <Input value={f.bankAccountName} onChange={(e) => setF({ ...f, bankAccountName: e.target.value.toUpperCase() })} />
            </Field>
          </div>
        </Card>
        <Card title={t('In phiếu thu')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Khổ giấy máy in nhiệt')}>
              <Select value={f.paperWidth} onChange={(e) => setF({ ...f, paperWidth: e.target.value as '80' | '58' })}>
                <option value="80">80 mm (K80)</option>
                <option value="58">58 mm (K58)</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={f.autoPrint} onChange={(e) => setF({ ...f, autoPrint: e.target.checked })} /> {t('Tự in phiếu thu sau khi lưu')}
            </label>
            <Field label={t('Lời chào cuối phiếu')} className="sm:col-span-2">
              <Input value={f.receiptFooter} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------- tài khoản
function Account() {
  const me = useApp((s) => s.me)!;
  const [f, setF] = useState({ current: '', next: '', next2: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.next !== f.next2) return toast(t('Hai mật khẩu không khớp'), 'error');
    setBusy(true);
    try {
      await api.post('/auth/password', { current: f.current, next: f.next });
      setF({ current: '', next: '', next2: '' });
      toast(t('Đã đổi mật khẩu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Đổi mật khẩu · {name}', { name: `${me.fullName} (@${me.username})` })}>
      <div className="space-y-3">
        <Field label={t('Mật khẩu hiện tại')}>
          <Input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t('Mật khẩu mới')}>
          <Input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu mới')}>
          <Input type="password" value={f.next2} onChange={(e) => setF({ ...f, next2: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button onClick={save} loading={busy} disabled={!f.current || f.next.length < 8}>
          {t('Đổi mật khẩu')}
        </Button>
      </div>
    </Card>
  );
}

// ---------- sao lưu: tự động hằng ngày, trước nâng cấp, khi thoát; chủ phòng tập bấm sao lưu ngay
function Backups() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['backups'], queryFn: () => api.get<{ list: { name: string; size: number; createdAt: number }[]; lastAt: number | null }>('/backups') });
  const [busy, setBusy] = useState(false);
  const now = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ file: string }>('/backups');
      toast(t('Đã sao lưu: {file}', { file: r.file }));
      void qc.invalidateQueries({ queryKey: ['backups'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t('Sao lưu dữ liệu')} actions={<Button onClick={now} loading={busy}>{t('Sao lưu ngay')}</Button>}>
      <p className="mb-3 text-sm text-slate-500">
        {t('Phần mềm tự sao lưu mỗi ngày, trước khi nâng cấp và khi thoát. Bản sao lưu nằm trong thư mục backups của thư mục dữ liệu; nên chép định kỳ ra ổ khác hoặc USB.')}
      </p>
      {!q.data ? (
        <Loading />
      ) : q.data.list.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chưa có bản sao lưu nào.')}</p>
      ) : (
        <table className="w-full text-sm tabular">
          <tbody className="divide-y divide-slate-100">
            {q.data.list.map((b) => (
              <tr key={b.name}>
                <td className="py-1.5 pr-3 font-mono text-xs">{b.name}</td>
                <td className="pr-3 text-slate-500">{fmtDateTime(b.createdAt)}</td>
                <td className="text-right text-slate-500">{fmtNum(Math.round(b.size / 1024))} KB</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
