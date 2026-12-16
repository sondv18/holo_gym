// SPDX-License-Identifier: GPL-3.0-or-later
// Thành phần dùng chung của phòng tập: chọn hội viên, biểu mẫu hội viên / lớp, bán gói, thao tác gói
// (bảo lưu, chuyển nhượng, nâng gói, hủy), hộp thoại buổi lớp (đặt chỗ, điểm danh), hẹn / xác nhận PT, phiếu thu.
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BOOKING_LABELS,
  GENDER_LABELS,
  GENDERS,
  MEMBER_STATUS_LABELS,
  MEMBER_STATUSES,
  MS_STATE_LABELS,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  PLAN_KIND_LABELS,
  PT_LABELS,
  minToHm,
  type BookingDto,
  type BranchDto,
  type ClassDto,
  type MemberDto,
  type MembershipDto,
  type PatternItem,
  type PayMethod,
  type PaymentDto,
  type PlanDto,
  type Policy,
  type PtSessionDto,
  type RoomDto,
  type SessionDetailDto,
  type StaffDto,
} from '@gym/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd, todayIso } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { printUrl } from '../lib/print.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Field, Input, Loading, Modal, Select, Textarea, cx } from './ui.tsx';
import { QrImage } from './QrImage.tsx';

export const WEEKDAYS: Record<number, string> = { 1: 'Thứ 2', 2: 'Thứ 3', 3: 'Thứ 4', 4: 'Thứ 5', 5: 'Thứ 6', 6: 'Thứ 7', 7: 'Chủ nhật' };
export const STATE_COLORS: Record<string, string> = {
  pending: 'amber',
  valid: 'emerald',
  frozen: 'blue',
  used_up: 'red',
  expired: 'slate',
  transferred: 'violet',
  upgraded: 'violet',
  cancelled: 'slate',
};
export const BOOKING_COLORS: Record<string, string> = { booked: 'blue', cancelled: 'slate', attended: 'emerald', no_show: 'red' };
export const PT_COLORS: Record<string, string> = { scheduled: 'blue', done: 'emerald', no_show: 'red', cancelled: 'slate' };
export const CLASS_STATUS_LABELS: Record<string, string> = { open: 'Đang mở', finished: 'Đã kết thúc', cancelled: 'Đã hủy' };
export const CLASS_COLORS: Record<string, string> = { open: 'emerald', finished: 'blue', cancelled: 'slate' };

/** Số tiền nhập tay: bỏ dấu chấm / phẩy ngăn cách. */
export const parseMoney = (s: string): number => Number(s.replace(/[^\d-]/g, '')) || 0;
export const moneyStr = (n: number) => (n ? n.toLocaleString('vi-VN') : '');

/** Chạy một thao tác gọi API: bật trạng thái chờ, báo lỗi, tải lại dữ liệu liên quan. */
export function useAct() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      if (ok) toast(ok, 'ok');
      for (const k of [
        'sessions',
        'session',
        'classes',
        'class',
        'pt',
        'memberships',
        'expiring',
        'members',
        'member',
        'checkins',
        'entry',
        'debts',
        'payments',
        'plans',
        'rooms',
        'branches',
        'products',
        'sales',
        'lockers',
        'cash',
        'audit',
      ])
        void qc.invalidateQueries({ queryKey: [k] });
      return r;
    } catch (e) {
      toast(errMsg(e), 'error');
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** Danh mục dùng cho các ô chọn. */
export function useCatalog() {
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api.get<PlanDto[]>('/plans') });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api.get<BranchDto[]>('/branches') });
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api.get<RoomDto[]>('/rooms') });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  return {
    plans: plans.data ?? [],
    branches: branches.data ?? [],
    rooms: rooms.data ?? [],
    staff: (staff.data ?? []).filter((s) => s.active),
    trainers: (staff.data ?? []).filter((s) => s.isTrainer && s.active),
    ready: !!plans.data && !!branches.data && !!rooms.data && !!staff.data,
  };
}

export function usePolicy() {
  return useQuery({ queryKey: ['policy'], queryFn: () => api.get<Policy>('/policy') }).data;
}

/** Hộp thoại nhập lý do (hủy, đổi, hoàn…), có thể thêm ô khác qua children. */
export function ReasonDialog({
  title,
  label,
  onClose,
  onSubmit,
  busy,
  children,
  danger,
  optional,
}: {
  title: ReactNode;
  label?: string;
  onClose: () => void;
  onSubmit: (reason: string) => void;
  busy?: boolean;
  children?: ReactNode;
  danger?: boolean;
  optional?: boolean;
}) {
  const [reason, setReason] = useState('');
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={!optional && !reason.trim()} onClick={() => onSubmit(reason.trim())}>
            {t('Xác nhận')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {children}
        <Field label={label ?? t('Lý do')}>
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
        <p className="text-xs text-slate-500">{t('Lý do được ghi vào nhật ký thao tác cùng tên người làm và thời điểm.')}</p>
      </div>
    </Modal>
  );
}

export function MsBadge({ m }: { m: Pick<MembershipDto, 'state'> }) {
  return <Badge color={STATE_COLORS[m.state]}>{t(MS_STATE_LABELS[m.state])}</Badge>;
}

/** Dòng mô tả lượt / hạn của một gói. */
export function msUsage(m: MembershipDto): string {
  const left = m.visitsLeft === null ? t('Không giới hạn lượt') : t('Còn {n}/{t} buổi', { n: m.visitsLeft, t: m.visitsTotal });
  return `${left} · ${fmtDate(m.startDay)} → ${fmtDate(m.endDay)}`;
}

// ---------------------------------------------------------------- hội viên

/** Ô tìm và chọn hội viên (tên, SĐT, mã thẻ). */
export function MemberPicker({ value, onChange, exclude, autoFocus }: { value: MemberDto | null; onChange: (m: MemberDto | null) => void; exclude?: string; autoFocus?: boolean }) {
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['members', 'pick', q], queryFn: () => api.get<MemberDto[]>(`/members?q=${encodeURIComponent(q)}`), enabled: q.trim().length >= 2 });
  if (value)
    return (
      <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm">
        <span className="flex-1">
          <b>{value.name}</b> <span className="text-xs text-slate-400">{value.code}</span> {value.phone}
        </span>
        <Button size="xs" variant="ghost" onClick={() => onChange(null)}>
          {t('Đổi')}
        </Button>
      </div>
    );
  return (
    <div>
      <Input placeholder={t('Tìm tên, mã, số điện thoại…')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} />
      {q.trim().length >= 2 && (
        <div className="mt-1 max-h-48 overflow-y-auto rounded-md border border-slate-200">
          {(list.data ?? [])
            .filter((m) => m.id !== exclude)
            .slice(0, 20)
            .map((m) => (
              <button key={m.id} type="button" className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-50" onClick={() => onChange(m)}>
                {m.name} <span className="text-xs text-slate-400">{m.code}</span> {m.phone}
              </button>
            ))}
          {list.data?.length === 0 && <div className="px-3 py-2 text-sm text-slate-500">{t('Không tìm thấy')}</div>}
        </div>
      )}
    </div>
  );
}

export function MemberForm({ m, onClose, onSaved }: { m: MemberDto | null; onClose: () => void; onSaved?: (m: MemberDto) => void }) {
  const cat = useCatalog();
  const me = useApp((s) => s.me);
  const { busy, run } = useAct();
  const [f, setF] = useState({
    name: m?.name ?? '',
    gender: (m?.gender ?? '') as (typeof GENDERS)[number],
    birthDay: m?.birthDay ?? '',
    phone: m?.phone ?? '',
    email: m?.email ?? '',
    emergencyName: m?.emergencyName ?? '',
    emergencyPhone: m?.emergencyPhone ?? '',
    branchId: m?.branchId ?? me?.branchId ?? '',
    source: m?.source ?? '',
    metricsConsent: m?.metricsConsent ?? false,
    status: m?.status ?? 'lead',
    note: m?.note ?? '',
  });
  const save = async () => {
    const body = { ...f, branchId: f.branchId || null };
    const r = await run(() => (m ? api.put<MemberDto>(`/members/${m.id}`, body) : api.post<MemberDto>('/members', body)), t('Đã lưu hội viên'));
    if (r) {
      onSaved?.(r);
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={m ? t('Sửa hội viên {c}', { c: m.code }) : t('Thêm hội viên')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy} disabled={!f.name.trim()} onClick={() => void save()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Họ tên')} className="sm:col-span-2">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        <Field label={t('Giới tính')}>
          <Select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value as typeof f.gender })}>
            {GENDERS.map((g) => (
              <option key={g} value={g}>
                {t(GENDER_LABELS[g]!)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số điện thoại')}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label={t('Ngày sinh')}>
          <Input type="date" value={f.birthDay} onChange={(e) => setF({ ...f, birthDay: e.target.value })} />
        </Field>
        <Field label={t('Email')}>
          <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label={t('Người liên hệ khẩn cấp')}>
          <Input value={f.emergencyName} onChange={(e) => setF({ ...f, emergencyName: e.target.value })} />
        </Field>
        <Field label={t('SĐT khẩn cấp')}>
          <Input value={f.emergencyPhone} onChange={(e) => setF({ ...f, emergencyPhone: e.target.value })} />
        </Field>
        <Field label={t('Chi nhánh')}>
          <Select value={f.branchId} disabled={!!me?.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>
            <option value="">{t('Mọi chi nhánh')}</option>
            {cat.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Nguồn biết đến')}>
          <Input value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} placeholder="Facebook, bạn giới thiệu…" />
        </Field>
        <Field label={t('Trạng thái')}>
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as typeof f.status })}>
            {MEMBER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(MEMBER_STATUS_LABELS[s])}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" checked={f.metricsConsent} onChange={(e) => setF({ ...f, metricsConsent: e.target.checked })} />
          {t('Đồng ý ghi chỉ số cơ thể')}
        </label>
        <Field label={t('Ghi chú')} className="sm:col-span-3">
          <Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- bán gói

export function SellDialog({ member, renewOf, onClose }: { member: MemberDto; renewOf?: MembershipDto; onClose: () => void }) {
  const cat = useCatalog();
  const { busy, run } = useAct();
  const [key] = useState(newKey);
  const nextDay = (d: string) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + 1);
    return x.toISOString().slice(0, 10);
  };
  const today = todayIso();
  const [f, setF] = useState({
    planId: renewOf?.planId ?? '',
    startDay: renewOf && renewOf.endDay >= today ? nextDay(renewOf.endDay) : today,
    trainerId: renewOf?.trainerId ?? '',
    sellerId: '',
    discount: 0,
    discountReason: '',
    note: '',
  });
  const [done, setDone] = useState<MembershipDto | null>(null);
  const plan = cat.plans.find((p) => p.id === f.planId);
  const save = async () => {
    const r = await run(
      () => api.post<MembershipDto>('/memberships', { clientKey: key, memberId: member.id, ...f, trainerId: plan?.kind === 'pt' ? f.trainerId || null : null, sellerId: f.sellerId || null }),
      t('Đã bán gói'),
    );
    if (r) setDone(r);
  };
  if (done) return <ReceiptDialog memberId={member.id} balance={done.net} membershipId={done.id} onClose={onClose} />;
  return (
    <Modal
      open
      onClose={onClose}
      title={renewOf ? t('Gia hạn gói cho {n}', { n: member.name }) : t('Bán gói cho {n}', { n: member.name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy} disabled={!plan || (f.discount > 0 && !f.discountReason.trim())} onClick={() => void save()}>
            {t('Bán gói')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t('Gói tập')}>
          <Select value={f.planId} onChange={(e) => setF({ ...f, planId: e.target.value })} autoFocus>
            <option value="">{t('Chọn gói')}</option>
            {cat.plans
              .filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {fmtVnd(p.price)}
                </option>
              ))}
          </Select>
        </Field>
        {plan && (
          <p className="text-sm text-slate-600">
            {t(PLAN_KIND_LABELS[plan.kind])} · {t('{d} ngày', { d: plan.days })}
            {plan.kind !== 'time' && ` · ${t('{n} buổi', { n: plan.visits })}`}
            {plan.branchName && ` · ${plan.branchName}`}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Ngày kích hoạt')}>
            <Input type="date" value={f.startDay} min={today} onChange={(e) => setF({ ...f, startDay: e.target.value })} />
          </Field>
          <Field label={t('Người bán (hoa hồng)')}>
            <Select value={f.sellerId} onChange={(e) => setF({ ...f, sellerId: e.target.value })}>
              <option value="">{t('Không tính hoa hồng')}</option>
              {cat.staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          {plan?.kind === 'pt' && (
            <Field label={t('PT phụ trách')} className="sm:col-span-2">
              <Select value={f.trainerId} onChange={(e) => setF({ ...f, trainerId: e.target.value })}>
                <option value="">{t('Chưa chọn')}</option>
                {cat.trainers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={t('Giảm giá')}>
            <Input inputMode="numeric" value={moneyStr(f.discount)} onChange={(e) => setF({ ...f, discount: parseMoney(e.target.value) })} />
          </Field>
          <Field label={t('Lý do giảm giá')}>
            <Input value={f.discountReason} onChange={(e) => setF({ ...f, discountReason: e.target.value })} />
          </Field>
        </div>
        {plan && <p className="text-right text-lg font-semibold">{t('Thành tiền {a}', { a: fmtVnd(plan.price - f.discount) })}</p>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- thao tác trên gói

export function MembershipActions({ m, member }: { m: MembershipDto; member: MemberDto }) {
  const can = useApp((s) => s.can);
  const [mode, setMode] = useState<'' | 'freeze' | 'transfer' | 'upgrade' | 'cancel' | 'renew' | 'pt'>('');
  const { busy, run } = useAct();
  const active = m.status === 'active';
  const movable = m.state === 'valid' || m.state === 'pending';
  const frozenSoon = m.freezes.some((f) => f.until >= todayIso());
  return (
    <div className="flex flex-wrap gap-1">
      {active && can('membership.sell') && (
        <Button size="xs" variant="outline" onClick={() => setMode('renew')}>
          {t('Gia hạn')}
        </Button>
      )}
      {active && m.kind === 'pt' && can('pt.manage') && m.state !== 'expired' && (
        <Button size="xs" variant="outline" onClick={() => setMode('pt')}>
          {t('Hẹn PT')}
        </Button>
      )}
      {active && can('membership.manage') && m.maxFreezeDays > m.freezeDaysUsed && m.state !== 'expired' && (
        <Button size="xs" variant="outline" onClick={() => setMode('freeze')}>
          {t('Bảo lưu')}
        </Button>
      )}
      {active && can('membership.manage') && frozenSoon && (
        <Button size="xs" variant="outline" loading={busy} onClick={() => void run(() => api.post(`/memberships/${m.id}/unfreeze`, {}), t('Đã mở bảo lưu'))}>
          {t('Tập lại')}
        </Button>
      )}
      {movable && can('membership.manage') && (
        <>
          <Button size="xs" variant="outline" onClick={() => setMode('upgrade')}>
            {t('Nâng gói')}
          </Button>
          <Button size="xs" variant="outline" onClick={() => setMode('transfer')}>
            {t('Chuyển nhượng')}
          </Button>
        </>
      )}
      {active && can('membership.cancel') && (
        <Button size="xs" variant="ghost" className="text-red-700" onClick={() => setMode('cancel')}>
          {t('Hủy gói')}
        </Button>
      )}
      {mode === 'renew' && <SellDialog member={member} renewOf={m} onClose={() => setMode('')} />}
      {mode === 'pt' && <PtDialog m={m} onClose={() => setMode('')} />}
      {mode === 'freeze' && <FreezeDialog m={m} onClose={() => setMode('')} />}
      {mode === 'transfer' && <TransferDialog m={m} onClose={() => setMode('')} />}
      {mode === 'upgrade' && <UpgradeDialog m={m} onClose={() => setMode('')} />}
      {mode === 'cancel' && <CancelMsDialog m={m} onClose={() => setMode('')} />}
    </div>
  );
}

function FreezeDialog({ m, onClose }: { m: MembershipDto; onClose: () => void }) {
  const { busy, run } = useAct();
  const [f, setF] = useState({ from: todayIso(), until: todayIso() });
  const days = Math.round((Date.parse(f.until) - Date.parse(f.from)) / 86_400_000) + 1;
  return (
    <ReasonDialog
      title={t('Bảo lưu gói {c}', { c: m.code })}
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => {
        if (await run(() => api.post(`/memberships/${m.id}/freeze`, { ...f, reason }), t('Đã bảo lưu'))) onClose();
      }}
    >
      <p className="text-sm text-slate-600">{t('Còn được bảo lưu {n} ngày. Hạn gói lùi thêm đúng số ngày bảo lưu.', { n: m.maxFreezeDays - m.freezeDaysUsed })}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Từ ngày')}>
          <Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} />
        </Field>
      </div>
      {days > 0 && <p className="text-sm">{t('{n} ngày', { n: days })}</p>}
    </ReasonDialog>
  );
}

function TransferDialog({ m, onClose }: { m: MembershipDto; onClose: () => void }) {
  const { busy, run } = useAct();
  const policy = usePolicy();
  const [key] = useState(newKey);
  const [to, setTo] = useState<MemberDto | null>(null);
  const [fee, setFee] = useState<number | null>(null);
  const [payer, setPayer] = useState<'from' | 'to'>('to');
  const feeV = fee ?? policy?.transferFee ?? 0;
  return (
    <ReasonDialog
      title={t('Chuyển nhượng gói {c}', { c: m.code })}
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => {
        if (!to) return toast(t('Chọn hội viên nhận'), 'error');
        if (await run(() => api.post(`/memberships/${m.id}/transfer`, { clientKey: key, toMemberId: to.id, fee: feeV, feePayer: payer, reason }), t('Đã chuyển nhượng'))) onClose();
      }}
    >
      <p className="text-sm text-slate-600">{t('Người nhận giữ nguyên hạn và số buổi còn lại. Người nhượng không vào bằng gói này nữa.')}</p>
      <Field label={t('Hội viên nhận')}>
        <MemberPicker value={to} onChange={setTo} exclude={m.memberId} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Phí chuyển nhượng')}>
          <Input inputMode="numeric" value={moneyStr(feeV)} onChange={(e) => setFee(parseMoney(e.target.value))} />
        </Field>
        <Field label={t('Người trả phí')}>
          <Select value={payer} onChange={(e) => setPayer(e.target.value as 'from' | 'to')}>
            <option value="to">{t('Người nhận')}</option>
            <option value="from">{t('Người nhượng')}</option>
          </Select>
        </Field>
      </div>
    </ReasonDialog>
  );
}

function UpgradeDialog({ m, onClose }: { m: MembershipDto; onClose: () => void }) {
  const cat = useCatalog();
  const { busy, run } = useAct();
  const [key] = useState(newKey);
  const [f, setF] = useState({ planId: '', sellerId: m.sellerId ?? '', trainerId: m.trainerId ?? '', discount: 0, discountReason: '' });
  const plan = cat.plans.find((p) => p.id === f.planId);
  const diff = plan ? plan.price - f.discount - m.remainingValue : 0;
  return (
    <ReasonDialog
      title={t('Nâng gói {c}', { c: m.code })}
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => {
        if (!plan) return toast(t('Chọn gói mới'), 'error');
        const r = await run(
          () => api.post(`/memberships/${m.id}/upgrade`, { clientKey: key, ...f, sellerId: f.sellerId || null, trainerId: plan.kind === 'pt' ? f.trainerId || null : null, reason }),
          t('Đã nâng gói'),
        );
        if (r) onClose();
      }}
    >
      <p className="text-sm text-slate-600">{t('Giá trị còn lại của gói đang dùng: {a}', { a: fmtVnd(m.remainingValue) })}</p>
      <Field label={t('Gói mới')}>
        <Select value={f.planId} onChange={(e) => setF({ ...f, planId: e.target.value })}>
          <option value="">{t('Chọn gói')}</option>
          {cat.plans
            .filter((p) => p.active && p.id !== m.planId)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {fmtVnd(p.price)}
              </option>
            ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Người bán (hoa hồng)')}>
          <Select value={f.sellerId} onChange={(e) => setF({ ...f, sellerId: e.target.value })}>
            <option value="">{t('Không tính hoa hồng')}</option>
            {cat.staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        {plan?.kind === 'pt' && (
          <Field label={t('PT phụ trách')}>
            <Select value={f.trainerId} onChange={(e) => setF({ ...f, trainerId: e.target.value })}>
              <option value="">{t('Chưa chọn')}</option>
              {cat.trainers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('Giảm giá')}>
          <Input inputMode="numeric" value={moneyStr(f.discount)} onChange={(e) => setF({ ...f, discount: parseMoney(e.target.value) })} />
        </Field>
        <Field label={t('Lý do giảm giá')}>
          <Input value={f.discountReason} onChange={(e) => setF({ ...f, discountReason: e.target.value })} />
        </Field>
      </div>
      {plan && <p className={cx('font-semibold', diff < 0 && 'text-red-700')}>{diff < 0 ? t('Gói mới rẻ hơn phần còn lại, không nâng được') : t('Khách trả thêm {a}', { a: fmtVnd(diff) })}</p>}
    </ReasonDialog>
  );
}

function CancelMsDialog({ m, onClose }: { m: MembershipDto; onClose: () => void }) {
  const { busy, run } = useAct();
  const policy = usePolicy();
  const [pct, setPct] = useState<number | null>(null);
  const p = pct ?? policy?.refundPercent ?? 0;
  return (
    <ReasonDialog
      title={t('Hủy gói {c}', { c: m.code })}
      danger
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => {
        if (await run(() => api.post(`/memberships/${m.id}/cancel`, { reason, refundPercent: p }), t('Đã hủy gói'))) onClose();
      }}
    >
      <p className="text-sm text-slate-600">{t('Giá trị còn lại: {a}. Phần hoàn thành tiền dư của hội viên, chi trả bằng phiếu hoàn.', { a: fmtVnd(m.remainingValue) })}</p>
      <Field label={t('Tỷ lệ hoàn (%)')}>
        <Input type="number" min={0} max={100} value={p} onChange={(e) => setPct(Number(e.target.value))} />
      </Field>
      <p className="font-semibold">{t('Ghi có {a}', { a: fmtVnd(Math.round((m.remainingValue * p) / 100)) })}</p>
    </ReasonDialog>
  );
}

// ---------------------------------------------------------------- PT

export function PtDialog({ m, onClose }: { m: MembershipDto; onClose: () => void }) {
  const cat = useCatalog();
  const { busy, run } = useAct();
  const [key] = useState(newKey);
  const [f, setF] = useState({ trainerId: m.trainerId ?? '', roomId: '', day: todayIso(), start: '18:00', minutes: 60, note: '' });
  const save = async () => {
    const r = await run(() => api.post('/pt', { clientKey: key, membershipId: m.id, ...f, trainerId: f.trainerId || null, roomId: f.roomId || null }), t('Đã hẹn buổi PT'));
    if (r) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Hẹn buổi PT · {n}', { n: m.memberName })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            {t('Hẹn lịch')}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">{t('Còn {n} buổi, đã hẹn {s} buổi chưa tập.', { n: m.visitsLeft ?? 0, s: m.ptScheduled })}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Ngày')}>
          <Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        </Field>
        <Field label={t('Giờ bắt đầu')}>
          <Input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
        </Field>
        <Field label={t('Số phút')}>
          <Input type="number" value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} />
        </Field>
        <Field label={t('Huấn luyện viên')} className="sm:col-span-2">
          <Select value={f.trainerId} onChange={(e) => setF({ ...f, trainerId: e.target.value })}>
            <option value="">{t('Chọn HLV')}</option>
            {cat.trainers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Phòng / khu tập')}>
          <Select value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value })}>
            <option value="">{t('Không chọn')}</option>
            {cat.rooms
              .filter((r) => r.active)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-3">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
      <p className="mt-2 text-xs text-slate-500">{t('Phần mềm chặn nếu HLV, phòng hoặc hội viên đã có lịch khác trùng giờ.')}</p>
    </Modal>
  );
}

export function PtModal({ p, onClose }: { p: PtSessionDto; onClose: () => void }) {
  const can = useApp((s) => s.can);
  const me = useApp((s) => s.me);
  const { busy, run } = useAct();
  const [note, setNote] = useState(p.note);
  const [cancel, setCancel] = useState(false);
  const mine = me?.role !== 'trainer' || me.staffId === p.trainerId;
  const confirm = async (status: 'done' | 'no_show') => {
    if (await run(() => api.post(`/pt/${p.id}/confirm`, { status, note }), t('Đã xác nhận buổi PT'))) onClose();
  };
  if (cancel)
    return (
      <ReasonDialog
        title={t('Hủy buổi PT')}
        danger
        busy={busy}
        onClose={() => setCancel(false)}
        onSubmit={async (reason) => {
          if (await run(() => api.post(`/pt/${p.id}/cancel`, { reason }), t('Đã hủy buổi PT'))) onClose();
        }}
      />
    );
  return (
    <Modal open onClose={onClose} title={`PT · ${p.memberName} · ${fmtDate(p.day)} ${minToHm(p.startMin)}–${minToHm(p.endMin)}`}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span>{p.trainerName}</span>
          {p.roomName && <span>· {p.roomName}</span>}
          <span>· {p.membershipCode}</span>
          <Badge color={PT_COLORS[p.status]}>{t(PT_LABELS[p.status])}</Badge>
        </div>
        {p.cancelReason && <p className="text-red-700">{t('Lý do hủy: {r}', { r: p.cancelReason })}</p>}
        {p.status === 'scheduled' && can('pt.confirm') && mine && (
          <>
            <Field label={t('Ghi chú buổi tập')}>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {p.day > todayIso() && <p className="text-xs text-amber-700">{t('Chưa đến ngày tập, chưa xác nhận được.')}</p>}
            <div className="flex flex-wrap gap-2">
              <Button loading={busy} disabled={p.day > todayIso()} onClick={() => void confirm('done')}>
                {t('Đã tập')}
              </Button>
              <Button variant="outline" loading={busy} disabled={p.day > todayIso()} onClick={() => void confirm('no_show')}>
                {t('Vắng không báo')}
              </Button>
            </div>
          </>
        )}
        {p.status === 'scheduled' && can('pt.manage') && (
          <Button size="sm" variant="ghost" className="text-red-700" onClick={() => setCancel(true)}>
            {t('Hủy buổi PT')}
          </Button>
        )}
        {p.status !== 'scheduled' && p.note && <p>{p.note}</p>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- buổi lớp

export function SessionModal({ id, onClose }: { id: string; onClose: () => void }) {
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['session', id], queryFn: () => api.get<SessionDetailDto>(`/sessions/${id}`) });
  const [mode, setMode] = useState<'view' | 'edit' | 'cancel'>('view');
  const { busy, run } = useAct();
  const [key, setKey] = useState(newKey);
  const [pick, setPick] = useState<MemberDto | null>(null);
  const [marks, setMarks] = useState<Record<string, 'attended' | 'no_show'>>({});
  if (!q.data)
    return (
      <Modal open onClose={onClose} title={t('Buổi lớp')}>
        <Loading />
      </Modal>
    );
  const s = q.data;
  if (mode === 'edit') return <SessionEdit s={s} onClose={() => setMode('view')} />;
  if (mode === 'cancel')
    return (
      <ReasonDialog
        title={t('Hủy buổi lớp')}
        danger
        busy={busy}
        onClose={() => setMode('view')}
        onSubmit={async (reason) => {
          if (await run(() => api.post(`/sessions/${s.id}/cancel`, { reason }), t('Đã hủy buổi lớp'))) setMode('view');
        }}
      >
        <p className="text-sm text-slate-600">{t('Mọi chỗ đã đặt của buổi này tự hủy, không trừ lượt.')}</p>
      </ReasonDialog>
    );
  const live = s.bookings.filter((b) => b.status !== 'cancelled');
  const book = async () => {
    if (!pick) return;
    const r = await run(() => api.post('/bookings', { clientKey: key, sessionId: s.id, memberId: pick.id }), t('Đã đặt chỗ'));
    if (r) {
      setPick(null);
      setKey(newKey());
    }
  };
  const statusOf = (b: BookingDto) => marks[b.id] ?? (b.status === 'attended' || b.status === 'no_show' ? b.status : undefined);
  const saveMarks = () =>
    run(
      () => api.put(`/sessions/${s.id}/marks`, { items: live.map((b) => ({ bookingId: b.id, status: statusOf(b) ?? 'attended' })) }),
      t('Đã lưu điểm danh'),
    );
  return (
    <Modal open onClose={onClose} wide title={`${s.className} · ${fmtDate(s.day)} ${minToHm(s.startMin)}–${minToHm(s.endMin)}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <span>{s.roomName ?? t('Chưa xếp phòng')}</span>
        <span>· {s.coachName ?? t('Chưa có HLV')}</span>
        <span>· {t('{b}/{c} chỗ', { b: s.booked, c: s.capacity })}</span>
        {s.status === 'done' && <Badge color="emerald">{t('Đã dạy')}</Badge>}
        {s.status === 'cancelled' && <Badge color="red">{t('Đã hủy')}</Badge>}
        {s.locked && <Badge color="slate">{t('Kỳ lương đã khóa')}</Badge>}
      </div>
      {s.status === 'cancelled' && <p className="mb-3 text-sm text-red-700">{t('Lý do hủy: {r}', { r: s.cancelReason ?? '' })}</p>}
      {s.status !== 'cancelled' && can('booking.manage') && s.status === 'scheduled' && (
        <div className="mb-3 flex flex-wrap items-start gap-2">
          <div className="min-w-64 flex-1">
            <MemberPicker value={pick} onChange={setPick} />
          </div>
          <Button loading={busy} disabled={!pick || s.booked >= s.capacity} onClick={() => void book()}>
            {s.booked >= s.capacity ? t('Lớp đã đủ chỗ') : t('Đặt chỗ')}
          </Button>
        </div>
      )}
      {s.bookings.length === 0 ? (
        <p className="text-sm text-slate-500">{t('Chưa có ai đặt chỗ.')}</p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {s.bookings.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <div className="min-w-40 flex-1">
                <b>{b.memberName}</b> <span className="text-xs text-slate-400">{b.memberCode}</span>
                {b.cancelReason && <span className="ml-2 text-xs text-slate-500">{b.cancelReason}</span>}
              </div>
              {b.status === 'cancelled' ? (
                <Badge color="slate">{t(BOOKING_LABELS.cancelled)}</Badge>
              ) : s.canMark ? (
                <div className="flex gap-1">
                  {(['attended', 'no_show'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setMarks({ ...marks, [b.id]: st })}
                      className={cx(
                        'rounded-md border px-2 py-1 text-xs font-medium',
                        statusOf(b) === st ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-brand-400',
                      )}
                    >
                      {t(BOOKING_LABELS[st])}
                    </button>
                  ))}
                </div>
              ) : (
                <Badge color={BOOKING_COLORS[b.status]}>{t(BOOKING_LABELS[b.status])}</Badge>
              )}
              {b.status === 'booked' && can('booking.manage') && <CancelBookingButton b={b} />}
            </div>
          ))}
        </div>
      )}
      {s.canMark && live.length > 0 && (
        <div className="mt-3 flex justify-end">
          <Button loading={busy} onClick={() => void saveMarks()}>
            {t('Lưu điểm danh')}
          </Button>
        </div>
      )}
      {can('class.manage') && s.status === 'scheduled' && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          <Button variant="outline" size="sm" onClick={() => setMode('edit')}>
            {t('Đổi lịch')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setMode('cancel')}>
            {t('Hủy buổi')}
          </Button>
        </div>
      )}
    </Modal>
  );
}

function CancelBookingButton({ b }: { b: BookingDto }) {
  const { busy, run } = useAct();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="xs" variant="ghost" onClick={() => setOpen(true)}>
        {t('Hủy chỗ')}
      </Button>
      {open && (
        <ReasonDialog
          title={t('Hủy chỗ của {n}', { n: b.memberName })}
          optional
          busy={busy}
          onClose={() => setOpen(false)}
          onSubmit={async (reason) => {
            if (await run(() => api.post(`/bookings/${b.id}/cancel`, { reason }), t('Đã hủy chỗ'))) setOpen(false);
          }}
        >
          <p className="text-xs text-slate-500">{t('Hủy sát giờ lớp cần quyền quản lý và lý do.')}</p>
        </ReasonDialog>
      )}
    </>
  );
}

function SessionEdit({ s, onClose }: { s: SessionDetailDto; onClose: () => void }) {
  const cat = useCatalog();
  const { busy, run } = useAct();
  const [f, setF] = useState({ day: s.day, start: minToHm(s.startMin), minutes: s.endMin - s.startMin, roomId: s.roomId ?? '', coachId: s.coachId ?? '', reason: '' });
  const save = async () => {
    const r = await run(() => api.put(`/sessions/${s.id}`, { ...f, roomId: f.roomId || null, coachId: f.coachId || null }), t('Đã đổi lịch'));
    if (r) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Đổi lịch buổi lớp')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Quay lại')}
          </Button>
          <Button loading={busy} disabled={!f.reason.trim()} onClick={() => void save()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Ngày')}>
          <Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        </Field>
        <Field label={t('Giờ bắt đầu')}>
          <Input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
        </Field>
        <Field label={t('Số phút')}>
          <Input type="number" value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} />
        </Field>
        <Field label={t('Phòng')} className="sm:col-span-3">
          <Select value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value })}>
            <option value="">{t('Chưa xếp phòng')}</option>
            {cat.rooms
              .filter((r) => r.active && r.branchId === s.branchId)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Huấn luyện viên')} className="sm:col-span-3">
          <Select value={f.coachId} onChange={(e) => setF({ ...f, coachId: e.target.value })}>
            <option value="">{t('Chưa có HLV')}</option>
            {cat.trainers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Lý do đổi lịch')} className="sm:col-span-3">
          <Textarea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- lớp nhóm

export function ClassForm({ c, onClose, onSaved }: { c: ClassDto | null; onClose: () => void; onSaved?: (c: ClassDto) => void }) {
  const cat = useCatalog();
  const { busy, run } = useAct();
  const me = useApp((s) => s.me);
  const [f, setF] = useState(() => ({
    code: c?.code ?? '',
    name: c?.name ?? '',
    style: c?.style ?? '',
    branchId: c?.branchId ?? me?.branchId ?? '',
    roomId: c?.roomId ?? '',
    coachId: c?.coachId ?? '',
    capacity: c?.capacity ?? 20,
    startDay: c?.startDay ?? todayIso(),
    endDay: c?.endDay ?? `${new Date().getFullYear() + 1}-01-31`,
    minutes: c?.minutes ?? 60,
    coachRate: c?.coachRate ?? null,
    pattern: (c?.pattern ?? [
      { weekday: 2, start: '18:00' },
      { weekday: 4, start: '18:00' },
    ]) as PatternItem[],
    status: (c?.status === 'finished' ? 'finished' : 'open') as 'open' | 'finished',
    note: c?.note ?? '',
  }));
  if (!cat.ready) return null;
  const branchId = f.branchId || cat.branches[0]?.id || '';
  const setP = (i: number, v: Partial<PatternItem>) => setF({ ...f, pattern: f.pattern.map((p, j) => (j === i ? { ...p, ...v } : p)) });
  const save = async () => {
    const body = { ...f, branchId, roomId: f.roomId || null, coachId: f.coachId || null };
    const r = await run(() => (c ? api.put<ClassDto>(`/classes/${c.id}`, body) : api.post<ClassDto>('/classes', body)), t('Đã lưu lớp'));
    if (r) {
      onSaved?.(r);
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={c ? t('Sửa lớp {c}', { c: c.code }) : t('Mở lớp nhóm mới')}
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
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label={t('Mã lớp')}>
          <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="YOGA-S" />
        </Field>
        <Field label={t('Tên lớp')} className="sm:col-span-2">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t('Bộ môn')}>
          <Input value={f.style} onChange={(e) => setF({ ...f, style: e.target.value })} placeholder="Yoga, Zumba…" />
        </Field>
        <Field label={t('Chi nhánh')}>
          <Select value={branchId} onChange={(e) => setF({ ...f, branchId: e.target.value, roomId: '' })} disabled={!!me?.branchId}>
            {cat.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Phòng')}>
          <Select value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value })}>
            <option value="">{t('Chưa xếp phòng')}</option>
            {cat.rooms
              .filter((r) => r.branchId === branchId && (r.active || r.id === f.roomId))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Huấn luyện viên')}>
          <Select value={f.coachId} onChange={(e) => setF({ ...f, coachId: e.target.value })}>
            <option value="">{t('Chưa có HLV')}</option>
            {cat.trainers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số chỗ tối đa')}>
          <Input type="number" value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} />
        </Field>
        <Field label={t('Từ ngày')}>
          <Input type="date" value={f.startDay} onChange={(e) => setF({ ...f, startDay: e.target.value })} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={f.endDay} onChange={(e) => setF({ ...f, endDay: e.target.value })} />
        </Field>
        <Field label={t('Phút mỗi buổi')}>
          <Input type="number" value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} />
        </Field>
        <Field label={t('Trạng thái')}>
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as 'open' | 'finished' })}>
            {(['open', 'finished'] as const).map((s) => (
              <option key={s} value={s}>
                {t(CLASS_STATUS_LABELS[s]!)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Tiền HLV mỗi buổi của lớp')} hint={t('Để trống: theo đơn giá lớp của HLV')} className="sm:col-span-2">
          <Input inputMode="numeric" value={f.coachRate === null ? '' : f.coachRate.toLocaleString('vi-VN')} onChange={(e) => setF({ ...f, coachRate: e.target.value.trim() ? parseMoney(e.target.value) : null })} />
        </Field>
        <div className="sm:col-span-4">
          <div className="mb-1 text-sm font-medium text-slate-700">{t('Lịch hằng tuần')}</div>
          <div className="flex flex-wrap gap-2">
            {f.pattern.map((p, i) => (
              <div key={i} className="flex items-center gap-1 rounded-lg border border-slate-200 p-1">
                <Select className="h-8 w-28" value={p.weekday} onChange={(e) => setP(i, { weekday: Number(e.target.value) })}>
                  {Object.entries(WEEKDAYS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {t(v)}
                    </option>
                  ))}
                </Select>
                <Input className="h-8 w-28" type="time" value={p.start} onChange={(e) => setP(i, { start: e.target.value })} />
                <Button size="xs" variant="ghost" onClick={() => setF({ ...f, pattern: f.pattern.filter((_, j) => j !== i) })} aria-label={t('Xóa')}>
                  ✕
                </Button>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => setF({ ...f, pattern: [...f.pattern, { weekday: 6, start: '08:00' }] })}>
              {t('+ Thêm ca')}
            </Button>
          </div>
        </div>
        <Field label={t('Ghi chú')} className="sm:col-span-4">
          <Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- thu tiền

export function ReceiptDialog({ memberId, balance, membershipId, onClose }: { memberId: string; balance: number; membershipId?: string; onClose: () => void }) {
  const { busy, run } = useAct();
  const can = useApp((s) => s.can);
  const [key] = useState(newKey);
  const [f, setF] = useState({ amount: Math.max(0, balance), method: 'cash' as PayMethod, note: '' });
  const [done, setDone] = useState<PaymentDto | null>(null);
  const qr = useQuery({
    queryKey: ['vietqr', f.amount, done?.code],
    queryFn: () => api.get<{ payload: string | null; accountNo?: string; accountName?: string }>(`/vietqr?amount=${f.amount}&content=${encodeURIComponent((done?.code ?? 'Goi tap').replace(/[^A-Za-z0-9 ]/g, ''))}`),
    enabled: f.method === 'transfer' && f.amount > 0,
  });
  if (!can('fee.collect')) {
    onClose();
    return null;
  }
  const save = async () => {
    const r = await run(() => api.post<PaymentDto>('/fees/receipts', { clientKey: key, memberId, membershipId: membershipId ?? null, amount: f.amount, method: f.method, note: f.note }), t('Đã lập phiếu thu'));
    if (r) setDone(r);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={done ? t('Phiếu thu {c}', { c: done.code }) : t('Thu tiền')}
      footer={
        done ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('Đóng')}
            </Button>
            <Button onClick={() => void printUrl(`/print/receipt/${done.id}`)}>{t('In phiếu thu')}</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('Để sau')}
            </Button>
            <Button loading={busy} disabled={f.amount <= 0} onClick={() => void save()}>
              {t('Lập phiếu thu')}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <p className="text-sm">{t('Đã thu {a} bằng {m}.', { a: fmtVnd(done.amount), m: t(PAY_METHOD_LABELS[done.method]) })}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">{balance > 0 ? t('Hội viên đang nợ {a}. Thu một phần được tính là đặt cọc.', { a: fmtVnd(balance) }) : t('Hội viên không còn nợ, phần thu thêm được tính là tiền dư.')}</p>
          <Field label={t('Số tiền')}>
            <Input inputMode="numeric" value={moneyStr(f.amount)} onChange={(e) => setF({ ...f, amount: parseMoney(e.target.value) })} autoFocus />
          </Field>
          <Field label={t('Hình thức')}>
            <div className="flex gap-2">
              {PAY_METHODS.map((m) => (
                <Button key={m} size="sm" variant={f.method === m ? 'primary' : 'outline'} onClick={() => setF({ ...f, method: m })}>
                  {t(PAY_METHOD_LABELS[m])}
                </Button>
              ))}
            </div>
          </Field>
          <Field label={t('Ghi chú')}>
            <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Field>
          {f.method === 'transfer' && qr.data?.payload && (
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
              <QrImage text={qr.data.payload} size={140} />
              <div className="text-sm text-slate-600">
                <div>{t('Hội viên quét mã để chuyển đúng số tiền.')}</div>
                <div className="font-semibold">{qr.data.accountNo}</div>
                <div>{qr.data.accountName}</div>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export const showError = (e: unknown) => toast(errMsg(e), 'error');
