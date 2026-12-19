// SPDX-License-Identifier: GPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { CalendarDays, ScanLine, Users } from 'lucide-react';
import { ROLE_LABELS, type ShopDto } from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { Card, PageHeader } from '../components/ui.tsx';
import { ReportSection } from './Reports.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';

export default function Dashboard() {
  const me = useApp((s) => s.me)!;
  const can = useApp((s) => s.can);
  // Người xem được báo cáo: Tổng quan gồm luôn báo cáo (lối tắt thu gọn); người khác thấy hướng dẫn dùng
  const report = can('report.view');
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const links = [
    can('checkin') && { to: '/checkin', icon: <ScanLine size={22} />, title: t('Check-in'), text: t('Quét thẻ, kiểm gói, cho hội viên vào') },
    can('schedule.view') && { to: '/schedule', icon: <CalendarDays size={22} />, title: t('Lịch tập'), text: t('Buổi lớp nhóm và buổi PT trong tuần') },
    can('member.view') && { to: '/members', icon: <Users size={22} />, title: t('Hội viên'), text: t('Hồ sơ, gói tập, gia hạn, thu tiền') },
  ].filter(Boolean) as { to: string; icon: React.ReactNode; title: string; text: string }[];
  return (
    <div className="space-y-4">
      <PageHeader title={shop.data?.name ?? 'HOLO Gym'} subtitle={`${me.fullName} · ${t(ROLE_LABELS[me.role])}`} />
      <OnboardingChecklist />
      <div className="grid gap-3 sm:grid-cols-3 print:hidden">
        {links.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className={
              report
                ? 'flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-brand-300 hover:shadow-sm'
                : 'rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-300 hover:shadow-sm'
            }
          >
            <div className="text-brand-600">{l.icon}</div>
            <div className={report ? 'font-semibold' : 'mt-2 font-semibold'}>{l.title}</div>
            {!report && <div className="text-sm text-slate-500">{l.text}</div>}
          </Link>
        ))}
      </div>
      {report ? (
        <ReportSection />
      ) : (
        <Card title={t('Cách dùng HOLO Gym')}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>{t('Mở Lịch tập để xem buổi lớp nhóm và buổi PT của bạn trong tuần.')}</li>
            <li>{t('Hết buổi lớp: bấm vào buổi, đánh dấu từng hội viên có mặt hay vắng rồi lưu.')}</li>
            <li>{t('Xong buổi PT: bấm vào buổi, xác nhận đã tập hoặc vắng để tính buổi và tiền công.')}</li>
          </ol>
        </Card>
      )}
    </div>
  );
}
