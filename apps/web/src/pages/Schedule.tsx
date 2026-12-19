// SPDX-License-Identifier: GPL-3.0-or-later
// Lịch tuần: buổi lớp nhóm và buổi PT; bấm buổi lớp để đặt chỗ / điểm danh / đổi lịch / hủy, bấm buổi PT để xác nhận.
// HLV chỉ thấy buổi mình dạy (máy chủ lọc, BR-33).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, minToHm, weekdayOf, type PtSessionDto, type SessionDto } from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, todayIso } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Button, Card, Loading, PageHeader, Select, cx } from '../components/ui.tsx';
import { PtModal, SessionModal, WEEKDAYS, useCatalog } from '../components/gym.tsx';

const mondayOf = (d: string) => addDays(d, 1 - weekdayOf(d));

type Item = { kind: 'class'; s: SessionDto } | { kind: 'pt'; p: PtSessionDto };

export default function Schedule() {
  const can = useApp((s) => s.can);
  const today = todayIso();
  const [from, setFrom] = useState(() => mondayOf(today));
  const [trainerId, setTrainerId] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [pt, setPt] = useState<PtSessionDto | null>(null);
  const cat = useCatalog();
  const to = addDays(from, 6);
  const base = { from, to, ...(showCancelled ? { cancelled: '1' } : {}) };
  const sq = new URLSearchParams({ ...base, ...(trainerId ? { coachId: trainerId } : {}) }).toString();
  const pq = new URLSearchParams({ ...base, ...(trainerId ? { trainerId } : {}) }).toString();
  const sessions = useQuery({ queryKey: ['sessions', 'week', sq], queryFn: () => api.get<SessionDto[]>(`/sessions?${sq}`) });
  const pts = useQuery({ queryKey: ['pt', 'week', pq], queryFn: () => api.get<PtSessionDto[]>(`/pt?${pq}`) });
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const manage = can('schedule.view_all');

  const itemsOf = (d: string): Item[] =>
    [
      ...(sessions.data ?? []).filter((s) => s.day === d).map((s) => ({ kind: 'class' as const, s, at: s.startMin })),
      ...(pts.data ?? []).filter((p) => p.day === d).map((p) => ({ kind: 'pt' as const, p, at: p.startMin })),
    ].sort((a, b) => a.at - b.at);

  return (
    <div>
      <PageHeader
        title={t('Lịch tập')}
        subtitle={`${fmtDate(from)} – ${fmtDate(to)}`}
        actions={
          <div data-tour="schedule-week" className="flex items-center gap-1">
            <Button variant="outline" size="sm" onClick={() => setFrom(addDays(from, -7))} aria-label={t('Tuần trước')}>
              <ChevronLeft size={16} />
            </Button>
            <Button variant="outline" size="sm" onClick={() => setFrom(mondayOf(today))}>
              {t('Tuần này')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setFrom(addDays(from, 7))} aria-label={t('Tuần sau')}>
              <ChevronRight size={16} />
            </Button>
          </div>
        }
      />
      <div data-tour="schedule-filter" className="mb-3 flex flex-wrap items-center gap-3">
        {manage && (
          <Select className="w-52" value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">{t('Mọi huấn luyện viên')}</option>
            {cat.trainers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
        )}
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
          {t('Hiện buổi đã hủy')}
        </label>
        <span className="flex items-center gap-1 text-xs text-slate-500">
          <span className="h-3 w-3 rounded border border-brand-200 bg-brand-50" /> {t('Lớp nhóm')}
          <span className="ml-2 h-3 w-3 rounded border border-violet-200 bg-violet-50" /> PT
        </span>
      </div>
      {!sessions.data || !pts.data ? (
        <Loading />
      ) : (
        <div data-tour="schedule-grid" className="grid gap-2 md:grid-cols-7">
          {days.map((d) => {
            const list = itemsOf(d);
            return (
              <Card key={d} className={cx('min-h-32 p-2!', d === today && 'ring-2 ring-brand-500')}>
                <div className="mb-1 text-xs font-semibold text-slate-500">
                  {t(WEEKDAYS[weekdayOf(d)]!)} · {fmtDate(d).slice(0, 5)}
                </div>
                <div className="space-y-1">
                  {list.map((it) =>
                    it.kind === 'class' ? (
                      <button
                        key={it.s.id}
                        data-tour="schedule-session"
                        type="button"
                        onClick={() => setOpen(it.s.id)}
                        className={cx(
                          'block w-full rounded-md border px-2 py-1 text-left text-xs',
                          it.s.status === 'cancelled' ? 'border-red-200 bg-red-50 text-red-700 line-through' : it.s.status === 'done' ? 'border-emerald-200 bg-emerald-50' : 'border-brand-200 bg-brand-50 hover:bg-brand-100',
                        )}
                      >
                        <div className="font-semibold">
                          {minToHm(it.s.startMin)}–{minToHm(it.s.endMin)} {it.s.className}
                        </div>
                        <div className="truncate text-slate-600">
                          {it.s.roomName ?? t('Chưa xếp phòng')} · {it.s.coachName ?? t('Chưa có HLV')}
                        </div>
                        <div className={cx('text-slate-500', it.s.booked >= it.s.capacity && 'font-semibold text-amber-700')}>{t('{b}/{c} chỗ', { b: it.s.booked, c: it.s.capacity })}</div>
                      </button>
                    ) : (
                      <button
                        key={it.p.id}
                        type="button"
                        onClick={() => setPt(it.p)}
                        className={cx(
                          'block w-full rounded-md border px-2 py-1 text-left text-xs',
                          it.p.status === 'cancelled' ? 'border-red-200 bg-red-50 text-red-700 line-through' : it.p.status === 'scheduled' ? 'border-violet-200 bg-violet-50 hover:bg-violet-100' : 'border-emerald-200 bg-emerald-50',
                        )}
                      >
                        <div className="font-semibold">
                          {minToHm(it.p.startMin)}–{minToHm(it.p.endMin)} PT
                        </div>
                        <div className="truncate text-slate-600">
                          {it.p.memberName} · {it.p.trainerName}
                        </div>
                      </button>
                    ),
                  )}
                  {list.length === 0 && <div className="text-xs text-slate-300">—</div>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {open && <SessionModal id={open} onClose={() => setOpen(null)} />}
      {pt && <PtModal p={pt} onClose={() => setPt(null)} />}
    </div>
  );
}
