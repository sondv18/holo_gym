// SPDX-License-Identifier: GPL-3.0-or-later
// Hồ sơ hội viên: gói tập (bán, gia hạn, bảo lưu, chuyển nhượng, nâng, hủy), check-in, lớp đã đặt, PT, tiền (phải thu, phiếu),
// chỉ số cơ thể (khi đồng ý), tủ đồ, hàng đã mua; đổi mã thẻ.
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  BOOKING_LABELS,
  CHARGE_KIND_LABELS,
  MEMBER_STATUS_LABELS,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  PT_LABELS,
  minToHm,
  type MemberDetailDto,
  type MembershipDto,
  type PayMethod,
  type PtSessionDto,
} from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd, todayIso } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { printUrl } from '../lib/print.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, Tabs, cx } from '../components/ui.tsx';
import { QrImage } from '../components/QrImage.tsx';
import { BOOKING_COLORS, MemberForm, MembershipActions, MsBadge, PT_COLORS, PtModal, ReasonDialog, ReceiptDialog, SellDialog, msUsage, parseMoney, useAct } from '../components/gym.tsx';
import { MEMBER_COLORS } from './Members.tsx';

type Dlg = null | 'edit' | 'sell' | 'receipt' | 'refund' | 'adjust' | 'metric' | 'card' | { voidCharge: string } | { voidPay: string };
type Tab = 'plans' | 'visits' | 'money' | 'body' | 'other';

export default function MemberDetail() {
  const { id = '' } = useParams();
  const can = useApp((s) => s.can);
  const { busy, run } = useAct();
  const [tab, setTab] = useState<Tab>('plans');
  const [dlg, setDlg] = useState<Dlg>(null);
  const [pt, setPt] = useState<PtSessionDto | null>(null);
  const q = useQuery({ queryKey: ['member', id], queryFn: () => api.get<MemberDetailDto>(`/members/${id}`) });
  if (!q.data) return <Loading />;
  const d = q.data;
  const m = d.member;
  const live = d.memberships.filter((x) => x.status === 'active' && x.state !== 'expired' && x.state !== 'used_up');
  const close = () => setDlg(null);

  return (
    <div>
      <PageHeader
        back={
          <Link to="/members" className="text-sm text-slate-500 hover:underline">
            ← {t('Hội viên')}
          </Link>
        }
        title={
          <span>
            {m.name} <span className="text-base text-slate-400">{m.code}</span> <Badge color={MEMBER_COLORS[m.status]}>{t(MEMBER_STATUS_LABELS[m.status])}</Badge>
          </span>
        }
        subtitle={[m.phone, m.birthDay && t('Sinh {d}', { d: fmtDate(m.birthDay) }), m.emergencyName && t('Khẩn cấp: {n} {p}', { n: m.emergencyName, p: m.emergencyPhone })].filter(Boolean).join(' · ')}
        actions={
          <div className="flex flex-wrap gap-2">
            {can('membership.sell') && <Button onClick={() => setDlg('sell')}>{t('Bán gói')}</Button>}
            {can('fee.collect') && (
              <Button variant="outline" onClick={() => setDlg('receipt')}>
                {t('Thu tiền')}
              </Button>
            )}
            {can('member.manage') && (
              <Button variant="outline" onClick={() => setDlg('edit')}>
                {t('Sửa')}
              </Button>
            )}
          </div>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Card className="sm:row-span-2">
          <div className="flex flex-wrap items-center gap-3">
            <QrImage text={m.cardCode} size={96} />
            <div className="min-w-0">
              <div className="text-xs text-slate-500">{t('Mã thẻ')}</div>
              <div className="break-all font-mono text-base font-semibold">{m.cardCode}</div>
              {can('member.manage') && (
                <Button size="xs" variant="ghost" onClick={() => setDlg('card')}>
                  {t('Đổi thẻ')}
                </Button>
              )}
            </div>
          </div>
        </Card>
        <Card>
          <div className="text-xs text-slate-500">{t('Phải thu')}</div>
          <div className="text-xl font-semibold tabular">{fmtVnd(d.totals.charged)}</div>
        </Card>
        <Card>
          <div className="text-xs text-slate-500">{t('Đã thu')}</div>
          <div className="text-xl font-semibold tabular">{fmtVnd(d.totals.paid - d.totals.refunded)}</div>
        </Card>
        <Card>
          <div className="text-xs text-slate-500">{d.totals.balance >= 0 ? t('Còn nợ') : t('Đang dư')}</div>
          <div className={cx('text-xl font-semibold tabular', d.totals.balance > 0 && 'text-red-700', d.totals.balance < 0 && 'text-emerald-700')}>{fmtVnd(Math.abs(d.totals.balance))}</div>
          <div className="mt-1 flex gap-1">
            {d.totals.balance < 0 && can('fee.refund') && (
              <Button size="xs" variant="outline" onClick={() => setDlg('refund')}>
                {t('Hoàn tiền')}
              </Button>
            )}
            {can('fee.void') && (
              <Button size="xs" variant="ghost" onClick={() => setDlg('adjust')}>
                {t('Điều chỉnh')}
              </Button>
            )}
          </div>
        </Card>
      </div>
      {m.note && <p className="mb-3 text-sm text-slate-600">{m.note}</p>}
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'plans', label: t('Gói tập ({n})', { n: live.length }) },
          { id: 'visits', label: t('Lượt vào, lớp, PT') },
          { id: 'money', label: t('Tiền') },
          { id: 'body', label: t('Chỉ số cơ thể') },
          { id: 'other', label: t('Tủ đồ, mua hàng') },
        ]}
      />
      {tab === 'plans' && (
        <Card>
          <div className="divide-y divide-slate-100">
            {d.memberships.map((x) => (
              <MsRow key={x.id} x={x} d={d} />
            ))}
            {d.memberships.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Hội viên chưa có gói tập.')}</p>}
          </div>
        </Card>
      )}
      {tab === 'visits' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title={t('Lượt vào gần đây')}>
            <div className="divide-y divide-slate-100">
              {d.checkins.map((c) => (
                <div key={c.id} className={cx('py-1.5 text-sm', c.status === 'void' && 'text-slate-400 line-through')}>
                  <span className="tabular">{fmtDateTime(c.at)}</span> · {c.planName}
                  {!c.counted && c.status === 'ok' && <span className="text-xs text-slate-500"> · {t('không trừ lượt')}</span>}
                </div>
              ))}
              {d.checkins.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có lượt vào.')}</p>}
            </div>
          </Card>
          <Card title={t('Lớp nhóm đã đặt')}>
            <div className="divide-y divide-slate-100">
              {d.bookings.map((b) => (
                <div key={b.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className="flex-1">
                    {fmtDate(b.day)} {minToHm(b.startMin)} · {b.className}
                  </span>
                  <Badge color={BOOKING_COLORS[b.status]}>{t(BOOKING_LABELS[b.status])}</Badge>
                </div>
              ))}
              {d.bookings.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa đặt lớp nào.')}</p>}
            </div>
          </Card>
          <Card title={t('Buổi PT')}>
            <div className="divide-y divide-slate-100">
              {d.pt.map((p) => (
                <button key={p.id} type="button" onClick={() => setPt(p)} className="flex w-full items-center gap-2 py-1.5 text-left text-sm hover:bg-slate-50">
                  <span className="flex-1">
                    {fmtDate(p.day)} {minToHm(p.startMin)} · {p.trainerName}
                  </span>
                  <Badge color={PT_COLORS[p.status]}>{t(PT_LABELS[p.status])}</Badge>
                </button>
              ))}
              {d.pt.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có buổi PT.')}</p>}
            </div>
          </Card>
        </div>
      )}
      {tab === 'money' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t('Khoản phải thu')}>
            <div className="divide-y divide-slate-100">
              {d.charges.map((c) => (
                <div key={c.id} className={cx('flex items-center gap-2 py-2 text-sm', c.status === 'void' && 'text-slate-400 line-through')}>
                  <div className="flex-1">
                    <div>
                      {t(CHARGE_KIND_LABELS[c.kind])}
                      {c.membershipCode && <span className="text-slate-500"> · {c.membershipCode}</span>}
                    </div>
                    <div className="text-xs text-slate-500">
                      {fmtDate(c.day)}
                      {c.discount > 0 && ` · ${t('Giảm {a}: {r}', { a: fmtVnd(c.discount), r: c.discountReason })}`}
                      {c.note && ` · ${c.note}`}
                      {c.voidReason && ` · ${t('Hủy: {r}', { r: c.voidReason })}`}
                    </div>
                  </div>
                  <span className="w-28 text-right tabular">{fmtVnd(c.net)}</span>
                  {c.status === 'open' && can('fee.void') && (
                    <Button size="xs" variant="ghost" onClick={() => setDlg({ voidCharge: c.id })}>
                      {t('Hủy')}
                    </Button>
                  )}
                </div>
              ))}
              {d.charges.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có khoản phải thu.')}</p>}
            </div>
          </Card>
          <Card title={t('Phiếu thu, phiếu chi')}>
            <div className="divide-y divide-slate-100">
              {d.payments.map((p) => (
                <div key={p.id} className={cx('flex items-center gap-2 py-2 text-sm', p.status === 'void' && 'text-slate-400 line-through')}>
                  <div className="flex-1">
                    <div>
                      {p.code} · {p.kind === 'receipt' ? t('Thu') : t('Hoàn')} {t(PAY_METHOD_LABELS[p.method])}
                    </div>
                    <div className="text-xs text-slate-500">
                      {fmtDate(p.day)} · {p.createdBy}
                      {p.note && ` · ${p.note}`}
                      {p.voidReason && ` · ${t('Hủy: {r}', { r: p.voidReason })}`}
                    </div>
                  </div>
                  <span className={cx('w-28 text-right tabular', p.kind === 'refund' && 'text-red-700')}>
                    {p.kind === 'refund' ? '−' : ''}
                    {fmtVnd(p.amount)}
                  </span>
                  <Button size="xs" variant="ghost" onClick={() => void printUrl(`/print/receipt/${p.id}`)}>
                    {t('In')}
                  </Button>
                  {p.status === 'done' && can('fee.void') && (
                    <Button size="xs" variant="ghost" onClick={() => setDlg({ voidPay: p.id })}>
                      {t('Hủy')}
                    </Button>
                  )}
                </div>
              ))}
              {d.payments.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có phiếu nào.')}</p>}
            </div>
          </Card>
        </div>
      )}
      {tab === 'body' && (
        <Card actions={can('member.manage') && m.metricsConsent && <Button size="sm" onClick={() => setDlg('metric')}>{t('+ Ghi chỉ số')}</Button>}>
          {!m.metricsConsent ? (
            <p className="text-sm text-slate-500">{t('Hội viên chưa đồng ý ghi chỉ số cơ thể. Bật ô đồng ý trong hồ sơ nếu hội viên muốn theo dõi.')}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              <div className="flex gap-3 py-1 text-xs font-semibold text-slate-500">
                <span className="w-24">{t('Ngày')}</span>
                <span className="w-24 text-right">{t('Cân nặng (kg)')}</span>
                <span className="w-24 text-right">{t('Mỡ (%)')}</span>
                <span className="w-24 text-right">{t('Cơ (kg)')}</span>
                <span className="w-24 text-right">{t('Vòng eo (cm)')}</span>
                <span className="flex-1">{t('Ghi chú')}</span>
              </div>
              {d.metrics.map((x) => (
                <div key={x.id} className="flex items-center gap-3 py-1.5 text-sm tabular">
                  <span className="w-24">{fmtDate(x.day)}</span>
                  <span className="w-24 text-right">{x.weight ?? '—'}</span>
                  <span className="w-24 text-right">{x.bodyFat ?? '—'}</span>
                  <span className="w-24 text-right">{x.muscle ?? '—'}</span>
                  <span className="w-24 text-right">{x.waist ?? '—'}</span>
                  <span className="flex-1 text-slate-600">{x.note}</span>
                  {can('member.manage') && (
                    <Button size="xs" variant="ghost" loading={busy} onClick={() => void run(() => api.del(`/metrics/${x.id}`), t('Đã xóa'))}>
                      {t('Xóa')}
                    </Button>
                  )}
                </div>
              ))}
              {d.metrics.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa ghi chỉ số nào.')}</p>}
            </div>
          )}
        </Card>
      )}
      {tab === 'other' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t('Tủ đồ')}>
            <div className="divide-y divide-slate-100">
              {d.lockers.map((r) => (
                <div key={r.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span className="flex-1">
                    {t('Tủ {c}', { c: r.lockerCode })} · {fmtDate(r.from)} → {fmtDate(r.until)}
                  </span>
                  <span className="tabular">{fmtVnd(r.fee)}</span>
                  <Badge color={r.status === 'active' ? 'blue' : 'slate'}>{r.status === 'active' ? t('Đang thuê') : t('Đã trả')}</Badge>
                </div>
              ))}
              {d.lockers.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa thuê tủ đồ.')}</p>}
            </div>
          </Card>
          <Card title={t('Hàng đã mua')}>
            <div className="divide-y divide-slate-100">
              {d.sales.map((s) => (
                <div key={s.id} className={cx('flex items-center gap-2 py-1.5 text-sm', s.status === 'void' && 'text-slate-400 line-through')}>
                  <span className="flex-1">
                    {fmtDate(s.day)} · {s.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
                  </span>
                  <span className="tabular">{fmtVnd(s.total)}</span>
                </div>
              ))}
              {d.sales.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa mua hàng.')}</p>}
            </div>
          </Card>
        </div>
      )}

      {dlg === 'edit' && <MemberForm m={m} onClose={close} />}
      {dlg === 'sell' && <SellDialog member={m} onClose={close} />}
      {dlg === 'receipt' && <ReceiptDialog memberId={m.id} balance={d.totals.balance} onClose={close} />}
      {dlg === 'refund' && <RefundDialog memberId={m.id} max={-d.totals.balance} onClose={close} />}
      {dlg === 'adjust' && <AdjustDialog memberId={m.id} onClose={close} />}
      {dlg === 'metric' && <MetricDialog memberId={m.id} onClose={close} />}
      {dlg === 'card' && <CardDialog memberId={m.id} current={m.cardCode} onClose={close} />}
      {dlg && typeof dlg === 'object' && 'voidCharge' in dlg && (
        <ReasonDialog title={t('Hủy khoản phải thu')} label={t('Lý do hủy')} danger busy={busy} onClose={close} onSubmit={async (reason) => (await run(() => api.post(`/fees/charges/${dlg.voidCharge}/void`, { reason }), t('Đã hủy khoản phải thu'))) && close()} />
      )}
      {dlg && typeof dlg === 'object' && 'voidPay' in dlg && (
        <ReasonDialog title={t('Hủy phiếu')} label={t('Lý do hủy')} danger busy={busy} onClose={close} onSubmit={async (reason) => (await run(() => api.post(`/fees/payments/${dlg.voidPay}/void`, { reason }), t('Đã hủy phiếu'))) && close()}>
          <p className="text-sm text-slate-600">{t('Chỉ hủy được phiếu trong ngày chưa kiểm két. Ngày đã chốt thì lập phiếu điều chỉnh.')}</p>
        </ReasonDialog>
      )}
      {pt && <PtModal p={pt} onClose={() => setPt(null)} />}
    </div>
  );
}

function MsRow({ x, d }: { x: MembershipDto; d: MemberDetailDto }) {
  return (
    <div className={cx('flex flex-wrap items-center gap-3 py-2', (x.status !== 'active' || x.state === 'expired') && 'opacity-70')}>
      <div className="min-w-64 flex-1">
        <div className="font-medium">
          {x.planName} <span className="text-xs text-slate-400">{x.code}</span> <MsBadge m={x} />
        </div>
        <div className="text-xs text-slate-500">
          {msUsage(x)}
          {x.trainerName && ` · PT ${x.trainerName}`}
          {x.freezes.length > 0 && ` · ${t('Bảo lưu {n}/{m} ngày', { n: x.freezeDaysUsed, m: x.maxFreezeDays })}`}
          {x.endReason && ` · ${x.endReason}`}
        </div>
      </div>
      <div className="w-28 text-right text-sm tabular">{fmtVnd(x.net)}</div>
      <MembershipActions m={x} member={d.member} />
    </div>
  );
}

function RefundDialog({ memberId, max, onClose }: { memberId: string; max: number; onClose: () => void }) {
  const { busy, run } = useAct();
  const [key] = useState(newKey);
  const [amount, setAmount] = useState(max);
  const [method, setMethod] = useState<PayMethod>('cash');
  return (
    <ReasonDialog
      title={t('Hoàn tiền cho hội viên')}
      label={t('Lý do hoàn tiền')}
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => (await run(() => api.post('/fees/refunds', { clientKey: key, memberId, amount, method, reason }), t('Đã lập phiếu chi hoàn tiền'))) && onClose()}
    >
      <p className="text-sm text-slate-600">{t('Hội viên đang dư {a}. Chỉ hoàn được tối đa số dư này.', { a: fmtVnd(max) })}</p>
      <Field label={t('Số tiền hoàn')}>
        <Input inputMode="numeric" value={amount ? amount.toLocaleString('vi-VN') : ''} onChange={(e) => setAmount(parseMoney(e.target.value))} />
      </Field>
      <Field label={t('Hình thức')}>
        <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
          {PAY_METHODS.map((pm) => (
            <option key={pm} value={pm}>
              {t(PAY_METHOD_LABELS[pm])}
            </option>
          ))}
        </Select>
      </Field>
    </ReasonDialog>
  );
}

function AdjustDialog({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { busy, run } = useAct();
  const [amount, setAmount] = useState('');
  return (
    <ReasonDialog
      title={t('Điều chỉnh công nợ')}
      label={t('Lý do điều chỉnh')}
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => (await run(() => api.post('/fees/adjust', { memberId, membershipId: null, amount: parseMoney(amount), reason }), t('Đã điều chỉnh'))) && onClose()}
    >
      <Field label={t('Số tiền (dương = thu thêm, âm = giảm nợ)')}>
        <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="-200000" />
      </Field>
    </ReasonDialog>
  );
}

function CardDialog({ memberId, current, onClose }: { memberId: string; current: string; onClose: () => void }) {
  const { busy, run } = useAct();
  const [code, setCode] = useState('');
  return (
    <ReasonDialog
      title={t('Đổi mã thẻ hội viên')}
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => (await run(() => api.put(`/members/${memberId}/card`, { cardCode: code.trim(), reason }), t('Đã đổi thẻ'))) && onClose()}
    >
      <p className="text-sm text-slate-600">{t('Thẻ cũ {c} hết dùng được ngay khi đổi.', { c: current })}</p>
      <Field label={t('Mã thẻ mới')}>
        <Input value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
      </Field>
    </ReasonDialog>
  );
}

function MetricDialog({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { busy, run } = useAct();
  const [f, setF] = useState({ day: todayIso(), weight: '', bodyFat: '', muscle: '', waist: '', note: '' });
  const num = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : null);
  const save = async () =>
    (await run(() => api.post(`/members/${memberId}/metrics`, { day: f.day, weight: num(f.weight), bodyFat: num(f.bodyFat), muscle: num(f.muscle), waist: num(f.waist), note: f.note }), t('Đã lưu chỉ số'))) && onClose();
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Ghi chỉ số cơ thể')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Ngày')}>
          <Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        </Field>
        <Field label={t('Cân nặng (kg)')}>
          <Input inputMode="decimal" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} />
        </Field>
        <Field label={t('Mỡ (%)')}>
          <Input inputMode="decimal" value={f.bodyFat} onChange={(e) => setF({ ...f, bodyFat: e.target.value })} />
        </Field>
        <Field label={t('Cơ (kg)')}>
          <Input inputMode="decimal" value={f.muscle} onChange={(e) => setF({ ...f, muscle: e.target.value })} />
        </Field>
        <Field label={t('Vòng eo (cm)')}>
          <Input inputMode="decimal" value={f.waist} onChange={(e) => setF({ ...f, waist: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú')}>
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
