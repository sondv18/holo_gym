// SPDX-License-Identifier: GPL-3.0-or-later
// Thu tiền: công nợ hội viên (gói tập, tủ đồ, phí chuyển nhượng…), phiếu thu / chi theo ngày.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PAY_METHOD_LABELS, type DebtRowDto, type PaymentDto } from '@gym/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtVnd, todayIso } from '../lib/format.ts';
import { printReceipt } from '../lib/print.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, Card, Field, Input, Loading, PageHeader, Tabs } from '../components/ui.tsx';
import { ReasonDialog, useAct } from '../components/gym.tsx';

export default function Fees() {
  const [tab, setTab] = useState<'debts' | 'payments'>('debts');
  return (
    <div>
      <PageHeader title={t('Thu tiền, công nợ')} />
      <Tabs
        tour="fees-tabs"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'debts', label: t('Công nợ') },
          { id: 'payments', label: t('Phiếu thu, phiếu chi') },
        ]}
      />
      {tab === 'debts' && <Debts />}
      {tab === 'payments' && <Payments />}
    </div>
  );
}

function Debts() {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const list = useQuery({ queryKey: ['debts', q, all], queryFn: () => api.get<DebtRowDto[]>(`/fees/debts?q=${encodeURIComponent(q)}${all ? '&all=1' : ''}`) });
  const total = (list.data ?? []).reduce((s, r) => s + Math.max(0, r.balance), 0);
  return (
    <Card>
      <div data-tour="fees-debts" className="mb-3 flex flex-wrap items-center gap-2">
        <Input className="w-64" placeholder={t('Tìm tên, mã, số điện thoại…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          {t('Hiện cả hội viên đã đóng đủ')}
        </label>
        <span className="ml-auto text-sm">
          {t('Tổng nợ')}: <b className="font-semibold text-red-700">{fmtVnd(total)}</b>
        </span>
        <Button data-tour="fees-export" variant="outline" size="sm" onClick={() => download('/fees/debts/export', 'cong-no.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
          {t('Xuất Excel')}
        </Button>
      </div>
      {!list.data ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5">{t('Hội viên')}</th>
                <th>{t('Điện thoại')}</th>
                <th className="text-right">{t('Phải thu')}</th>
                <th className="text-right">{t('Đã thu')}</th>
                <th className="text-right">{t('Đã hoàn')}</th>
                <th className="text-right">{t('Còn nợ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.data.map((r) => (
                <tr key={r.memberId}>
                  <td className="py-1.5">
                    <Link className="font-medium hover:underline" to={`/members/${r.memberId}`}>
                      {r.name}
                    </Link>{' '}
                    <span className="text-xs text-slate-400">{r.code}</span>
                  </td>
                  <td className="text-slate-600">{r.phone}</td>
                  <td className="text-right tabular">{fmtVnd(r.charged)}</td>
                  <td className="text-right tabular">{fmtVnd(r.paid)}</td>
                  <td className="text-right tabular">{fmtVnd(r.refunded)}</td>
                  <td className={`text-right font-semibold tabular ${r.balance > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{fmtVnd(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.data.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Không có hội viên nào còn nợ hoặc đang dư tiền.')}</p>}
        </div>
      )}
    </Card>
  );
}

function Payments() {
  const can = useApp((s) => s.can);
  const { busy, run } = useAct();
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const [voidId, setVoidId] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['payments', from, to], queryFn: () => api.get<PaymentDto[]>(`/fees/payments?from=${from}&to=${to}`) });
  const done = (list.data ?? []).filter((p) => p.status === 'done');
  const inSum = done.filter((p) => p.kind === 'receipt').reduce((s, p) => s + p.amount, 0);
  const outSum = done.filter((p) => p.kind === 'refund').reduce((s, p) => s + p.amount, 0);
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Field label={t('Từ ngày')}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <span className="ml-auto text-sm">
          {t('Thu')}: <b className="font-semibold">{fmtVnd(inSum)}</b> · {t('Hoàn')}: <b className="font-semibold text-red-700">{fmtVnd(outSum)}</b>
        </span>
      </div>
      {!list.data ? (
        <Loading />
      ) : (
        <div className="divide-y divide-slate-100">
          {list.data.map((p) => (
            <div key={p.id} className={`flex flex-wrap items-center gap-3 py-2 text-sm ${p.status === 'void' ? 'text-slate-400 line-through' : ''}`}>
              <span className="w-32 font-medium">{p.code}</span>
              <span className="w-24 tabular">{fmtDate(p.day)}</span>
              <Link className="min-w-40 flex-1 hover:underline" to={`/members/${p.memberId}`}>
                {p.memberName} <span className="text-xs text-slate-400">{p.memberCode}</span>
              </Link>
              <span className="w-28">{t(PAY_METHOD_LABELS[p.method])}</span>
              <span className="w-28 text-xs text-slate-500">{p.createdBy}</span>
              <span className={`w-28 text-right tabular ${p.kind === 'refund' ? 'text-red-700' : ''}`}>
                {p.kind === 'refund' ? '−' : ''}
                {fmtVnd(p.amount)}
              </span>
              <Button size="xs" variant="ghost" onClick={() => void printReceipt(p.id)}>
                {t('In')}
              </Button>
              {p.status === 'done' && can('fee.void') && (
                <Button size="xs" variant="ghost" onClick={() => setVoidId(p.id)}>
                  {t('Hủy')}
                </Button>
              )}
            </div>
          ))}
          {list.data.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Không có phiếu nào trong khoảng ngày này.')}</p>}
        </div>
      )}
      {voidId && (
        <ReasonDialog title={t('Hủy phiếu')} label={t('Lý do hủy')} danger busy={busy} onClose={() => setVoidId(null)} onSubmit={async (reason) => (await run(() => api.post(`/fees/payments/${voidId}/void`, { reason }), t('Đã hủy phiếu'))) && setVoidId(null)}>
          <p className="text-sm text-slate-600">{t('Chỉ hủy được phiếu trong ngày chưa kiểm két. Ngày đã chốt thì lập phiếu điều chỉnh.')}</p>
        </ReasonDialog>
      )}
    </Card>
  );
}
