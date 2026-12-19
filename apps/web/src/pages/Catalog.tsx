// SPDX-License-Identifier: GPL-3.0-or-later
// Danh mục: gói tập (theo thời hạn, theo số buổi, PT — BR-01), phòng / khu tập, chi nhánh.
import { useState } from 'react';
import { PLAN_KIND_LABELS, PLAN_KINDS, type BranchDto, type PlanDto, type PlanKind, type RoomDto } from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Textarea } from '../components/ui.tsx';
import { parseMoney, useAct, useCatalog } from '../components/gym.tsx';

export default function Catalog() {
  const can = useApp((s) => s.can)('catalog.manage');
  const cat = useCatalog();
  const [tab, setTab] = useState<'plans' | 'rooms' | 'branches'>('plans');
  const [edit, setEdit] = useState<{ kind: 'plan'; v: PlanDto | null } | { kind: 'room'; v: RoomDto | null } | { kind: 'branch'; v: BranchDto | null } | null>(null);
  if (!cat.ready) return <Loading />;
  const add = () => setEdit(tab === 'plans' ? { kind: 'plan', v: null } : tab === 'rooms' ? { kind: 'room', v: null } : { kind: 'branch', v: null });
  return (
    <div>
      <PageHeader title={t('Gói tập và phòng')} actions={can && <Button data-tour="catalog-add" onClick={add}>{t('+ Thêm')}</Button>} />
      <Tabs
        tour="catalog-tabs"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'plans', label: t('Gói tập ({n})', { n: cat.plans.length }) },
          { id: 'rooms', label: t('Phòng / khu tập ({n})', { n: cat.rooms.length }) },
          { id: 'branches', label: t('Chi nhánh ({n})', { n: cat.branches.length }) },
        ]}
      />
      <Card tour="catalog-list">
        <div className="divide-y divide-slate-100">
          {tab === 'plans' &&
            cat.plans.map((c) => (
              <button key={c.id} type="button" disabled={!can} onClick={() => setEdit({ kind: 'plan', v: c })} className="flex w-full flex-wrap items-center gap-3 py-2 text-left hover:bg-slate-50">
                <div className="flex-1">
                  <div className="font-medium">
                    {c.code && `${c.code} · `}
                    {c.name} <Badge color={c.kind === 'pt' ? 'violet' : c.kind === 'visits' ? 'blue' : 'emerald'}>{t(PLAN_KIND_LABELS[c.kind])}</Badge> {!c.active && <Badge>{t('Ngừng bán')}</Badge>}
                  </div>
                  <div className="text-xs text-slate-500">
                    {t('{d} ngày', { d: c.days })}
                    {c.kind !== 'time' && ` · ${t('{n} buổi', { n: c.visits })}`}
                    {c.maxFreezeDays > 0 && ` · ${t('bảo lưu tối đa {n} ngày', { n: c.maxFreezeDays })}`}
                    {c.allowClasses && ` · ${t('đặt lớp nhóm')}`}
                    {c.branchName && ` · ${c.branchName}`}
                  </div>
                </div>
                <div className="w-40 text-right text-sm font-semibold tabular">{fmtVnd(c.price)}</div>
              </button>
            ))}
          {tab === 'rooms' &&
            cat.rooms.map((r) => (
              <button key={r.id} type="button" disabled={!can} onClick={() => setEdit({ kind: 'room', v: r })} className="flex w-full items-center gap-3 py-2 text-left hover:bg-slate-50">
                <span className="flex-1 font-medium">
                  {r.name} {!r.active && <Badge>{t('Ngừng dùng')}</Badge>}
                </span>
                <span className="w-40 text-sm text-slate-600">{r.branchName}</span>
                <span className="w-28 text-right text-sm">{r.capacity ? t('{n} chỗ', { n: r.capacity }) : '—'}</span>
              </button>
            ))}
          {tab === 'branches' &&
            cat.branches.map((b) => (
              <button key={b.id} type="button" disabled={!can} onClick={() => setEdit({ kind: 'branch', v: b })} className="flex w-full items-center gap-3 py-2 text-left hover:bg-slate-50">
                <span className="flex-1 font-medium">
                  {b.name} {!b.active && <Badge>{t('Ngừng hoạt động')}</Badge>}
                </span>
                <span className="text-sm text-slate-600">{b.address}</span>
              </button>
            ))}
        </div>
      </Card>
      {edit?.kind === 'plan' && <PlanForm v={edit.v} branches={cat.branches} onClose={() => setEdit(null)} />}
      {edit?.kind === 'room' && <RoomForm v={edit.v} branches={cat.branches} onClose={() => setEdit(null)} />}
      {edit?.kind === 'branch' && <BranchForm v={edit.v} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Dialog({ title, busy, onClose, onSave, children }: { title: string; busy: boolean; onClose: () => void; onSave: () => void; children: React.ReactNode }) {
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
          <Button loading={busy} onClick={onSave}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </Modal>
  );
}

const Active = ({ v, on, label }: { v: boolean; on: (v: boolean) => void; label: string }) => (
  <label className="flex items-center gap-2 text-sm sm:col-span-2">
    <input type="checkbox" checked={v} onChange={(e) => on(e.target.checked)} />
    {label}
  </label>
);

function PlanForm({ v, branches, onClose }: { v: PlanDto | null; branches: BranchDto[]; onClose: () => void }) {
  const { busy, run } = useAct();
  const [f, setF] = useState({
    code: v?.code ?? '',
    name: v?.name ?? '',
    kind: (v?.kind ?? 'time') as PlanKind,
    days: v?.days ?? 30,
    visits: v?.visits ?? 0,
    price: v?.price ?? 0,
    branchId: v?.branchId ?? '',
    allowClasses: v?.allowClasses ?? true,
    maxFreezeDays: v?.maxFreezeDays ?? 0,
    description: v?.description ?? '',
    active: v?.active ?? true,
  });
  const body = { ...f, branchId: f.branchId || null, visits: f.kind === 'time' ? 0 : f.visits };
  const save = async () => (await run(() => (v ? api.put(`/plans/${v.id}`, body) : api.post('/plans', body)), t('Đã lưu gói tập'))) && onClose();
  return (
    <Dialog title={v ? t('Sửa gói tập') : t('Thêm gói tập')} busy={busy} onClose={onClose} onSave={() => void save()}>
      <Field label={t('Mã gói')}>
        <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="G3T" />
      </Field>
      <Field label={t('Loại gói')}>
        <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PlanKind })}>
          {PLAN_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(PLAN_KIND_LABELS[k])}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('Tên gói')} className="sm:col-span-2">
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label={t('Thời hạn (ngày)')}>
        <Input type="number" value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} />
      </Field>
      {f.kind !== 'time' && (
        <Field label={f.kind === 'pt' ? t('Số buổi PT') : t('Số lượt tập')}>
          <Input type="number" value={f.visits} onChange={(e) => setF({ ...f, visits: Number(e.target.value) })} />
        </Field>
      )}
      <Field label={t('Giá bán')}>
        <Input inputMode="numeric" value={f.price.toLocaleString('vi-VN')} onChange={(e) => setF({ ...f, price: parseMoney(e.target.value) })} />
      </Field>
      <Field label={t('Bảo lưu tối đa (ngày)')}>
        <Input type="number" value={f.maxFreezeDays} onChange={(e) => setF({ ...f, maxFreezeDays: Number(e.target.value) })} />
      </Field>
      <Field label={t('Dùng tại chi nhánh')} className="sm:col-span-2">
        <Select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>
          <option value="">{t('Mọi chi nhánh')}</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('Mô tả')} className="sm:col-span-2">
        <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </Field>
      <Active v={f.allowClasses} on={(allowClasses) => setF({ ...f, allowClasses })} label={t('Được đặt chỗ lớp nhóm')} />
      <Active v={f.active} on={(active) => setF({ ...f, active })} label={t('Đang bán')} />
    </Dialog>
  );
}

function RoomForm({ v, branches, onClose }: { v: RoomDto | null; branches: BranchDto[]; onClose: () => void }) {
  const { busy, run } = useAct();
  const [f, setF] = useState({ branchId: v?.branchId ?? branches[0]?.id ?? '', name: v?.name ?? '', capacity: v?.capacity ?? 20, active: v?.active ?? true });
  const save = async () => (await run(() => (v ? api.put(`/rooms/${v.id}`, f) : api.post('/rooms', f)), t('Đã lưu phòng tập'))) && onClose();
  return (
    <Dialog title={v ? t('Sửa phòng / khu tập') : t('Thêm phòng / khu tập')} busy={busy} onClose={onClose} onSave={() => void save()}>
      <Field label={t('Tên phòng / khu tập')}>
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label={t('Sức chứa')}>
        <Input type="number" value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} />
      </Field>
      <Field label={t('Chi nhánh')} className="sm:col-span-2">
        <Select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </Field>
      <Active v={f.active} on={(active) => setF({ ...f, active })} label={t('Đang dùng')} />
    </Dialog>
  );
}

function BranchForm({ v, onClose }: { v: BranchDto | null; onClose: () => void }) {
  const { busy, run } = useAct();
  const [f, setF] = useState({ name: v?.name ?? '', address: v?.address ?? '', active: v?.active ?? true });
  const save = async () => (await run(() => (v ? api.put(`/branches/${v.id}`, f) : api.post('/branches', f)), t('Đã lưu chi nhánh'))) && onClose();
  return (
    <Dialog title={v ? t('Sửa chi nhánh') : t('Thêm chi nhánh')} busy={busy} onClose={onClose} onSave={() => void save()}>
      <Field label={t('Tên chi nhánh')} className="sm:col-span-2">
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label={t('Địa chỉ')} className="sm:col-span-2">
        <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
      </Field>
      <Active v={f.active} on={(active) => setF({ ...f, active })} label={t('Đang hoạt động')} />
    </Dialog>
  );
}
