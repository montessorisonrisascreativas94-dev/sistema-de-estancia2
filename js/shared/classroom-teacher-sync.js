import { supabase } from './supabase.js';
import {
  findCanonicalClassroom,
  findSpecialClassroom,
  sanitizeClassroomDisplayName,
} from './constants.js';

function _groupKey(row) {
  if (!row) return '';
  const name = sanitizeClassroomDisplayName(row.name || '');
  const level = sanitizeClassroomDisplayName(row.level || '');
  const canon = findCanonicalClassroom(level || name);
  if (canon) return `canon:${canon.id}`;
  const special = findSpecialClassroom(name) || findSpecialClassroom(level);
  if (special) return `spec:${special.key}`;
  return `custom:${name.trim().toLowerCase()}__${level.trim().toLowerCase()}`;
}

async function _groupRows(room) {
  const key = _groupKey(room);
  if (!key) return [];

  let { data, error } = await supabase
    .from('classrooms')
    .select('id, name, level, teacher_id')
    .is('deleted_at', null);

  if (error && /deleted_at|column/i.test(error.message || '')) {
    ({ data, error } = await supabase
      .from('classrooms')
      .select('id, name, level, teacher_id'));
  }
  if (error) throw error;
  return (data || []).filter((row) => _groupKey(row) === key);
}

export async function getClassroomGroupTeacher(room) {
  try {
    const rows = await _groupRows(room);
    const withTeacher = rows.find((row) => row.teacher_id);
    return withTeacher?.teacher_id || null;
  } catch (_) {
    return room?.teacher_id || null;
  }
}

export async function applyClassroomGroupTeacher(room, teacherId) {
  const rows = await _groupRows(room);
  let ids = rows
    .map((row) => parseInt(row.id, 10))
    .filter((id) => Number.isInteger(id));
  const fallbackId = parseInt(room?.id, 10);
  if (!ids.length && Number.isInteger(fallbackId)) ids = [fallbackId];
  if (!ids.length) return;

  const target = teacherId ? String(teacherId) : null;
  const { data, error } = await supabase
    .from('classrooms')
    .update({ teacher_id: target })
    .in('id', ids)
    .select('id,teacher_id');
  if (error) throw error;

  const affected = data || [];
  const stillWrong = affected.filter(r => String(r.teacher_id || '') !== String(target || ''));
  if (!affected.length || stillWrong.length) {
    throw new Error('No se pudo actualizar la asignación del aula (permiso/RLS o filas no afectadas).');
  }
  return affected;
}

export function notifyClassroomUpdated() {
  try {
    window.dispatchEvent(new CustomEvent('karpus:classroom-updated'));
  } catch (_) {}
}
