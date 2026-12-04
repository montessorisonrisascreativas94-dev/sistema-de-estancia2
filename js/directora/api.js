import { supabase, sendEmail } from '../shared/supabase.js';
import { QueryCache } from '../shared/query-cache.js';
import { safeHandle } from '../shared/db-utils.js';
import {
  SCHOOL_SETTINGS_ID,
  dedupeClassrooms,
  findCanonicalClassroom,
  findSpecialClassroom,
  formatClassroomFullName,
  sanitizeClassroomDisplayName,
} from '../shared/constants.js';


const TABLES = {
  PROFILES: 'profiles',
  CLASSROOMS: 'classrooms',
  STUDENTS: 'students',
  ATTENDANCE: 'attendance',
  TASKS: 'tasks',
  TASK_EVIDENCES: 'task_evidences',
  GRADES: 'grades',
  PERIODS: 'periods',
  REPORT_CARDS: 'report_cards'
};

// Local timeout helper â€” accepts a promise OR a function returning a promise
const withTimeout = (promiseOrFn, ms = 30000) => { // Increased timeout from 10s to 30s
  const p = typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn;
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), ms));
  return Promise.race([p, timeout]);
};

const logError = (context, err) => {
  safeHandle(err, `DirectorApi.${context}`);
  return { data: null, error: err.message || err };
};

// Refresca el token si estÃ¡ prÃ³ximo a expirar o ya expirÃ³. Evita 401 en
// consultas que corren mucho despuÃ©s de que ensureRole validara la sesiÃ³n.
async function _freshSession() {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) return false;
    const expiresAt = session.expires_at || 0;
    if (expiresAt - Math.floor(Date.now() / 1000) < 60) {
      const { error } = await supabase.auth.refreshSession();
      if (error) return false;
    }
    return true;
  } catch (_) { return false; }
}

// Ejecuta la consulta con sesiÃ³n fresca; si el servidor responde 401
// (token vencido/revocado a mitad de sesiÃ³n), refresca y reintenta una vez.
async function _withSessionRetry(queryFn) {
  await _freshSession();
  let res = await queryFn();
  if (res?.error?.status === 401 || res?.error?.code === 'PGRST301') {
    await _freshSession();
    res = await queryFn();
  }
  return res;
}

export const DirectorApi = {
  // --- PERIODS ---
  async getPeriods() {
    try {
      const res = await withTimeout(supabase.from(TABLES.PERIODS).select('id, name, start_date, end_date, status, is_active, classroom_id, created_at').limit(10).order('start_date', { ascending: false }));
      return res;
    } catch (e) { return logError('getPeriods', e); }
  },

  async closePeriod(periodId) {
    try {
      const { data: period, error: pError } = await supabase.from(TABLES.PERIODS).update({ status: 'closed' }).eq('id', periodId).select().single();
      if (pError) throw pError;
      return { data: period, error: null };
    } catch (e) { return logError('closePeriod', e); }
  },

  // --- GRADING LOGIC ---
  calculateGradeFromStars(stars) {
    return stars || 0; // Escala 1-5
  },

  calculateGradeFromLetter(letter) {
    const map = { 'A': 5, 'B': 4, 'C': 3, 'D': 2, 'E': 1 };
    return map[letter] || 0;
  },

  getDescriptor(score) {
    if (score >= 95) return '🌟 Excelente';
    if (score >= 85) return '👍 Muy Bueno';
    if (score >= 75) return '✅ Bueno';
    if (score >= 60) return '⚠️ Aceptable';
    if (score >= 50) return '🔶 Requiere Mejoras';
    return '❌ Bajo Desempeño';
  },

  // --- TASKS & GRADES ---
  async getTaskGrades(filters = {}) {
    // Simplified select to avoid N+1 triple join
    let query = supabase
      .from(TABLES.TASK_EVIDENCES)
      .select('id, status, grade_letter, stars, created_at, student:student_id(name, classroom_id), task:task_id(title, classroom_id)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (filters.classroom_id) query = query.eq('task.classroom_id', filters.classroom_id);
    
    try {
      const res = await withTimeout(query);
      return res;
    } catch (e) { return logError('getTaskGrades', e); }
  },

  async getFormalGrades(periodId) {
    try {
      const res = await withTimeout(supabase.from(TABLES.GRADES)
        .select('id, subject, score, period, created_at, student:student_id(name, classroom_id)')
        .eq('period_id', periodId)
        .limit(200));
      return res;
    } catch (e) { return logError('getFormalGrades', e); }
  },

  // --- REPORT CARDS ---
  async generateReportCard(payload) {
    try {
      const res = await withTimeout(supabase.from(TABLES.REPORT_CARDS).upsert(payload).select().single());
      return res;
    } catch (e) { return logError('generateReportCard', e); }
  },

  async getReportCards(filters = {}) {
    let query = supabase.from(TABLES.REPORT_CARDS).select('*, student:student_id(name), period:period_id(name)');
    if (filters.student_id) query = query.eq('student_id', filters.student_id);
    if (filters.period_id) query = query.eq('period_id', filters.period_id);
    
    try {
      const res = await withTimeout(query);
      return res;
    } catch (e) { return logError('getReportCards', e); }
  },

  // --- DASHBOARD & KPIs ---
  async getDashboardKPIs(monthText = '') {
    try {
      // Optimización: conteos rápidos con count exacto (data ligera para que el
      // count siempre llegue poblado desde la BD).
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      
      const results = await Promise.allSettled([
        supabase.from('students').select('id', { count: 'exact' }).eq('is_active', true).limit(100),
        supabase.from('profiles').select('id', { count: 'exact' }).in('role', ['maestra', 'asistente', 'encargada']).is('deleted_at', null).limit(100),
        supabase.from('classrooms').select('id, name, level').is('deleted_at', null).limit(200),
        supabase.from('attendance').select('id', { count: 'exact' }).eq('date', today).in('status', ['present', 'late']).limit(100),
        supabase.from('inquiries').select('id', { count: 'exact' }).in('status', ['pending', 'in_progress', 'open']).limit(100),
        supabase.from('payments').select('amount').in('status', ['pending', 'overdue', 'review']).limit(1000)
      ]);

      const get = (r) => {
        const v = r.status === 'fulfilled' ? r.value : null;
        if (!v || v.error || !Array.isArray(v.data)) return { count: 0, data: [] };
        return { count: v.count ?? v.data.length, data: v.data };
      };

      const classroomCount = dedupeClassrooms(get(results[2]).data).length;
      const [totalRes, teachersRes, classroomsRes, attendanceRes, inquiriesRes, pendingPayRes] = results.map(get);

      const pendingAmount = (pendingPayRes.data || []).reduce((s, p) => s + Number(p.amount || 0), 0);

      return {
        data: {
          active:           totalRes.count || 0,
          total:            totalRes.count || 0,
          teachers:         teachersRes.count    || 0,
          classrooms:       classroomCount,
          attendance_today: attendanceRes.count  || 0,
          pending_payments: pendingAmount,
          inquiries:        inquiriesRes.count   || 0
        },
        error: null
      };
    } catch (e) { return logError('getDashboardKPIs', e); }
  },

  // --- ATTENDANCE ---
  async getAttendanceByDate(date) {
    try {
      return await supabase
        .from(TABLES.ATTENDANCE)
        .select('id, date, check_in, check_out, status, student_id, classroom_id, student:student_id(name), classroom:classroom_id(name)')
        .eq('date', date);
    } catch (e) { return logError('getAttendanceByDate', e); }
  },

  async getAttendanceLast7Days() {
    try {
      return await supabase.rpc('attendance_last_7_days');
    } catch (e) { return logError('getAttendanceLast7Days', e); }
  },

  // --- FINANCES & PAYMENTS ---
  async getFinancialSummary(year, month) {
    try {
      return await supabase.rpc('financial_summary_month', { 
        p_year: parseInt(year), 
        p_month: parseInt(month) 
      });
    } catch (e) { return logError('getFinancialSummary', e); }
  },

  async getPayments(filters = {}) {
    try {
      let query = supabase.from('payments')
        .select('id, amount, status, month_paid, due_date, paid_date, method, bank, reference, proof_url, evidence_url, created_at, students:student_id(name, classrooms:classroom_id(name))', { count: 'exact' });
      
      if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
      if (filters.year) {
        const yr = String(filters.year);
        query = query.like('month_paid', yr + '-%');
      }
      if (filters.month_paid) query = query.eq('month_paid', filters.month_paid);

      if (filters.range) {
        query = query.range(filters.range.from, filters.range.to);
      } else {
        query = query.limit(filters.limit || 200);
      }

      return await query.order('created_at', { ascending: false });
    } catch (e) { return logError('getPayments', e); }
  },

  async getPaymentStats(filterMonth, filterYear) {
    try {
      const now   = new Date();
      const year  = filterYear  ? String(filterYear)  : String(now.getFullYear());
      const month = filterMonth ? String(filterMonth).padStart(2, '0') : String(now.getMonth() + 1).padStart(2, '0');
      const monthKey = `${year}-${month}`;

      // Helper: count payments by status using only month_paid (YYYY-MM format)
      const countByStatus = async (status) => {
        const { count, error } = await supabase
          .from('payments')
          .select('id', { count: 'exact', head: true })
          .eq('status', status)
          .eq('month_paid', monthKey);
        return count || 0;
      };

      const sumPaid = async () => {
        const { data, error } = await supabase
          .from('payments')
          .select('amount')
          .eq('status', 'paid')
          .eq('month_paid', monthKey);
        return (data || []).reduce((s, p) => s + Number(p.amount || 0), 0);
      };

      const [income, pending, overdue, toApprove] = await Promise.all([
        sumPaid(),
        countByStatus('pending'),
        countByStatus('overdue'),
        countByStatus('review')
      ]);

      return { data: { incomeMonth: income, pending, overdue, toApprove }, error: null };
    } catch (e) { return logError('getPaymentStats', e); }
  },

  async createManualPayment(data) {
    return await supabase.from('payments').insert(data).select().single();
  },

  async updatePayment(id, updates) {
    return await supabase.from('payments').update(updates).eq('id', id);
  },

  async deletePayment(id) {
    return await supabase.from('payments').delete().eq('id', id);
  },

  async runPaymentCycle() {
    try {
      return await supabase.rpc('run_payment_cycle');
    } catch (e) { return logError('runPaymentCycle', e); }
  },

  // --- INQUIRIES / REPORTES ---
  async getInquiries(filters = {}) {
    try {
      let query = supabase.from('inquiries')
        .select('id, subject, message, status, priority, created_at, parent:parent_id(name, email)')
        .order('created_at', { ascending: false })
        .limit(50);
      if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
      return await query;
    } catch (e) { return logError('getInquiries', e); }
  },

  async updateInquiry(id, updates) {
    return await supabase.from('inquiries').update(updates).eq('id', id);
  },

  // --- CONFIGURACIÃƒâ€œN ---
  async getSchoolSettings() {
    return QueryCache.get('school_settings', async () => {
      try {
        return await supabase.from('school_settings').select('id, generation_day, due_day, open_time, close_time, work_days, phone, business_hours').eq('id', SCHOOL_SETTINGS_ID).maybeSingle();
      } catch (e) { return logError('getSchoolSettings', e); }
    }, 5 * 60_000);
  },

  async updateSchoolSettings(updates) {
    const result = await supabase.from('school_settings').update(updates).eq('id', SCHOOL_SETTINGS_ID);
    QueryCache.invalidate('school_settings');
    return result;
  },

  // --- CLASSROOMS ---
  // Normaliza name/level al canÃ³nico (mata "parvalo 2 (variante â€” canon â€¦)").
  _displayRoom(r) {
    if (!r) return r;
    const n = sanitizeClassroomDisplayName(r.name || '');
    const l = sanitizeClassroomDisplayName(r.level || '');
    const canon = findCanonicalClassroom(l || n);
    const spec = canon ? null : (findSpecialClassroom(n) || findSpecialClassroom(l));
    return {
      ...r,
      name:  canon?.displayLevel || spec?.displayName || formatClassroomFullName(n, l) || r.name,
      level: canon?.level || spec?.key || l || r.level,
    };
  },

  async getClassroomsWithOccupancy() {
    return QueryCache.get('dir_classrooms_occ', async () => {
      try {
        const { data, error } = await supabase
          .from(TABLES.CLASSROOMS)
          .select('id, name, level, capacity, is_live, teacher_id, profiles:teacher_id(name,is_active), students(count)')
          .is('deleted_at', null)
          .order('name');
        if (error) throw error;
        const normalized = (data || []).map(r => {
          const profile = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
          const inactive = profile?.is_active === false;
          const hasName = typeof profile?.name === 'string' && profile.name.trim().length > 0;
          const hideTeacher = inactive || !hasName;
          return this._displayRoom({
            ...r,
            teacher_id: hideTeacher ? null : r.teacher_id,
            profiles: hideTeacher ? null : { name: profile.name },
            student_count: r.students?.[0]?.count || 0
          });
        });
        return { data: normalized, error: null };
      } catch (e) { return logError('getClassroomsWithOccupancy', e); }
    }, 3 * 60_000);
  },

  // --- CHAT ---
  async getChatUsers(myId, roleFilter) {
    try {
      let query = supabase
        .from('profiles')
        .select('id, name, role, avatar_url, email, phone')
        .neq('id', myId)
        .is('deleted_at', null)
        .order('name')
        .limit(200);
      
      if (roleFilter && roleFilter !== 'all') {
        query = query.eq('role', roleFilter);
      }

      const { data: allProfiles, error: profilesErr } = await query;
      
      if (profilesErr) {
        console.error('Error fetching profiles:', profilesErr);
        return { data: [], error: profilesErr };
      }

      let validProfiles = (allProfiles || []).filter(u => u.name && u.name.trim().length > 0);

      // Obtener IDs de padres con estudiantes activos
      const { data: activeStudents } = await supabase
        .from(TABLES.STUDENTS)
        .select('parent_id')
        .eq('is_active', true);

      const activeParentIds = [...new Set((activeStudents || []).map(s => s.parent_id).filter(Boolean))];

      // Filtrar perfiles finales:
      // - Padres: solo si estÃ¡n en activeParentIds
      // - Personal (directora, maestra, asistente): todos vÃ¡lidos
      const finalUsers = validProfiles.filter(u => {
        if (u.role === 'padre') {
          return activeParentIds.includes(u.id);
        }
        return true;
      });

      return { data: finalUsers, error: null };
    } catch (e) { 
      console.error('getChatUsers complete error:', e);
      return logError('getChatUsers', e); 
    }
  },

  async getStudentsByParentIds(ids) {
    try {
      if (!ids || ids.length === 0) {
        return { data: [], error: null };
      }
      // Sin join de classrooms para evitar error 400 por FK hint incorrecto
      const { data: students, error } = await supabase
        .from(TABLES.STUDENTS)
        .select('parent_id, name, classroom_id')
        .in('parent_id', ids)
        .eq('is_active', true);
      if (error) throw error;

      // Enriquecer con nombre de aula en query separada si hay classroom_ids
      const classroomIds = [...new Set((students || []).map(s => s.classroom_id).filter(Boolean))];
      let classroomMap = {};
      if (classroomIds.length > 0) {
        const { data: rooms } = await supabase
          .from('classrooms')
          .select('id, name, level')
          .in('id', classroomIds);
        (rooms || []).forEach(r => { classroomMap[r.id] = this._displayRoom(r).name; });
      }

      const enriched = (students || []).map(s => ({
        ...s,
        classrooms: s.classroom_id ? { name: classroomMap[s.classroom_id] || '' } : null
      }));

      return { data: enriched, error: null };
    } catch (e) { return logError('getStudentsByParentIds', e); }
  },

  async getChatHistory(otherId) {
    try {
      return await supabase.rpc('get_direct_messages', { p_other_user_id: otherId });
    } catch (e) { return logError('getChatHistory', e); }
  },

  async sendMessage(sender_id, receiver_id, content) {
    return await supabase.from('messages').insert({ sender_id, receiver_id, content });
  },

  // --- ESTUDIANTES ---
  async getStudents(filters = {}, range = null) {
    const build = (useDeleted = false) => {
      let q = supabase
        .from(TABLES.STUDENTS)
        .select('id, name, avatar_url, matricula, age, age_type, classroom_id, is_active, schedule', { count: 'exact' })
        .order('name');

      if (useDeleted) q = q.is('deleted_at', null);

      if (filters.search) q = q.ilike('name', `%${filters.search}%`);
      if (filters.classroom_id) q = q.eq('classroom_id', filters.classroom_id);
      if (filters.status === 'active') q = q.eq('is_active', true);
      if (filters.status === 'inactive') q = q.eq('is_active', false);

      if (range) {
        q = q.range(range.from, range.to);
      } else {
        q = q.limit(100);
      }

      return q;
    };

    const DEFAULT_USE_DELETED = false;
    const OPPOSITE_USE_DELETED = !DEFAULT_USE_DELETED;
    let { data, error, count } = await _withSessionRetry(() => build(DEFAULT_USE_DELETED));

    // #region debug-point C:getStudents-first-build
    // #endregion

    // Fallback: si la BD tiene deleted_at y usamos el default (sin) o viceversa,
    // reintentamos con la opciÃ³n contraria. Detectamos por cÃ³digo de columna faltante.
    const errCode   = String(error?.code || error?.status || '');
    const errMsg    = String(error?.message || '').toLowerCase();
    const isMissingColError = errCode === 'PGRST205' || errCode === '42703' ||
      (/deleted_at/.test(errMsg) && /column|not exist|does not exist|no existe/i.test(errMsg));

    // #region debug-point C:getStudents-fallback-check
    // #endregion

    if (error && isMissingColError) {
      console.warn('[getStudents] Reintentando con useDeleted=' + String(OPPOSITE_USE_DELETED));
      ({ data, error, count } = await _withSessionRetry(() => build(OPPOSITE_USE_DELETED)));
      // #region debug-point C:getStudents-retry-build
      // #endregion
    }
    
    if (error) return { data, error, count };

    // ── Fallback: si el range dio 0 resultados pero no hay error,
    // puede ser que RLS esté devolviendo vacío. Intentar sin range (primeras 200 filas).
    if ((!data || data.length === 0) && count === 0 && range) {
      console.warn('[getStudents] Range returned 0, retrying without range...');
      const { data: d2, error: e2, count: c2 } = await _withSessionRetry(() => {
        let q2 = supabase
          .from(TABLES.STUDENTS)
          .select('id, name, avatar_url, matricula, age, age_type, classroom_id, is_active, schedule', { count: 'exact' })
          .order('name')
          .limit(200);
        if (filters.search) q2 = q2.ilike('name', `%${filters.search}%`);
        if (filters.classroom_id) q2 = q2.eq('classroom_id', filters.classroom_id);
        if (filters.status === 'active') q2 = q2.eq('is_active', true);
        if (filters.status === 'inactive') q2 = q2.eq('is_active', false);
        return q2;
      });
      if (!e2 && d2 && d2.length > 0) {
        data = d2; count = c2 || d2.length;
      }
    }
    
    // Enrich with classroom names
    const classroomIds = [...new Set((data || []).map(s => s.classroom_id).filter(Boolean))];
    let classroomMap = {};
    if (classroomIds.length > 0) {
      // âœ… 1) Buscar aulas ACTIVAS primero
      const { data: activeRooms } = await supabase
        .from('classrooms')
        .select('id, name, level')
        .in('id', classroomIds)
        .is('deleted_at', null);
      (activeRooms || []).forEach(r => { classroomMap[r.id] = r; });

      // âœ… 2) Para classroom_id que no estÃ¡n activos,
      //       buscar aula ACTIVA canÃ³nica equivalente (sanitizar nombre / canÃ³nica)
      const unresolved = classroomIds.filter(id => !classroomMap[id]);
      if (unresolved.length) {
        // Todas las aulas activas para lookup canÃ³nico
        const { data: allActiveRooms } = await supabase
          .from('classrooms')
          .select('id, name, level')
          .is('deleted_at', null);
        const activeList = allActiveRooms || [];
        const { data: deletedRooms } = await supabase
          .from('classrooms')
          .select('id, name, level')
          .in('id', unresolved);
        (deletedRooms || []).forEach(dr => {
          const sanitizedName = sanitizeClassroomDisplayName(dr.name);
          const sanitizedLevel = sanitizeClassroomDisplayName(dr.level);
          // Buscar por canÃ³nica
          const canon = findCanonicalClassroom(sanitizedLevel || sanitizedName);
          let target = null;
          if (canon) {
            target = activeList.find(ar => {
              const ca = findCanonicalClassroom(ar.level || ar.name);
              return ca && ca.id === canon.id;
            });
          }
          if (!target) {
            const spec = findSpecialClassroom(sanitizedName) || findSpecialClassroom(sanitizedLevel);
            if (spec) {
              target = activeList.find(ar =>
                !!findSpecialClassroom(ar.name) || !!findSpecialClassroom(ar.level) ||
                String(ar.name) === spec.displayName || String(ar.level) === spec.key
              );
            }
          }
          if (target) {
            classroomMap[dr.id] = {
              id: target.id,
              name: formatClassroomFullName(target.name, target.level),
              level: target.level,
              __remappedFrom: dr.id,
            };
          } else {
            // Fallback: mostrar nombre limpio sin remapear
            classroomMap[dr.id] = {
              id: dr.id,
              name: formatClassroomFullName(sanitizedName, sanitizedLevel),
              level: sanitizedLevel || dr.level,
            };
          }
        });
      }
    }

    const enriched = (data || []).map(s => {
      if (!s.classroom_id) {
        return { ...s, classrooms: null };
      }
      const mapped = classroomMap[s.classroom_id] || null;
      if (!mapped) return { ...s, classrooms: null };
      return {
        ...s,
        classrooms: {
          id: mapped.id,
          name: formatClassroomFullName(mapped.name, mapped.level),
          level: mapped.level,
        },
      };
    });

    return { data: enriched, error, count };
  },

  async getQuickCounts() {
    // Conteos con count exacto y fallback al largo de datos (sin head:true)
    const safe = (r) => {
      const v = r.status === 'fulfilled' ? r.value : null;
      if (!v || v.error || !Array.isArray(v.data)) return 0;
      return v.count ?? v.data.length;
    };
    const [students, teachers, classrooms, inquiries] = await Promise.all([
      supabase.from(TABLES.STUDENTS).select('id', { count: 'exact' }).eq('is_active', true).limit(500),
      supabase.from(TABLES.PROFILES).select('id', { count: 'exact' }).in('role', ['maestra', 'asistente', 'encargada']).is('deleted_at', null).limit(500),
      supabase.from(TABLES.CLASSROOMS).select('id', { count: 'exact' }).is('deleted_at', null).limit(500),
      supabase.from('inquiries').select('id', { count: 'exact' }).eq('status', 'pending').limit(500)
    ]);
    return {
      students: safe(students),
      teachers: safe(teachers),
      classrooms: safe(classrooms),
      inquiries: safe(inquiries)
    };
  },
  async createStudent(data) {
    try {
      const result = await withTimeout(() => supabase.from(TABLES.STUDENTS).insert(data).select().single());
      QueryCache.invalidate('dir_students');
      return result;
    } catch (e) { return logError('createStudent', e); }
  },
  async updateStudent(id, data) {
    const numId = parseInt(id, 10);
    if (isNaN(numId)) return { data: null, error: 'ID de estudiante inválido' };

    // Whitelist explÃ­cito de columnas vÃ¡lidas en la tabla students
    const ALLOWED_COLUMNS = new Set([
      'name','matricula','classroom_id','age','age_type','schedule','start_date',
      'is_active','blood_type','allergies','authorized_pickup','authorized_pickup_phone',
      'p1_name','p1_phone','p1_email','p1_job','p1_address','p1_emergency_contact',
      'p2_name','p2_phone','p2_email','p2_job','p2_address','p2_emergency_contact',
      'monthly_fee','prolongado_fee','due_day','avatar_url','parent_id',
      'notes','qr_code','deleted_at'
    ]);

    const clean = {};
    for (const [k, v] of Object.entries(data)) {
      if (!ALLOWED_COLUMNS.has(k)) continue; // descartar campos desconocidos
      clean[k] = v;
    }

    // Conversiones de tipo
    if ('horario'        in data) { clean.schedule      = data.horario || null; }
    if ('classroom_id'  in clean) clean.classroom_id   = clean.classroom_id   ? parseInt(clean.classroom_id)   : null;
    if ('age'           in clean) clean.age            = clean.age            ? parseInt(clean.age)            : null;
    if ('monthly_fee'   in clean) clean.monthly_fee    = clean.monthly_fee    != null ? parseFloat(clean.monthly_fee)   : 0;
    if ('prolongado_fee' in clean) clean.prolongado_fee = clean.prolongado_fee != null ? parseFloat(clean.prolongado_fee) : 0;
    if ('due_day'       in clean) clean.due_day        = clean.due_day        ? parseInt(clean.due_day)        : 5;

    const result = await withTimeout(() =>
      supabase.from(TABLES.STUDENTS).update(clean).eq('id', numId).select().single()
    );
    QueryCache.invalidate('dir_students');
    return result;
  },
  async deleteStudent(id) {
    const result = await supabase.from(TABLES.STUDENTS).delete().eq('id', id);
    QueryCache.invalidate('dir_students');
    return result;
  },

  // --- PERSONAL (MAESTROS/ASISTENTES) ---
  async getTeachers() {
    return QueryCache.get('dir_teachers', async () => {
      try {
        const { data, error } = await withTimeout(() =>
          supabase.from(TABLES.PROFILES)
            .select('id, name, role, email, phone, avatar_url, is_active, classrooms!classrooms_teacher_id_fkey(id, name, level, deleted_at)')
            .in('role', ['maestra', 'asistente', 'encargada'])
            .order('name')
        );
        if (error) throw error;
        const normalized = (data || []).map(t => {
          // Excluir aulas soft-deleted (la variante "parvalo 2 (variante ?)")
          // y normalizar nombre/nivel al canónico.
          const active = t.is_active !== false;
          const rooms = active
            ? (Array.isArray(t.classrooms) ? t.classrooms : [])
                .filter((c) => c && !c.deleted_at)
                .map((c) => this._displayRoom(c))
            : [];
          return {
            ...t,
            class_ids: rooms.map((c) => c.id).filter(Boolean),
            classroom_id: rooms[0]?.id || null,
            classrooms: rooms
          };
        });
        return { data: normalized, error: null };
      } catch (e) { return logError('getTeachers', e); }
    }, 5 * 60_000);
  },

  async updateTeacher(id, data) {
    const { classroom_ids, classroom_id, ...profileData } = data;
    const idsRaw = Array.isArray(classroom_ids)
      ? classroom_ids
      : (classroom_id !== undefined && classroom_id !== null ? [classroom_id] : undefined);
    // âœ… Filtrar IDs: solo nÃºmeros (cast seguro) y no vacÃ­os (evita 400 Bad Request)
    const ids = Array.isArray(idsRaw)
      ? idsRaw
          .filter((x) => x !== null && x !== undefined && x !== '')
          .map((x) => {
            const n = Number(x);
            return Number.isFinite(n) && Number.isInteger(n) && n > 0 ? n : null;
          })
          .filter((x) => x !== null)
      : undefined;

    if (ids !== undefined) {
      // Desasignar TODAS las aulas de la maestra y reasignar las seleccionadas (soporta varios aulas)
      const { error: unassignErr } = await supabase.from(TABLES.CLASSROOMS).update({ teacher_id: null }).eq('teacher_id', id);
      if (unassignErr) console.warn('[updateTeacher] unassign classrooms failed:', unassignErr);
      if (ids.length) {
        const { error: assignErr } = await supabase.from(TABLES.CLASSROOMS).update({ teacher_id: id }).in('id', ids);
        if (assignErr) {
          console.error('[updateTeacher] assign classrooms failed:', assignErr);
          return { data: null, error: assignErr };
        }
      }
    }

    // Si la maestra queda inactiva, no debe permanecer asignada a ningún aula.
    if (profileData && profileData.is_active === false) {
      const { error: offErr } = await supabase.from(TABLES.CLASSROOMS).update({ teacher_id: null }).eq('teacher_id', id);
      if (offErr) console.warn('[updateTeacher] unassign inactive teacher failed:', offErr);
    }
    // Only send columns that exist in profiles table
    const ALLOWED = ['name', 'phone', 'role', 'bio', 'notes', 'access_code', 'avatar_url', 'onesignal_player_id', 'is_active', 'email'];
    const safeData = Object.fromEntries(Object.entries(profileData).filter(([k]) => ALLOWED.includes(k)));
    // Check if profile exists
    const { data: existingProfile } = await supabase.from(TABLES.PROFILES).select('id').eq('id', id).maybeSingle();
    let result;
    if (existingProfile) {
      // Update existing profile, exclude email from update
      const { email, ...updateData } = safeData;
      result = await supabase.from(TABLES.PROFILES).update(updateData).eq('id', id);
      if (result?.error) {
        console.error('[updateTeacher] UPDATE failed:', result.error.message);
      } else {
        console.log('[updateTeacher] UPDATE ok, is_active sent:', safeData.is_active, 'data sent:', Object.keys(updateData));
      }
    } else {
      // Insert new profile
      result = await supabase.from(TABLES.PROFILES).insert({ id, ...safeData });
    }
    QueryCache.invalidate('dir_teachers');
    QueryCache.invalidate('classrooms_list');
    QueryCache.invalidate('dir_classrooms_occ');
    return result;
  },

  async getClassrooms() {
    try {
      return await QueryCache.get('dir_classrooms', async () => {
        const res = await _withSessionRetry(() =>
          supabase.from(TABLES.CLASSROOMS).select('id, name, level, capacity, teacher:teacher_id(name)').is('deleted_at', null).order('name')
        );
        if (res?.error) throw res.error; // no cachear errores (evita 401 persistente 5 min)
        if (res?.data) res.data = res.data.map((r) => this._displayRoom(r));
        return res;
      }, 5 * 60_000);
    } catch (e) {
      return { data: null, error: e };
    }
  },

  async generateMonthlyCharges(month, year) {
    try {
      return await supabase.rpc('generate_monthly_charges', { 
        p_month: Number(month), 
        p_year: Number(year) 
      });
    } catch (e) { return logError('generateMonthlyCharges', e); }
  },

  async getPaymentById(id) {
    try {
      return await supabase.from('payments')
        .select('*, students:student_id(name, p1_email, p2_email, parent_id, classrooms:classroom_id(name))')
        .eq('id', id).single();
    } catch (e) { return logError('getPaymentById', e); }
  },

  async sendPaymentReceipt(paymentId) {
      try {
        const { data: p, error } = await this.getPaymentById(paymentId);
        if (error || !p) { return false; }

        const emails = [p.students?.p1_email, p.students?.p2_email].filter(e => e && e.includes('@'));
        if (!emails.length) { return false; }

        const studentName = p.students?.name || 'Estudiante';
        const amount  = 'RD$' + Number(p.amount || 0).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const month   = p.month_paid || 'Colegiatura';
        const method  = (p.method || 'efectivo').charAt(0).toUpperCase() + (p.method || 'efectivo').slice(1);
        const dateStr = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
        const classroom = p.students?.classrooms?.name || '';

        const rows = [
          ['Estudiante', studentName],
          ['Concepto',   month],
          ['Monto',      amount],
          ['Método',      method],
          ['Fecha',      dateStr]
        ].map(([label, value], i) => {
          const border = i < 4 ? 'border-bottom:1px solid #d1fae5;' : '';
          const valueStyle = label === 'Monto'
            ? 'text-align:right;font-weight:800;color:#16a34a;font-size:16px;padding:6px 0;' + border
            : 'text-align:right;font-weight:700;color:#111827;padding:6px 0;' + border;
          return '<tr><td style="color:#6b7280;padding:6px 0;' + border + '">' + label + '</td>' +
                 '<td style="' + valueStyle + '">' + value + '</td></tr>';
        }).join('');

        const classroomLine = classroom ? ' (' + classroom + ')' : '';

        const html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"></head>' +
          '<body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,sans-serif;">' +
          '<div style="max-width:560px;margin:32px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">' +
            '<div style="background:linear-gradient(135deg,#16a34a,#15803d);padding:32px 40px;text-align:center;">' +
              '<h1 style="margin:0;color:#fff;font-size:22px;font-weight:800;">✅ Pago Confirmado</h1>' +
              '<p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:14px;">Colegio Montessori Sonrisas Creativas — Recibo de Pago</p>' +
            '</div>' +
            '<div style="padding:32px 40px;">' +
              '<p style="margin:0 0 8px;color:#374151;font-size:15px;">Hola,</p>' +
              '<p style="margin:0 0 24px;color:#374151;font-size:15px;">Se ha confirmado el pago de colegiatura para <strong>' + studentName + '</strong>' + classroomLine + '.</p>' +
              '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:20px 24px;margin-bottom:24px;">' +
                '<table style="width:100%;border-collapse:collapse;font-size:14px;">' + rows + '</table>' +
              '</div>' +
              '<p style="margin:0 0 24px;color:#6b7280;font-size:13px;text-align:center;">Gracias por tu puntualidad y compromiso con la educación de tu hijo/a.</p>' +
              '<div style="text-align:center;">' +
                '<a href="https://montessorisonrisascreativas.com/panel_padres.html" style="display:inline-block;background:#16a34a;color:#fff;padding:12px 28px;border-radius:8px;font-weight:700;font-size:14px;text-decoration:none;">Ver mi Panel →</a>' +
              '</div>' +
            '</div>' +
            '<div style="background:#f9fafb;border-top:1px solid #f0f0f0;padding:16px 40px;text-align:center;">' +
              '<p style="margin:0;font-size:11px;color:#9ca3af;">Colegio Montessori Sonrisas Creativas · Correo automático, por favor no respondas.</p>' +
            '</div>' +
          '</div></body></html>';

        const result = await sendEmail(emails, 'Recibo de Pago — ' + month + ' · ' + studentName, html);
        return !!result;
      } catch (e) {
        console.error('Error sending payment receipt:', e);
        return false;
      }
    }
};

