// SPDX-License-Identifier: GPL-3.0-or-later
// Tủ đồ: cho hội viên thuê theo kỳ, thu phí thuê và cọc (ghi vào công nợ), trả tủ hoàn cọc hoặc giữ cọc có lý do (BR-31).
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { addDays, type LockerDto, type MemberDto } from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd, todayIso } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Empty, Field, Input, Loading, Modal, PageHeader, Select, cx } from '../components/ui.tsx';
import { MemberPicker, ReasonDialog, moneyStr, parseMoney, useAct, useCatalog } from '../components/gym.tsx';

export default function Lockers() {
  const can = useApp((s) => s.can);
  const list = useQuery({ queryKey: ['lockers'], queryFn: () => api.get<LockerDto[]>('/lockers') });
  const [rent, setRent] = useState<LockerDto | null>(null);
  const [ret, setRet] = useState<LockerDto | null>(null);
  const [edit, setEdit] = useState<LockerDto | 'new' | null>(null);
  if (!list.data) return <Loading />;
  const today = todayIso();
  const busyCount = list.data.filter((l) => l.rental).length;
  return (
    <div>
      <PageHeader
        title={t('Tủ đồ')}
        subtitle={t('{a}/{b} tủ đang cho thuê', { a: busyCount, b: list.data.length })}
        actions={can('catalog.manage') && <Button data-tour="lockers-add" onClick={() => setEdit('new')}>{t('+ Thêm tủ')}</Button>}
      />
      {list.data.length === 0 ? (
        <div data-tour="lockers-grid">
          <Empty title={t('Chưa có tủ đồ')}>{t('Thêm tủ theo số in trên cửa tủ để cho hội viên thuê.')}</Empty>
        </div>
      ) : (
        <div data-tour="lockers-grid" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {list.data.map((l) => {
            const r = l.rental;
            const late = r && r.until < today;
            return (
              <div key={l.id} className={cx('rounded-lg border p-3 text-sm', !l.active ? 'border-slate-200 bg-slate-50 opacity-60' : r ? (late ? 'border-red-300 bg-red-50' : 'border-blue-200 bg-blue-50') : 'border-emerald-200 bg-white')}>
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold">{l.code}</span>
                  {can('catalog.manage') && (
                    <button type="button" className="text-xs text-slate-400 hover:underline" onClick={() => setEdit(l)}>
                      {t('Sửa')}
                    </button>
                  )}
                </div>
                <div className="text-xs text-slate-500">{l.branchName}</div>
                {r ? (
                  <>
                    <Link to={`/members/${r.memberId}`} className="mt-1 block truncate font-medium hover:underline">
                      {r.memberName}
                    </Link>
                    <div className={cx('text-xs', late ? 'font-semibold text-red-700' : 'text-slate-600')}>{t('Đến {d}', { d: fmtDate(r.until) })}</div>
                    {r.deposit > 0 && <div className="text-xs text-slate-500">{t('Cọc {a}', { a: fmtVnd(r.deposit) })}</div>}
                    {can('locker.manage') && (
                      <Button data-tour="lockers-return" size="xs" variant="outline" className="mt-2 w-full" onClick={() => setRet(l)}>
                        {t('Trả tủ')}
                      </Button>
                    )}
                  </>
                ) : l.active ? (
                  <>
                    <Badge color="emerald" className="mt-1">
                      {t('Trống')}
                    </Badge>
                    {can('locker.manage') && (
                      <Button data-tour="lockers-rent" size="xs" className="mt-2 w-full" onClick={() => setRent(l)}>
                        {t('Cho thuê')}
                      </Button>
                    )}
                  </>
                ) : (
                  <Badge className="mt-1">{t('Ngừng dùng')}</Badge>
                )}
              </div>
            );
          })}
        </div>
      )}
      {rent && <RentDialog l={rent} onClose={() => setRent(null)} />}
      {ret && <ReturnDialog l={ret} onClose={() => setRet(null)} />}
      {edit && <LockerForm v={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function RentDialog({ l, onClose }: { l: LockerDto; onClose: () => void }) {
  const { busy, run } = useAct();
  const [key] = useState(newKey);
  const [member, setMember] = useState<MemberDto | null>(null);
  const [f, setF] = useState({ from: todayIso(), until: addDays(todayIso(), 29), fee: 100_000, deposit: 50_000 });
  const save = async () => (await run(() => api.post('/lockers/rent', { clientKey: key, lockerId: l.id, memberId: member!.id, ...f }), t('Đã cho thuê tủ'))) && onClose();
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Cho thuê tủ {c}', { c: l.code })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy} disabled={!member} onClick={() => void save()}>
            {t('Cho thuê')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Hội viên')} className="sm:col-span-2">
          <MemberPicker value={member} onChange={setMember} autoFocus />
        </Field>
        <Field label={t('Từ ngày')}>
          <Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} />
        </Field>
        <Field label={t('Phí thuê')}>
          <Input inputMode="numeric" value={moneyStr(f.fee)} onChange={(e) => setF({ ...f, fee: parseMoney(e.target.value) })} />
        </Field>
        <Field label={t('Tiền cọc')}>
          <Input inputMode="numeric" value={moneyStr(f.deposit)} onChange={(e) => setF({ ...f, deposit: parseMoney(e.target.value) })} />
        </Field>
        <p className="text-xs text-slate-500 sm:col-span-2">{t('Phí thuê và cọc ghi vào công nợ của hội viên; thu tiền ở hồ sơ hội viên.')}</p>
      </div>
    </Modal>
  );
}

function ReturnDialog({ l, onClose }: { l: LockerDto; onClose: () => void }) {
  const { busy, run } = useAct();
  const [keep, setKeep] = useState(false);
  const r = l.rental!;
  return (
    <ReasonDialog
      title={t('Trả tủ {c} · {n}', { c: l.code, n: r.memberName })}
      optional={!keep}
      busy={busy}
      onClose={onClose}
      onSubmit={async (reason) => (await run(() => api.post(`/lockers/rentals/${r.id}/return`, { keepDeposit: keep, reason }), t('Đã trả tủ'))) && onClose()}
    >
      {r.deposit > 0 && (
        <>
          <p className="text-sm text-slate-600">{t('Tiền cọc {a} được ghi có lại cho hội viên, trừ khi giữ cọc.', { a: fmtVnd(r.deposit) })}</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            {t('Giữ cọc (mất chìa, hư tủ…), cần lý do')}
          </label>
        </>
      )}
    </ReasonDialog>
  );
}

function LockerForm({ v, onClose }: { v: LockerDto | null; onClose: () => void }) {
  const cat = useCatalog();
  const { busy, run } = useAct();
  const [f, setF] = useState({ branchId: v?.branchId ?? '', code: v?.code ?? '', active: v?.active ?? true, note: v?.note ?? '' });
  const branchId = f.branchId || cat.branches[0]?.id || '';
  const save = async () => (await run(() => (v ? api.put(`/lockers/${v.id}`, { ...f, branchId }) : api.post('/lockers', { ...f, branchId })), t('Đã lưu tủ'))) && onClose();
  return (
    <Modal
      open
      onClose={onClose}
      title={v ? t('Sửa tủ {c}', { c: v.code }) : t('Thêm tủ')}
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
        <Field label={t('Số tủ')}>
          <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} autoFocus />
        </Field>
        <Field label={t('Chi nhánh')}>
          <Select value={branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>
            {cat.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          {t('Đang dùng')}
        </label>
      </div>
    </Modal>
  );
}
