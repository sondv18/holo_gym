// SPDX-License-Identifier: GPL-3.0-or-later
// Quầy check-in: quét mã thẻ / QR hoặc tìm tên, số điện thoại → kiểm gói (BR-07) → cho vào, trừ lượt (BR-08).
// Danh sách lượt vào hôm nay, hủy lượt nhầm có lý do (BR-09).
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ScanLine, XCircle } from 'lucide-react';
import { PLAN_KIND_LABELS, type CheckinDto, type EntryCheckDto, type MemberDto } from '@gym/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtTime, fmtVnd } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Input, Loading, PageHeader, cx } from '../components/ui.tsx';
import { ReasonDialog, SellDialog, useAct } from '../components/gym.tsx';

export default function Checkin() {
  const can = useApp((s) => s.can);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<MemberDto[] | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [last, setLast] = useState<CheckinDto | null>(null);
  const [sell, setSell] = useState(false);
  const [voiding, setVoiding] = useState<CheckinDto | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { busy, run } = useAct();
  const entry = useQuery({ queryKey: ['entry', memberId], queryFn: () => api.get<EntryCheckDto>(`/checkin/members/${memberId}`), enabled: !!memberId });
  const today = useQuery({ queryKey: ['checkins'], queryFn: () => api.get<CheckinDto[]>('/checkins'), refetchInterval: 30_000 });

  useEffect(() => inputRef.current?.focus(), []);

  const find = async (method: 'search' | 'qr' = 'search') => {
    const text = q.trim();
    if (!text) return;
    try {
      const list = await api.get<MemberDto[]>(`/checkin/find?q=${encodeURIComponent(text)}`);
      setLast(null);
      if (list.length === 1) {
        setFound(null);
        setMemberId(list[0]!.id);
        // quét thẻ khớp đúng mã: có một gói dùng được thì cho vào luôn
        if (method === 'qr' || list[0]!.cardCode.toLowerCase() === text.toLowerCase() || list[0]!.code === text.toUpperCase()) {
          const e = await api.get<EntryCheckDto>(`/checkin/members/${list[0]!.id}`);
          if (e.usable.length === 1 && !e.usable[0]!.checkedInToday) await doCheckin(list[0]!.id, e.usable[0]!.membershipId, 'qr');
        }
      } else {
        setMemberId(null);
        setFound(list);
      }
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const doCheckin = async (mid: string, membershipId: string | null, method: 'search' | 'qr' = 'search') => {
    const r = await run(() => api.post<CheckinDto>('/checkins', { clientKey: newKey(), memberId: mid, membershipId, method }));
    if (r) {
      setLast(r);
      setQ('');
      inputRef.current?.focus();
    }
  };

  const e = entry.data;
  return (
    <div>
      <PageHeader title={t('Check-in')} subtitle={t('Quét thẻ hội viên hoặc tìm theo tên, số điện thoại')} />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card tour="checkin-search">
            <form
              className="flex gap-2"
              onSubmit={(ev) => {
                ev.preventDefault();
                void find();
              }}
            >
              <div className="relative flex-1">
                <ScanLine size={18} className="absolute left-3 top-3 text-slate-400" />
                <Input ref={inputRef} className="h-11 pl-10 text-base" placeholder={t('Mã thẻ, tên hoặc số điện thoại…')} value={q} onChange={(ev) => setQ(ev.target.value)} />
              </div>
              <Button type="submit" className="h-11">
                {t('Tìm')}
              </Button>
            </form>
            {found && (
              <div className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {found.length === 0 && <div className="p-3 text-sm text-slate-500">{t('Không tìm thấy hội viên')}</div>}
                {found.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                    onClick={() => {
                      setFound(null);
                      setMemberId(m.id);
                    }}
                  >
                    <b>{m.name}</b>
                    <span className="text-xs text-slate-400">{m.code}</span>
                    <span>{m.phone}</span>
                    <span className="ml-auto text-xs text-slate-500">{m.activePlans.join(', ') || t('Chưa có gói')}</span>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {last && (
            <div className={cx('flex items-center gap-4 rounded-xl border p-4', last.repeat ? 'border-blue-200 bg-blue-50' : 'border-emerald-200 bg-emerald-50')}>
              <CheckCircle2 size={40} className={last.repeat ? 'text-blue-600' : 'text-emerald-600'} />
              <div className="flex-1">
                <div className="text-lg font-bold">{t('Mời vào: {n}', { n: last.memberName })}</div>
                <div className="text-sm text-slate-700">
                  {last.planName} · {last.visitsLeft === null ? t('Hạn đến {d}', { d: fmtDate(last.endDay) }) : t('Còn {n} buổi, hạn đến {d}', { n: last.visitsLeft, d: fmtDate(last.endDay) })}
                </div>
                {last.repeat && <div className="text-sm text-blue-700">{t('Vào lại trong ngày, không trừ thêm lượt.')}</div>}
                {last.balance > 0 && <div className="text-sm font-semibold text-red-700">{t('Hội viên còn nợ {a}', { a: fmtVnd(last.balance) })}</div>}
              </div>
            </div>
          )}

          {memberId && !e && <Loading />}
          {e && !last && (
            <Card
              title={
                <span>
                  {e.member.name} <span className="text-sm font-normal text-slate-400">{e.member.code}</span>
                </span>
              }
              actions={
                <Link to={`/members/${e.member.id}`} className="text-sm text-brand-700 hover:underline">
                  {t('Hồ sơ')}
                </Link>
              }
            >
              {e.member.balance > 0 && <p className="mb-2 text-sm font-semibold text-red-700">{t('Hội viên còn nợ {a}', { a: fmtVnd(e.member.balance) })}</p>}
              {e.todayCheckins > 0 && <p className="mb-2 text-sm text-blue-700">{t('Đã vào {n} lần hôm nay.', { n: e.todayCheckins })}</p>}
              {e.usable.length > 0 ? (
                <div className="space-y-2">
                  {e.usable.map((u) => (
                    <div key={u.membershipId} className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                      <div className="flex-1">
                        <div className="font-semibold">
                          {u.planName} <Badge color="emerald">{t(PLAN_KIND_LABELS[u.kind])}</Badge>
                        </div>
                        <div className="text-sm text-slate-600">
                          {u.visitsLeft === null ? t('Không giới hạn lượt') : t('Còn {n} buổi', { n: u.visitsLeft })} · {t('Hạn đến {d}', { d: fmtDate(u.endDay) })}
                        </div>
                      </div>
                      {can('checkin') && (
                        <Button loading={busy} onClick={() => void doCheckin(e.member.id, u.membershipId)}>
                          {u.checkedInToday ? t('Vào lại') : t('Cho vào')}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                  <XCircle size={28} />
                  <div className="font-semibold">{t('Không có gói dùng được, chưa cho vào.')}</div>
                </div>
              )}
              {e.blocked.length > 0 && (
                <div className="mt-3 space-y-1 text-sm">
                  {e.blocked.map((b) => (
                    <div key={b.membershipId} className="text-slate-600">
                      <span className="font-medium">{b.planName}</span>: <span className="text-red-700">{b.reason}</span>
                    </div>
                  ))}
                </div>
              )}
              {can('membership.sell') && (
                <div className="mt-3">
                  <Button variant="outline" size="sm" onClick={() => setSell(true)}>
                    {t('Bán / gia hạn gói')}
                  </Button>
                </div>
              )}
            </Card>
          )}
        </div>

        <Card tour="checkin-today" title={t('Lượt vào hôm nay ({n})', { n: today.data?.filter((c) => c.status === 'ok').length ?? 0 })}>
          {!today.data ? (
            <Loading />
          ) : today.data.length === 0 ? (
            <Empty title={t('Chưa có lượt vào')} />
          ) : (
            <div className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
              {today.data.map((c) => (
                <div key={c.id} className={cx('flex items-center gap-2 py-2 text-sm', c.status === 'void' && 'opacity-50')}>
                  <div className="w-16 shrink-0 whitespace-nowrap text-xs text-slate-500 tabular">{fmtTime(c.at)}</div>
                  <div className="flex-1">
                    <Link to={`/members/${c.memberId}`} className={cx('font-medium hover:underline', c.status === 'void' && 'line-through')}>
                      {c.memberName}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {c.planName}
                      {!c.counted && c.status === 'ok' && c.planKind !== 'time' && ` · ${t('không trừ lượt')}`}
                      {c.voidReason && ` · ${c.voidReason}`}
                    </div>
                  </div>
                  {c.status === 'ok' && can('checkin.void') && (
                    <Button size="xs" variant="ghost" onClick={() => setVoiding(c)}>
                      {t('Hủy')}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
      {sell && e && <SellDialog member={e.member} onClose={() => setSell(false)} />}
      {voiding && (
        <ReasonDialog
          title={t('Hủy lượt vào của {n}', { n: voiding.memberName })}
          danger
          busy={busy}
          onClose={() => setVoiding(null)}
          onSubmit={async (reason) => {
            if (await run(() => api.post(`/checkins/${voiding.id}/void`, { reason }), t('Đã hủy lượt vào'))) setVoiding(null);
          }}
        >
          <p className="text-sm text-slate-600">{t('Lượt đã trừ được trả lại vào gói.')}</p>
        </ReasonDialog>
      )}
    </div>
  );
}
