// SPDX-License-Identifier: GPL-3.0-or-later
// Bán kèm tại quầy: nước uống, thực phẩm bổ sung, phụ kiện (BR-29); mặt hàng, nhập / điều chỉnh tồn kho (BR-30); phiếu bán trong kỳ.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { PAY_METHOD_LABELS, PAY_METHODS, PRODUCT_CATEGORIES, PRODUCT_CATEGORY_LABELS, type MemberDto, type PayMethod, type ProductCategory, type ProductDto, type SaleDto } from '@gym/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd, todayIso } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs, cx } from '../components/ui.tsx';
import { MemberPicker, ReasonDialog, moneyStr, parseMoney, useAct } from '../components/gym.tsx';

export default function Shop() {
  const can = useApp((s) => s.can);
  const [tab, setTab] = useState<'pos' | 'products' | 'sales'>(can('shop.sell') ? 'pos' : 'products');
  const products = useQuery({ queryKey: ['products'], queryFn: () => api.get<ProductDto[]>('/products') });
  if (!products.data) return <Loading />;
  return (
    <div>
      <PageHeader title={t('Bán kèm')} />
      <Tabs
        tour="shop-tabs"
        value={tab}
        onChange={setTab}
        items={[
          ...(can('shop.sell') ? [{ id: 'pos' as const, label: t('Bán hàng') }] : []),
          { id: 'products', label: t('Mặt hàng ({n})', { n: products.data.length }) },
          { id: 'sales', label: t('Phiếu bán') },
        ]}
      />
      {tab === 'pos' && <Pos products={products.data.filter((p) => p.active)} />}
      {tab === 'products' && <Products list={products.data} />}
      {tab === 'sales' && <Sales />}
    </div>
  );
}

function Pos({ products }: { products: ProductDto[] }) {
  const { busy, run } = useAct();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [member, setMember] = useState<MemberDto | null>(null);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [discount, setDiscount] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [cat, setCat] = useState<'' | ProductCategory>('');
  const [key, setKey] = useState(newKey);
  const items = Object.entries(cart).filter(([, q]) => q > 0);
  const subtotal = items.reduce((s, [id, q]) => s + (products.find((p) => p.id === id)?.price ?? 0) * q, 0);
  const add = (id: string, d: number) => setCart({ ...cart, [id]: Math.max(0, (cart[id] ?? 0) + d) });
  const pay = async () => {
    const r = await run(
      () => api.post<SaleDto>('/sales', { clientKey: key, memberId: member?.id ?? null, items: items.map(([productId, qty]) => ({ productId, qty })), discount, discountReason, method, note: '' }),
      t('Đã bán hàng'),
    );
    if (r) {
      setCart({});
      setMember(null);
      setDiscount(0);
      setDiscountReason('');
      setKey(newKey());
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div data-tour="shop-products">
        <div className="mb-3 flex flex-wrap gap-1">
          <Button size="sm" variant={cat === '' ? 'primary' : 'outline'} onClick={() => setCat('')}>
            {t('Tất cả')}
          </Button>
          {PRODUCT_CATEGORIES.map((c) => (
            <Button key={c} size="sm" variant={cat === c ? 'primary' : 'outline'} onClick={() => setCat(c)}>
              {t(PRODUCT_CATEGORY_LABELS[c])}
            </Button>
          ))}
        </div>
        {products.length === 0 ? (
          <Empty title={t('Chưa có mặt hàng')}>{t('Thêm mặt hàng ở thẻ Mặt hàng.')}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {products
              .filter((p) => !cat || p.category === cat)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => add(p.id, 1)}
                  className={cx('rounded-lg border bg-white p-3 text-left hover:border-brand-400', (cart[p.id] ?? 0) > 0 ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200')}
                >
                  <div className="font-medium">{p.name}</div>
                  <div className="text-sm font-semibold tabular text-brand-700">{fmtVnd(p.price)}</div>
                  <div className={cx('text-xs', p.stock <= 0 ? 'text-red-600' : 'text-slate-500')}>{t('Tồn {n} {u}', { n: p.stock, u: p.unit })}</div>
                </button>
              ))}
          </div>
        )}
      </div>
      <Card tour="shop-cart" title={t('Đơn hàng')}>
        <div className="space-y-2">
          {items.map(([id, q]) => {
            const p = products.find((x) => x.id === id)!;
            return (
              <div key={id} className="flex items-center gap-2 text-sm">
                <span className="flex-1">{p.name}</span>
                <Button size="xs" variant="outline" onClick={() => add(id, -1)} aria-label={t('Bớt')}>
                  <Minus size={12} />
                </Button>
                <span className="w-6 text-center tabular">{q}</span>
                <Button size="xs" variant="outline" onClick={() => add(id, 1)} aria-label={t('Thêm')}>
                  <Plus size={12} />
                </Button>
                <span className="w-24 text-right tabular">{fmtVnd(p.price * q)}</span>
              </div>
            );
          })}
          {items.length === 0 && <p className="text-sm text-slate-500">{t('Bấm vào mặt hàng để thêm.')}</p>}
          <Field label={t('Hội viên (không bắt buộc)')}>
            <MemberPicker value={member} onChange={setMember} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('Giảm giá')}>
              <Input inputMode="numeric" value={moneyStr(discount)} onChange={(e) => setDiscount(parseMoney(e.target.value))} />
            </Field>
            <Field label={t('Lý do giảm')}>
              <Input value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} />
            </Field>
          </div>
          <div className="flex gap-1">
            {PAY_METHODS.map((m) => (
              <Button key={m} size="sm" variant={method === m ? 'primary' : 'outline'} onClick={() => setMethod(m)}>
                {t(PAY_METHOD_LABELS[m])}
              </Button>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-lg font-semibold">
            <span>{t('Thành tiền')}</span>
            <span className="tabular">{fmtVnd(Math.max(0, subtotal - discount))}</span>
          </div>
          <Button className="w-full" loading={busy} disabled={items.length === 0 || (discount > 0 && !discountReason.trim())} onClick={() => void pay()}>
            {t('Thu tiền')}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function Products({ list }: { list: ProductDto[] }) {
  const can = useApp((s) => s.can);
  const [edit, setEdit] = useState<ProductDto | 'new' | null>(null);
  const [stock, setStock] = useState<ProductDto | null>(null);
  return (
    <Card actions={can('stock.manage') && <Button size="sm" onClick={() => setEdit('new')}>{t('+ Thêm mặt hàng')}</Button>}>
      <div className="divide-y divide-slate-100">
        {list.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <div className="flex-1">
              <div className="font-medium">
                {p.name} {p.sku && <span className="text-xs text-slate-400">{p.sku}</span>} {!p.active && <Badge>{t('Ngừng bán')}</Badge>}
              </div>
              <div className="text-xs text-slate-500">{t(PRODUCT_CATEGORY_LABELS[p.category])}</div>
            </div>
            <span className="w-28 text-right tabular">{fmtVnd(p.price)}</span>
            <span className={cx('w-24 text-right tabular', p.stock <= 0 && 'text-red-600')}>
              {p.stock} {p.unit}
            </span>
            {can('stock.manage') && (
              <div className="flex gap-1">
                <Button size="xs" variant="outline" onClick={() => setStock(p)}>
                  {t('Nhập / chỉnh kho')}
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setEdit(p)}>
                  {t('Sửa')}
                </Button>
              </div>
            )}
          </div>
        ))}
        {list.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Chưa có mặt hàng.')}</p>}
      </div>
      {edit && <ProductForm v={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {stock && <StockDialog p={stock} onClose={() => setStock(null)} />}
    </Card>
  );
}

function ProductForm({ v, onClose }: { v: ProductDto | null; onClose: () => void }) {
  const { busy, run } = useAct();
  const [f, setF] = useState({ sku: v?.sku ?? '', name: v?.name ?? '', category: (v?.category ?? 'drink') as ProductCategory, unit: v?.unit ?? t('chai'), price: v?.price ?? 0, active: v?.active ?? true });
  const save = async () => (await run(() => (v ? api.put(`/products/${v.id}`, f) : api.post('/products', f)), t('Đã lưu mặt hàng'))) && onClose();
  return (
    <Modal
      open
      onClose={onClose}
      title={v ? t('Sửa mặt hàng') : t('Thêm mặt hàng')}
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
        <Field label={t('Tên hàng')} className="sm:col-span-2">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
        </Field>
        <Field label={t('Mã hàng')}>
          <Input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
        </Field>
        <Field label={t('Nhóm')}>
          <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ProductCategory })}>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(PRODUCT_CATEGORY_LABELS[c])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Đơn vị')}>
          <Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} />
        </Field>
        <Field label={t('Giá bán')}>
          <Input inputMode="numeric" value={moneyStr(f.price)} onChange={(e) => setF({ ...f, price: parseMoney(e.target.value) })} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          {t('Đang bán')}
        </label>
      </div>
    </Modal>
  );
}

function StockDialog({ p, onClose }: { p: ProductDto; onClose: () => void }) {
  const { busy, run } = useAct();
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const save = async () => (await run(() => api.post('/stock', { productId: p.id, qty: Number(qty), note }), t('Đã cập nhật tồn kho'))) && onClose();
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Nhập / chỉnh kho: {n}', { n: p.name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={busy} disabled={!Number(qty)} onClick={() => void save()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{t('Đang tồn {n} {u}. Nhập số dương khi nhập hàng, số âm khi hư hỏng / kiểm kho thiếu.', { n: p.stock, u: p.unit })}</p>
        <Field label={t('Số lượng')}>
          <Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
        </Field>
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function Sales() {
  const can = useApp((s) => s.can);
  const { busy, run } = useAct();
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const [voiding, setVoiding] = useState<SaleDto | null>(null);
  const q = useQuery({ queryKey: ['sales', from, to], queryFn: () => api.get<SaleDto[]>(`/sales?from=${from}&to=${to}`) });
  const done = (q.data ?? []).filter((s) => s.status === 'done');
  return (
    <Card
      actions={
        <div className="flex items-center gap-2">
          <Input type="date" className="h-8 w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" className="h-8 w-36" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      }
      title={t('{n} phiếu · {a}', { n: done.length, a: fmtVnd(done.reduce((s, x) => s + x.total, 0)) })}
    >
      {!q.data ? (
        <Loading />
      ) : (
        <div className="divide-y divide-slate-100">
          {q.data.map((s) => (
            <div key={s.id} className={cx('flex flex-wrap items-center gap-3 py-2 text-sm', s.status === 'void' && 'text-slate-400 line-through')}>
              <span className="w-36 tabular">{fmtDateTime(s.createdAt)}</span>
              <span className="w-28 text-xs">{s.code}</span>
              <span className="flex-1">
                {s.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}
                {s.memberName && <span className="text-slate-500"> · {s.memberName}</span>}
                {s.voidReason && <span className="text-xs"> · {s.voidReason}</span>}
              </span>
              <span className="w-24">{t(PAY_METHOD_LABELS[s.method])}</span>
              <span className="w-24 text-right tabular">{fmtVnd(s.total)}</span>
              {s.status === 'done' && can('fee.void') && (
                <Button size="xs" variant="ghost" onClick={() => setVoiding(s)}>
                  {t('Hủy')}
                </Button>
              )}
            </div>
          ))}
          {q.data.length === 0 && <p className="py-2 text-sm text-slate-500">{t('Không có phiếu bán từ {a} đến {b}.', { a: fmtDate(from), b: fmtDate(to) })}</p>}
        </div>
      )}
      {voiding && (
        <ReasonDialog
          title={t('Hủy phiếu bán {c}', { c: voiding.code })}
          danger
          busy={busy}
          onClose={() => setVoiding(null)}
          onSubmit={async (reason) => (await run(() => api.post(`/sales/${voiding.id}/void`, { reason }), t('Đã hủy phiếu bán'))) && setVoiding(null)}
        >
          <p className="text-sm text-slate-600">{t('Hàng được trả lại kho. Chỉ hủy được phiếu trong ngày chưa kiểm két.')}</p>
        </ReasonDialog>
      )}
    </Card>
  );
}
