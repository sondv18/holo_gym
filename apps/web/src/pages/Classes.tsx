// SPDX-License-Identifier: GPL-3.0-or-later
// Lớp nhóm (yoga, zumba…): lọc trạng thái, mở lớp mới.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { type ClassDto } from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Input, Loading, PageHeader, Select } from '../components/ui.tsx';
import { CLASS_COLORS, CLASS_STATUS_LABELS, ClassForm, WEEKDAYS } from '../components/gym.tsx';

export default function Classes() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [form, setForm] = useState(false);
  const list = useQuery({ queryKey: ['classes'], queryFn: () => api.get<ClassDto[]>('/classes') });
  const needle = q.trim().toLowerCase();
  const rows = (list.data ?? []).filter((c) => (status === 'all' || c.status === status) && (!needle || `${c.code} ${c.name} ${c.style} ${c.coachName ?? ''}`.toLowerCase().includes(needle)));
  return (
    <div>
      <PageHeader title={t('Lớp nhóm')} actions={can('class.manage') && <Button data-tour="classes-new" onClick={() => setForm(true)}>{t('+ Mở lớp mới')}</Button>} />
      <div data-tour="classes-filter" className="mb-3 flex flex-wrap gap-2">
        <Input className="w-60" placeholder={t('Tìm mã lớp, tên, bộ môn, HLV…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
          {Object.entries(CLASS_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {t(v)}
            </option>
          ))}
          <option value="all">{t('Tất cả')}</option>
        </Select>
      </div>
      {/* Khung data-tour có ngay từ lúc vào màn (dữ liệu chưa về) để hướng dẫn không bỏ bước */}
      <div data-tour="classes-list">
      {!list.data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty title={t('Chưa có lớp nào')}>{t('Mở lớp nhóm, đặt lịch hằng tuần rồi sinh lịch để hội viên đặt chỗ.')}</Empty>
      ) : (
        <Card>
          <div className="divide-y divide-slate-100">
            {rows.map((c) => (
              <button key={c.id} type="button" onClick={() => nav(`/classes/${c.id}`)} className="flex w-full flex-wrap items-center gap-3 py-2 text-left hover:bg-slate-50">
                <div className="min-w-56 flex-1">
                  <div className="font-medium">
                    {c.code} · {c.name} <Badge color={CLASS_COLORS[c.status]}>{t(CLASS_STATUS_LABELS[c.status]!)}</Badge>
                  </div>
                  <div className="text-xs text-slate-500">
                    {[c.style, c.branchName, c.roomName ?? t('Chưa xếp phòng'), c.coachName ?? t('Chưa có HLV')].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <div className="w-56 text-xs text-slate-500">
                  {c.pattern.map((p) => `${t(WEEKDAYS[p.weekday]!)} ${p.start}`).join(', ')}
                  <div>
                    {fmtDate(c.startDay)} → {fmtDate(c.endDay)}
                  </div>
                </div>
                <div className="w-32 text-sm tabular">
                  {t('{n} chỗ / buổi', { n: c.capacity })}
                  <div className="text-xs text-slate-500">{t('Đã dạy {a}/{b}', { a: c.sessionsDone, b: c.sessionsPlanned })}</div>
                </div>
              </button>
            ))}
          </div>
        </Card>
      )}
      </div>
      {form && <ClassForm c={null} onClose={() => setForm(false)} onSaved={(c) => nav(`/classes/${c.id}`)} />}
    </div>
  );
}
