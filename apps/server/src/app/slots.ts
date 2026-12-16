// SPDX-License-Identifier: GPL-3.0-or-later
// Chống trùng lịch (BR-16, BR-21): phòng, HLV (cả lớp nhóm lẫn PT), hội viên (PT).
import { minToHm, overlaps } from '@gym/shared';
import type { AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { conflict } from '../core/errors.ts';

export interface Slot {
  day: string;
  startMin: number;
  endMin: number;
  roomId: string | null;
  staffId: string | null;
  memberId?: string | null;
}
export interface ConflictInfo {
  kind: 'room' | 'trainer' | 'member';
  id: string;
  label: string;
  day: string;
  time: string;
}

export function findConflicts(ctx: AppContext, slot: Slot, excludeIds: string[] = []): ConflictInfo[] {
  const out: ConflictInfo[] = [];
  const push = (r: Row, kind: ConflictInfo['kind'], label: string) => {
    if (excludeIds.includes(r.id) || !overlaps(slot.startMin, slot.endMin, r.start_min, r.end_min)) return;
    out.push({ kind, id: r.id, label, day: r.day, time: `${minToHm(r.start_min)}–${minToHm(r.end_min)}` });
  };
  for (const r of ctx.db.all<Row>(
    `SELECT s.id, s.day, s.start_min, s.end_min, s.room_id, s.coach_id, c.code FROM class_sessions s JOIN classes c ON c.id = s.class_id
     WHERE s.day = ? AND s.status <> 'cancelled' AND (s.room_id = ? OR s.coach_id = ?)`,
    slot.day,
    slot.roomId,
    slot.staffId,
  )) {
    if (slot.roomId && r.room_id === slot.roomId) push(r, 'room', `lớp ${r.code}`);
    if (slot.staffId && r.coach_id === slot.staffId) push(r, 'trainer', `lớp ${r.code}`);
  }
  for (const r of ctx.db.all<Row>(
    `SELECT p.id, p.day, p.start_min, p.end_min, p.room_id, p.trainer_id, p.member_id, m.name FROM pt_sessions p JOIN members m ON m.id = p.member_id
     WHERE p.day = ? AND p.status IN ('scheduled','done') AND (p.room_id = ? OR p.trainer_id = ? OR p.member_id = ?)`,
    slot.day,
    slot.roomId,
    slot.staffId,
    slot.memberId ?? null,
  )) {
    if (slot.roomId && r.room_id === slot.roomId) push(r, 'room', `buổi PT của ${r.name}`);
    if (slot.staffId && r.trainer_id === slot.staffId) push(r, 'trainer', `buổi PT của ${r.name}`);
    if (slot.memberId && r.member_id === slot.memberId) push(r, 'member', `buổi PT của ${r.name}`);
  }
  return out;
}

export function assertNoConflict(ctx: AppContext, slot: Slot, excludeIds: string[] = []): void {
  const c = findConflicts(ctx, slot, excludeIds);
  const f = c.find((x) => x.kind === 'room') ?? c.find((x) => x.kind === 'trainer') ?? c[0];
  if (!f) return;
  const code = f.kind === 'room' ? 'ROOM_CONFLICT' : f.kind === 'trainer' ? 'TRAINER_CONFLICT' : 'MEMBER_CONFLICT';
  const who = f.kind === 'room' ? 'Phòng' : f.kind === 'trainer' ? 'Huấn luyện viên' : 'Hội viên';
  throw conflict(code, `${who} đã có ${f.label} ngày ${f.day} lúc ${f.time}`, c);
}
