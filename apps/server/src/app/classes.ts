// SPDX-License-Identifier: GPL-3.0-or-later
// Lớp nhóm (yoga, zumba…) có lịch và giới hạn chỗ đặt trước (docs/02-dac-ta.md mục 6: BR-16..20).
import type { z } from 'zod';
import {
  hmToMin,
  minuteOf,
  planDates,
  addDays,
  roleCan,
  type BookCancelInput,
  type BookingDto,
  type BookInput,
  type ClassCancelInput,
  type ClassDto,
  type ClassInput,
  type MarkClassInput,
  type PatternItem,
  type SessionCancelInput,
  type SessionDetailDto,
  type SessionDto,
  type SessionEditInput,
} from '@gym/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { assertOpen } from './payroll.ts';
import { getPolicy } from './policy.ts';
import { assertBranch, assertOwnSession, trainerFilter } from './scope.ts';
import { assertNoConflict, findConflicts } from './slots.ts';
import { blockReason } from './memberships.ts';
import { loadMemberRow } from './members.ts';

// ---------- lớp
const CLASS_SQL = `SELECT c.*, b.name AS branch_name, r.name AS room_name, s.name AS coach_name,
  (SELECT COUNT(*) FROM class_sessions x WHERE x.class_id = c.id AND x.status = 'done') AS sessions_done,
  (SELECT COUNT(*) FROM class_sessions x WHERE x.class_id = c.id AND x.status <> 'cancelled') AS sessions_planned
  FROM classes c JOIN branches b ON b.id = c.branch_id LEFT JOIN rooms r ON r.id = c.room_id LEFT JOIN staff s ON s.id = c.coach_id`;

export function classDto(r: Row): ClassDto {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    style: r.style,
    branchId: r.branch_id,
    branchName: r.branch_name,
    roomId: r.room_id,
    roomName: r.room_name ?? null,
    coachId: r.coach_id,
    coachName: r.coach_name ?? null,
    capacity: r.capacity,
    startDay: r.start_day,
    endDay: r.end_day,
    minutes: r.minutes,
    coachRate: r.coach_rate ?? null,
    pattern: JSON.parse(r.pattern_json) as PatternItem[],
    status: r.status,
    note: r.note,
    sessionsPlanned: r.sessions_planned,
    sessionsDone: r.sessions_done,
    cancelReason: r.cancel_reason ?? null,
  };
}

export function loadClass(ctx: AppContext, actor: Actor, id: string): Row {
  const c = ctx.db.get<Row>('SELECT * FROM classes WHERE id = ?', id);
  if (!c) throw notFound('Lớp');
  assertBranch(actor, c.branch_id);
  return c;
}
export const getClassDto = (ctx: AppContext, id: string): ClassDto => classDto(ctx.db.get<Row>(`${CLASS_SQL} WHERE c.id = ?`, id)!);

export function listClasses(ctx: AppContext, actor: Actor, q: { status?: string }): ClassDto[] {
  requirePerm(actor, 'schedule.view');
  const coach = trainerFilter(actor);
  return ctx.db
    .all<Row>(
      `${CLASS_SQL} WHERE (? IS NULL OR c.branch_id = ?) AND (? IS NULL OR c.status = ?)
       AND (? IS NULL OR c.coach_id = ? OR EXISTS (SELECT 1 FROM class_sessions x WHERE x.class_id = c.id AND x.coach_id = ?))
       ORDER BY CASE c.status WHEN 'open' THEN 0 WHEN 'finished' THEN 1 ELSE 2 END, c.code`,
      actor.branchId,
      actor.branchId,
      q.status || null,
      q.status || null,
      coach,
      coach,
      coach,
    )
    .map(classDto);
}

function checkRefs(ctx: AppContext, actor: Actor, i: z.infer<typeof ClassInput>): void {
  assertBranch(actor, i.branchId);
  if (!ctx.db.get('SELECT 1 FROM branches WHERE id = ?', i.branchId)) throw notFound('Chi nhánh');
  if (i.roomId) {
    const r = ctx.db.get<Row>('SELECT branch_id FROM rooms WHERE id = ?', i.roomId);
    if (!r) throw notFound('Phòng');
    if (r.branch_id !== i.branchId) throw badRequest('Phòng không thuộc chi nhánh của lớp');
  }
  if (i.coachId && !ctx.db.get('SELECT 1 FROM staff WHERE id = ? AND is_trainer = 1', i.coachId)) throw notFound('Huấn luyện viên');
}

export function saveClass(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof ClassInput>): ClassDto {
  requirePerm(actor, 'class.manage');
  checkRefs(ctx, actor, i);
  const now = ctx.now();
  const cid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM classes WHERE code = ? AND id <> ?', i.code, cid)) throw conflict('CODE_TAKEN', 'Mã lớp đã có');
    if (id) {
      const cur = loadClass(ctx, actor, id);
      if (cur.status === 'cancelled') throw conflict('CLASS_CANCELLED', 'Lớp đã hủy');
      ctx.db.run(
        `UPDATE classes SET code=?, name=?, style=?, branch_id=?, room_id=?, coach_id=?, capacity=?, start_day=?, end_day=?, minutes=?, coach_rate=?, pattern_json=?, status=?, note=?, updated_at=? WHERE id=?`,
        i.code,
        i.name,
        i.style,
        i.branchId,
        i.roomId,
        i.coachId,
        i.capacity,
        i.startDay,
        i.endDay,
        i.minutes,
        i.coachRate,
        JSON.stringify(i.pattern),
        i.status,
        i.note,
        now,
        id,
      );
      // Đổi phòng / HLV của lớp: áp cho các buổi chưa dạy từ hôm nay, vẫn chặn trùng
      if (cur.room_id !== i.roomId || cur.coach_id !== i.coachId) {
        for (const s of ctx.db.all<Row>("SELECT * FROM class_sessions WHERE class_id = ? AND status = 'scheduled' AND day >= ?", id, shopDay(ctx))) {
          const roomId = cur.room_id !== i.roomId && s.room_id === cur.room_id ? i.roomId : s.room_id;
          const coachId = cur.coach_id !== i.coachId && s.coach_id === cur.coach_id ? i.coachId : s.coach_id;
          assertNoConflict(ctx, { day: s.day, startMin: s.start_min, endMin: s.end_min, roomId, staffId: coachId }, [s.id]);
          ctx.db.run('UPDATE class_sessions SET room_id = ?, coach_id = ?, updated_at = ? WHERE id = ?', roomId, coachId, now, s.id);
        }
      }
      ctx.audit(actor, 'class.update', 'class', id, { before: cur, after: i });
    } else {
      ctx.db.run(
        `INSERT INTO classes(id, code, name, style, branch_id, room_id, coach_id, capacity, start_day, end_day, minutes, coach_rate, pattern_json, status, note, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        cid,
        i.code,
        i.name,
        i.style,
        i.branchId,
        i.roomId,
        i.coachId,
        i.capacity,
        i.startDay,
        i.endDay,
        i.minutes,
        i.coachRate,
        JSON.stringify(i.pattern),
        i.status,
        i.note,
        actor.userId,
        now,
        now,
      );
      ctx.audit(actor, 'class.create', 'class', cid, i);
    }
  });
  ctx.notify('schedule');
  return getClassDto(ctx, cid);
}

/**
 * BR-16: sinh buổi theo mẫu tuần từ ngày bắt đầu (không trước hôm nay) đến ngày kết thúc, bỏ ngày lễ và buổi đã có.
 * Một buổi trùng phòng / HLV thì không sinh buổi nào.
 */
export function generateSessions(ctx: AppContext, actor: Actor, classId: string): ClassDto {
  requirePerm(actor, 'class.manage');
  ctx.db.tx(() => {
    const c = loadClass(ctx, actor, classId);
    if (c.status !== 'open') throw conflict('CLASS_CLOSED', 'Lớp không còn mở');
    const pattern = JSON.parse(c.pattern_json) as PatternItem[];
    if (!pattern.length) throw badRequest('Lớp chưa có lịch tuần');
    const today = shopDay(ctx);
    const from = c.start_day > today ? c.start_day : today;
    const have = new Set(ctx.db.all<Row>('SELECT day, start_min FROM class_sessions WHERE class_id = ?', classId).map((r) => `${r.day}|${r.start_min}`));
    const plan = planDates(from, c.end_day, pattern, c.minutes, getPolicy(ctx).holidays).filter((p) => !have.has(`${p.day}|${p.startMin}`));
    const clashes = plan.flatMap((p) => findConflicts(ctx, { ...p, roomId: c.room_id, staffId: c.coach_id }));
    if (clashes.length) {
      const f = clashes[0]!;
      throw conflict(f.kind === 'room' ? 'ROOM_CONFLICT' : 'TRAINER_CONFLICT', `Trùng lịch với ${f.label} ngày ${f.day} lúc ${f.time} (${clashes.length} buổi trùng)`, clashes);
    }
    const now = ctx.now();
    for (const p of plan)
      ctx.db.run(
        "INSERT INTO class_sessions(id, class_id, day, start_min, end_min, room_id, coach_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,'scheduled',?,?)",
        uuidv7(),
        classId,
        p.day,
        p.startMin,
        p.endMin,
        c.room_id,
        c.coach_id,
        now,
        now,
      );
    ctx.audit(actor, 'class.generate', 'class', classId, { count: plan.length });
  });
  ctx.notify('schedule');
  return getClassDto(ctx, classId);
}

// ---------- buổi lớp
const SESSION_SQL = `SELECT s.*, c.code AS class_code, c.name AS class_name, c.style, c.branch_id, c.capacity, r.name AS room_name, t.name AS coach_name,
  (SELECT COUNT(*) FROM class_bookings b WHERE b.session_id = s.id AND b.status <> 'cancelled') AS booked
  FROM class_sessions s JOIN classes c ON c.id = s.class_id LEFT JOIN rooms r ON r.id = s.room_id LEFT JOIN staff t ON t.id = s.coach_id`;

export function sessionDto(r: Row): SessionDto {
  return {
    id: r.id,
    classId: r.class_id,
    classCode: r.class_code,
    className: r.class_name,
    style: r.style,
    branchId: r.branch_id,
    day: r.day,
    startMin: r.start_min,
    endMin: r.end_min,
    roomId: r.room_id,
    roomName: r.room_name ?? null,
    coachId: r.coach_id,
    coachName: r.coach_name ?? null,
    capacity: r.capacity,
    booked: r.booked,
    status: r.status,
    coachPay: r.coach_pay,
    cancelReason: r.cancel_reason ?? null,
  };
}

export function loadSession(ctx: AppContext, actor: Actor, id: string): Row {
  const s = ctx.db.get<Row>('SELECT s.*, c.branch_id, c.capacity, c.coach_rate, c.code AS class_code FROM class_sessions s JOIN classes c ON c.id = s.class_id WHERE s.id = ?', id);
  if (!s) throw notFound('Buổi lớp');
  assertBranch(actor, s.branch_id);
  return s;
}
export const getSessionDto = (ctx: AppContext, id: string): SessionDto => sessionDto(ctx.db.get<Row>(`${SESSION_SQL} WHERE s.id = ?`, id)!);

export function listSessions(ctx: AppContext, actor: Actor, q: { from: string; to: string; classId?: string; coachId?: string; includeCancelled?: boolean }): SessionDto[] {
  requirePerm(actor, 'schedule.view');
  const coach = trainerFilter(actor) ?? q.coachId ?? null;
  return ctx.db
    .all<Row>(
      `${SESSION_SQL} WHERE s.day >= ? AND s.day <= ? AND (? IS NULL OR c.branch_id = ?) AND (? IS NULL OR s.class_id = ?)
       AND (? IS NULL OR s.coach_id = ?) AND (? = 1 OR s.status <> 'cancelled') ORDER BY s.day, s.start_min, c.code LIMIT 3000`,
      q.from,
      q.to,
      actor.branchId,
      actor.branchId,
      q.classId || null,
      q.classId || null,
      coach,
      coach,
      q.includeCancelled ? 1 : 0,
    )
    .map(sessionDto);
}

const BOOK_SQL = `SELECT b.*, m.name AS member_name, m.code AS member_code, e.code AS ms_code, s.day, s.start_min, c.name AS class_name
  FROM class_bookings b JOIN members m ON m.id = b.member_id JOIN memberships e ON e.id = b.membership_id
  JOIN class_sessions s ON s.id = b.session_id JOIN classes c ON c.id = s.class_id`;
const bookingDto = (r: Row): BookingDto => ({
  id: r.id,
  sessionId: r.session_id,
  memberId: r.member_id,
  memberName: r.member_name,
  memberCode: r.member_code,
  membershipId: r.membership_id,
  membershipCode: r.ms_code,
  status: r.status,
  counted: !!r.counted,
  day: r.day,
  startMin: r.start_min,
  className: r.class_name,
  createdAt: r.created_at,
  cancelReason: r.cancel_reason ?? null,
});
export const bookingsOf = (ctx: AppContext, memberId: string): BookingDto[] =>
  ctx.db.all<Row>(`${BOOK_SQL} WHERE b.member_id = ? ORDER BY s.day DESC, s.start_min DESC LIMIT 200`, memberId).map(bookingDto);

export function sessionDetail(ctx: AppContext, actor: Actor, id: string): SessionDetailDto {
  requirePerm(actor, 'schedule.view');
  const s = loadSession(ctx, actor, id);
  const coach = trainerFilter(actor);
  if (coach && s.coach_id !== coach) throw forbidden('Huấn luyện viên chỉ xem buổi mình dạy');
  const canMark = roleCan(actor.role, 'class.mark') && (actor.role !== 'trainer' || s.coach_id === actor.staffId);
  return {
    ...getSessionDto(ctx, id),
    bookings: ctx.db.all<Row>(`${BOOK_SQL} WHERE b.session_id = ? ORDER BY b.status = 'cancelled', m.name COLLATE NOCASE`, id).map(bookingDto),
    canMark: canMark && s.status !== 'cancelled' && s.day <= shopDay(ctx),
    locked: !!ctx.db.get("SELECT 1 FROM payroll_periods WHERE status = 'closed' AND from_day <= ? AND to_day >= ?", s.day, s.day),
  };
}

/** Đổi lịch một buổi: kiểm trùng, bắt buộc lý do, lưu lịch sử. */
export function editSession(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof SessionEditInput>): SessionDto {
  requirePerm(actor, 'class.manage');
  ctx.db.tx(() => {
    const s = loadSession(ctx, actor, id);
    if (s.status !== 'scheduled') throw conflict('SESSION_LOCKED', 'Chỉ đổi lịch được buổi chưa dạy');
    assertOpen(ctx, s.day);
    assertOpen(ctx, i.day);
    if (i.roomId) {
      const r = ctx.db.get<Row>('SELECT branch_id FROM rooms WHERE id = ?', i.roomId);
      if (!r) throw notFound('Phòng');
      if (r.branch_id !== s.branch_id) throw badRequest('Phòng không thuộc chi nhánh của lớp');
    }
    if (i.coachId && !ctx.db.get('SELECT 1 FROM staff WHERE id = ? AND is_trainer = 1', i.coachId)) throw notFound('Huấn luyện viên');
    const slot = { day: i.day, startMin: hmToMin(i.start), endMin: hmToMin(i.start) + i.minutes, roomId: i.roomId, staffId: i.coachId };
    if (slot.endMin > 24 * 60) throw badRequest('Giờ kết thúc vượt quá nửa đêm');
    assertNoConflict(ctx, slot, [id]);
    const before = { day: s.day, startMin: s.start_min, endMin: s.end_min, roomId: s.room_id, coachId: s.coach_id };
    ctx.db.run('UPDATE class_sessions SET day=?, start_min=?, end_min=?, room_id=?, coach_id=?, updated_at=? WHERE id=?', slot.day, slot.startMin, slot.endMin, slot.roomId, slot.staffId, ctx.now(), id);
    ctx.db.run(
      'INSERT INTO session_changes(id, session_id, before_json, after_json, reason, user_id, created_at) VALUES (?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      JSON.stringify(before),
      JSON.stringify(slot),
      i.reason,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'session.reschedule', 'class_session', id, { before, after: slot, reason: i.reason });
  });
  ctx.notify('schedule');
  return getSessionDto(ctx, id);
}

function cancelSessionRow(ctx: AppContext, actor: Actor, id: string, reason: string): void {
  const now = ctx.now();
  ctx.db.run("UPDATE class_sessions SET status='cancelled', cancel_reason=?, cancelled_by=?, cancelled_at=?, updated_at=? WHERE id=?", reason, actor.userId, now, now, id);
  ctx.db.run(
    "UPDATE class_bookings SET status='cancelled', cancel_reason=?, cancelled_by=?, cancelled_at=? WHERE session_id=? AND status='booked'",
    `Buổi bị hủy: ${reason}`,
    actor.userId,
    now,
    id,
  );
}

/** BR-20: hủy buổi lớp: lý do; các chỗ đã đặt tự hủy, không trừ lượt. */
export function cancelSession(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof SessionCancelInput>): SessionDto {
  requirePerm(actor, 'class.manage');
  ctx.db.tx(() => {
    const s = loadSession(ctx, actor, id);
    if (s.status !== 'scheduled') throw conflict('SESSION_LOCKED', 'Chỉ hủy được buổi chưa dạy');
    assertOpen(ctx, s.day);
    cancelSessionRow(ctx, actor, id, i.reason);
    ctx.audit(actor, 'session.cancel', 'class_session', id, { reason: i.reason });
  });
  ctx.notify('schedule', 'members');
  return getSessionDto(ctx, id);
}

/** Hủy lớp: hủy mọi buổi chưa dạy và chỗ đã đặt. */
export function cancelClass(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ClassCancelInput>): ClassDto {
  requirePerm(actor, 'class.manage');
  ctx.db.tx(() => {
    const c = loadClass(ctx, actor, id);
    if (c.status === 'cancelled') throw conflict('CLASS_CANCELLED', 'Lớp đã hủy');
    for (const s of ctx.db.all<Row>("SELECT id FROM class_sessions WHERE class_id = ? AND status = 'scheduled'", id)) cancelSessionRow(ctx, actor, s.id, i.reason);
    ctx.db.run("UPDATE classes SET status='cancelled', cancel_reason=?, updated_at=? WHERE id=?", i.reason, ctx.now(), id);
    ctx.audit(actor, 'class.cancel', 'class', id, { reason: i.reason });
  });
  ctx.notify('schedule', 'members');
  return getClassDto(ctx, id);
}

/** Phút còn lại đến giờ bắt đầu buổi (âm = đã bắt đầu). */
function minutesUntil(ctx: AppContext, s: Row): number {
  const tz = getShop(ctx).timezone || undefined;
  const today = shopDay(ctx);
  const now = minuteOf(ctx.now(), tz);
  const days = Math.round((Date.parse(`${s.day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days * 24 * 60 + s.start_min - now;
}

/** BR-17: đặt chỗ lớp nhóm: gói hợp lệ vào ngày lớp, còn chỗ, không trùng, trong số ngày mở đặt trước. */
export function book(ctx: AppContext, actor: Actor, i: z.infer<typeof BookInput>): BookingDto {
  requirePerm(actor, 'booking.manage');
  const dup = ctx.db.get<Row>('SELECT id FROM class_bookings WHERE client_key = ?', i.clientKey);
  if (dup) return bookingDto(ctx.db.get<Row>(`${BOOK_SQL} WHERE b.id = ?`, dup.id)!);
  let id = '';
  ctx.db.tx(() => {
    const s = loadSession(ctx, actor, i.sessionId);
    loadMemberRow(ctx, actor, i.memberId);
    if (s.status !== 'scheduled') throw conflict('SESSION_CLOSED', 'Buổi đã dạy hoặc đã hủy');
    if (minutesUntil(ctx, s) <= 0) throw conflict('SESSION_STARTED', 'Buổi đã bắt đầu');
    if (s.day > addDays(shopDay(ctx), getPolicy(ctx).bookAheadDays)) throw conflict('TOO_EARLY', `Chỉ đặt trước tối đa ${getPolicy(ctx).bookAheadDays} ngày`);
    if (ctx.db.get("SELECT 1 FROM class_bookings WHERE session_id = ? AND member_id = ? AND status <> 'cancelled'", s.id, i.memberId)) throw conflict('ALREADY_BOOKED', 'Hội viên đã đặt chỗ buổi này');
    const booked = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM class_bookings WHERE session_id = ? AND status <> 'cancelled'", s.id)!.n as number;
    if (booked >= s.capacity) throw conflict('CLASS_FULL', `Lớp đã đủ ${s.capacity} chỗ`);
    const list = ctx.db.all<Row>("SELECT * FROM memberships WHERE member_id = ? AND status = 'active' ORDER BY kind = 'time' DESC, end_day", i.memberId);
    const cand = i.membershipId ? list.filter((m) => m.id === i.membershipId) : list;
    const reasons: string[] = [];
    const ms = cand.find((m) => {
      const why = blockReason(ctx, m, s.day, s.branch_id, { forClass: true });
      if (why) reasons.push(`${m.plan_name}: ${why}`);
      return !why;
    });
    if (!ms) throw conflict('NO_VALID_PLAN', reasons.length ? `Không đặt được: ${reasons.join('; ')}` : 'Hội viên chưa có gói tập');
    id = uuidv7();
    ctx.db.run(
      "INSERT INTO class_bookings(id, session_id, member_id, membership_id, status, client_key, created_by, created_at) VALUES (?,?,?,?,'booked',?,?,?)",
      id,
      s.id,
      i.memberId,
      ms.id,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'booking.create', 'class_booking', id, { sessionId: s.id, memberId: i.memberId, membershipId: ms.id });
  });
  ctx.notify('schedule', 'members');
  return bookingDto(ctx.db.get<Row>(`${BOOK_SQL} WHERE b.id = ?`, id)!);
}

/** BR-18: hủy chỗ: phải trước giờ lớp số phút theo chính sách; trễ hơn cần quyền quản lý lớp. */
export function cancelBooking(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof BookCancelInput>): BookingDto {
  requirePerm(actor, 'booking.manage');
  ctx.db.tx(() => {
    const b = ctx.db.get<Row>('SELECT * FROM class_bookings WHERE id = ?', id);
    if (!b) throw notFound('Chỗ đặt');
    const s = loadSession(ctx, actor, b.session_id);
    if (b.status !== 'booked') throw conflict('BOOKING_CLOSED', 'Chỗ đặt đã hủy hoặc đã điểm danh');
    const limit = getPolicy(ctx).cancelBeforeMinutes;
    const late = minutesUntil(ctx, s) < limit;
    if (late && !roleCan(actor.role, 'class.manage')) throw conflict('TOO_LATE', `Chỉ hủy được trước giờ lớp ${limit} phút; quản lý mới hủy muộn được`);
    if (late && !i.reason.trim()) throw badRequest('Hủy muộn cần nhập lý do');
    ctx.db.run("UPDATE class_bookings SET status='cancelled', cancel_reason=?, cancelled_by=?, cancelled_at=? WHERE id=?", i.reason || null, actor.userId, ctx.now(), id);
    ctx.audit(actor, 'booking.cancel', 'class_booking', id, { reason: i.reason, late });
  });
  ctx.notify('schedule', 'members');
  return bookingDto(ctx.db.get<Row>(`${BOOK_SQL} WHERE b.id = ?`, id)!);
}

/** BR-19: điểm danh lớp: có mặt / vắng không báo; buổi xong, chốt tiền HLV; vắng có thể trừ lượt theo chính sách. */
export function markSession(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof MarkClassInput>): SessionDetailDto {
  requirePerm(actor, 'class.mark');
  ctx.db.tx(() => {
    const s = loadSession(ctx, actor, id);
    assertOwnSession(actor, s.coach_id);
    if (s.status === 'cancelled') throw conflict('SESSION_CANCELLED', 'Buổi đã hủy');
    if (s.day > shopDay(ctx)) throw conflict('SESSION_FUTURE', 'Chưa đến ngày lớp');
    assertOpen(ctx, s.day);
    const policy = getPolicy(ctx);
    const now = ctx.now();
    for (const it of i.items) {
      const b = ctx.db.get<Row>('SELECT b.*, e.kind FROM class_bookings b JOIN memberships e ON e.id = b.membership_id WHERE b.id = ? AND b.session_id = ?', it.bookingId, id);
      if (!b) throw notFound('Chỗ đặt');
      if (b.status === 'cancelled') continue;
      const counted = it.status === 'no_show' && policy.noShowCountsVisit && b.kind === 'visits' ? 1 : 0;
      ctx.db.run('UPDATE class_bookings SET status=?, counted=?, marked_by=?, marked_at=? WHERE id=?', it.status, counted, actor.userId, now, b.id);
    }
    const rate = (s.coach_rate as number | null) ?? ((s.coach_id ? ctx.db.get<Row>('SELECT class_rate FROM staff WHERE id = ?', s.coach_id)?.class_rate : 0) as number) ?? 0;
    ctx.db.run("UPDATE class_sessions SET status='done', coach_pay=?, done_by=?, done_at=?, updated_at=? WHERE id=?", s.coach_id ? rate : 0, actor.userId, now, now, id);
    ctx.audit(actor, 'session.mark', 'class_session', id, { items: i.items.length, coachPay: rate });
  });
  ctx.notify('schedule', 'members', 'payroll');
  return sessionDetail(ctx, actor, id);
}
