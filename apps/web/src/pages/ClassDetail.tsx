// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết lớp nhóm: các buổi (đặt chỗ, điểm danh), sinh lịch theo lịch tuần (BR-16), sửa lớp, hủy lớp.
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { minToHm, weekdayOf, type ClassDto, type SessionDto } from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd, todayIso } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Loading, PageHeader } from '../components/ui.tsx';
import { CLASS_COLORS, CLASS_STATUS_LABELS, ClassForm, ReasonDialog, SessionModal, WEEKDAYS, useAct } from '../components/gym.tsx';

export default function ClassDetail() {
  const { id = '' } = useParams();
  const can = useApp((s) => s.can);
  const { busy, run } = useAct();
  const [dlg, setDlg] = useState<null | 'edit' | 'cancel'>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [past, setPast] = useState(false);
  const cls = useQuery({ queryKey: ['class', id], queryFn: () => api.get<ClassDto>(`/classes/${id}`) });
  const sessions = useQuery({ queryKey: ['sessions', 'class', id], queryFn: () => api.get<SessionDto[]>(`/sessions?from=2000-01-01&to=2100-12-31&classId=${id}&cancelled=1`) });
  if (!cls.data) return <Loading />;
  const c = cls.data;
  const manage = can('class.manage') && c.status === 'open';
  const today = todayIso();
  const all = sessions.data ?? [];
  const ss = past ? all : all.filter((s) => s.day >= today);

  return (
    <div>
      <PageHeader
        back={
          <Link to="/classes" className="text-sm text-slate-500 hover:underline">
            ← {t('Lớp nhóm')}
          </Link>
        }
        title={
          <span>
            {c.code} · {c.name} <Badge color={CLASS_COLORS[c.status]}>{t(CLASS_STATUS_LABELS[c.status]!)}</Badge>
          </span>
        }
        subtitle={[c.style, c.branchName, c.roomName ?? t('Chưa xếp phòng'), c.coachName ?? t('Chưa có HLV')].filter(Boolean).join(' · ')}
        actions={
          manage && (
            <div className="flex flex-wrap gap-2">
              <Button loading={busy} onClick={() => void run(() => api.post(`/classes/${id}/generate`, {}), t('Đã sinh lịch lớp'))}>
                {t('Sinh lịch')}
              </Button>
              <Button variant="outline" onClick={() => setDlg('edit')}>
                {t('Sửa lớp')}
              </Button>
              <Button variant="ghost" onClick={() => setDlg('cancel')}>
                {t('Hủy lớp')}
              </Button>
            </div>
          )
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Card>
          <div className="text-xs text-slate-500">{t('Số chỗ mỗi buổi')}</div>
          <div className="text-xl font-semibold tabular">{c.capacity}</div>
        </Card>
        <Card>
          <div className="text-xs text-slate-500">{t('Buổi đã dạy')}</div>
          <div className="text-xl font-semibold tabular">
            {c.sessionsDone}/{c.sessionsPlanned}
          </div>
        </Card>
        <Card>
          <div className="text-xs text-slate-500">{t('Tiền HLV mỗi buổi')}</div>
          <div className="text-xl font-semibold tabular">{c.coachRate === null ? t('Theo đơn giá HLV') : fmtVnd(c.coachRate)}</div>
        </Card>
        <Card>
          <div className="text-xs text-slate-500">{t('Lịch hằng tuần')}</div>
          <div className="text-sm">{c.pattern.map((p) => `${t(WEEKDAYS[p.weekday]!)} ${p.start}`).join(', ') || '—'}</div>
          <div className="text-xs text-slate-500">
            {fmtDate(c.startDay)} → {fmtDate(c.endDay)} · {t('{n} phút/buổi', { n: c.minutes })}
          </div>
        </Card>
      </div>
      {c.cancelReason && <p className="mb-3 text-sm text-red-700">{t('Lý do hủy lớp: {r}', { r: c.cancelReason })}</p>}
      <Card
        title={t('Buổi lớp')}
        actions={
          <label className="flex items-center gap-2 text-sm font-normal text-slate-600">
            <input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} />
            {t('Hiện buổi đã qua')}
          </label>
        }
      >
        <div className="divide-y divide-slate-100">
          {ss.map((s) => (
            <button key={s.id} type="button" onClick={() => setOpen(s.id)} className="flex w-full flex-wrap items-center gap-3 py-2 text-left text-sm hover:bg-slate-50">
              <span className="w-48 tabular">
                {t(WEEKDAYS[weekdayOf(s.day)]!)} {fmtDate(s.day)} {minToHm(s.startMin)}
              </span>
              <span className="flex-1 text-slate-600">
                {s.roomName ?? '—'} · {s.coachName ?? '—'}
              </span>
              <span className="w-24 tabular">{t('{b}/{c} chỗ', { b: s.booked, c: s.capacity })}</span>
              <span className="w-32 text-right">
                {s.status === 'done' ? (
                  <Badge color="emerald">{t('Đã dạy')}</Badge>
                ) : s.status === 'cancelled' ? (
                  <Badge color="red">{t('Đã hủy')}</Badge>
                ) : s.day < today ? (
                  <Badge color="amber">{t('Chưa điểm danh')}</Badge>
                ) : null}
              </span>
            </button>
          ))}
          {ss.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có buổi lớp. Bấm Sinh lịch để tạo theo lịch hằng tuần.')}</p>}
        </div>
      </Card>
      {dlg === 'edit' && <ClassForm c={c} onClose={() => setDlg(null)} />}
      {dlg === 'cancel' && (
        <ReasonDialog
          title={t('Hủy lớp {c}', { c: c.code })}
          label={t('Lý do hủy lớp')}
          danger
          busy={busy}
          onClose={() => setDlg(null)}
          onSubmit={async (reason) => (await run(() => api.post(`/classes/${id}/cancel`, { reason }), t('Đã hủy lớp'))) && setDlg(null)}
        >
          <p className="text-sm text-slate-600">{t('Các buổi chưa dạy bị hủy, chỗ đã đặt tự hủy và không trừ lượt.')}</p>
        </ReasonDialog>
      )}
      {open && <SessionModal id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
