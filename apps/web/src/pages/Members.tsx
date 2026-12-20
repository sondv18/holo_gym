// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách hội viên: tìm theo tên / mã / mã thẻ / số điện thoại, lọc trạng thái, xuất Excel; nhắc gói sắp hết hạn (BR-37).
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { MEMBER_STATUS_LABELS, MEMBER_STATUSES, type MemberDto, type MembershipDto } from '@gym/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Input, Loading, PageHeader, Select } from '../components/ui.tsx';
import { MemberForm } from '../components/gym.tsx';

export const MEMBER_COLORS: Record<string, string> = { lead: 'amber', active: 'emerald', inactive: 'slate' };

export default function Members() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(false);
  const qs = new URLSearchParams({ q, ...(status ? { status } : {}) }).toString();
  const list = useQuery({ queryKey: ['members', qs], queryFn: () => api.get<MemberDto[]>(`/members?${qs}`) });
  const expiring = useQuery({ queryKey: ['expiring'], queryFn: () => api.get<MembershipDto[]>('/memberships/expiring') });
  return (
    <div>
      <PageHeader
        title={t('Hội viên')}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => download('/members/export', 'hoi-vien.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
              {t('Xuất Excel')}
            </Button>
            {can('member.manage') && <Button data-tour="members-add" onClick={() => setForm(true)}>{t('+ Thêm hội viên')}</Button>}
          </div>
        }
      />
      {(expiring.data?.length ?? 0) > 0 && (
        <Card title={t('Gói sắp hết hạn ({n})', { n: expiring.data!.length })} className="mb-4">
          <div className="flex flex-wrap gap-2">
            {expiring.data!.map((m) => (
              <button key={m.id} type="button" onClick={() => nav(`/members/${m.memberId}`)} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-left text-sm hover:border-amber-400">
                <b>{m.memberName}</b> · {m.planName}
                <div className="text-xs text-amber-800">
                  {t('Hết hạn {d}', { d: fmtDate(m.endDay) })}
                  {m.visitsLeft !== null && ` · ${t('còn {n} buổi', { n: m.visitsLeft })}`}
                </div>
              </button>
            ))}
          </div>
        </Card>
      )}
      <div data-tour="members-filter" className="mb-3 flex flex-wrap gap-2">
        <Input className="w-72" placeholder={t('Tìm tên, mã, số điện thoại…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('Mọi trạng thái')}</option>
          {MEMBER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(MEMBER_STATUS_LABELS[s])}
            </option>
          ))}
        </Select>
      </div>
      {/* Khung data-tour có ngay từ lúc vào màn (dữ liệu chưa về) để hướng dẫn không bỏ bước */}
      <div data-tour="members-list">
      {!list.data ? (
        <Loading />
      ) : list.data.length === 0 ? (
        <Empty title={t('Chưa có hội viên')}>{t('Thêm khách tiềm năng khi họ hỏi thông tin, rồi bán gói tập khi đăng ký.')}</Empty>
      ) : (
        <Card>
          <div className="divide-y divide-slate-100">
            {list.data.map((m) => (
              <button key={m.id} type="button" onClick={() => nav(`/members/${m.id}`)} className="flex w-full flex-wrap items-center gap-3 py-2 text-left hover:bg-slate-50">
                <div className="min-w-56 flex-1">
                  <div className="font-medium">
                    {m.name} <span className="text-xs text-slate-400">{m.code}</span> <Badge color={MEMBER_COLORS[m.status]}>{t(MEMBER_STATUS_LABELS[m.status])}</Badge>
                  </div>
                  <div className="text-xs text-slate-500">{m.phone}</div>
                </div>
                <div className="w-64 text-xs text-slate-500">
                  {m.activePlans.join(', ') || '—'}
                  {m.validUntil && <div>{t('Hạn đến {d}', { d: fmtDate(m.validUntil) })}</div>}
                </div>
                <div className="w-32 text-right text-sm tabular">
                  {m.balance > 0 ? <span className="font-semibold text-red-700">{t('Nợ {a}', { a: fmtVnd(m.balance) })}</span> : m.balance < 0 ? <span className="text-emerald-700">{t('Dư {a}', { a: fmtVnd(-m.balance) })}</span> : <span className="text-slate-300">—</span>}
                </div>
              </button>
            ))}
          </div>
        </Card>
      )}
      </div>
      {form && <MemberForm m={null} onClose={() => setForm(false)} onSaved={(m) => nav(`/members/${m.id}`)} />}
    </div>
  );
}
