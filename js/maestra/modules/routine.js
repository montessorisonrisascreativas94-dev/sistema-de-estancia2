/**
 * Rutina Express — Sonrisas Creativas
 * Acciones Colectivas · Tarjetas · Modal Individual · Premium UX
 */
import { AppState } from '../state.js';
import { UI, safeToast, safeEscapeHTML, safeUrl } from './ui.js';
import { MaestraApi, invalidateCache } from '../api.js';
import { supabase } from '../../shared/supabase.js';
import { RoutineCatalog } from '../../shared/routine-catalog.js';
import * as WeeklySchedule from './weekly-schedule.js';
import { WEEKLY_CSS } from '../../shared/weekly-schedule-core.js';

  let _routineViewMode = 'weekly';
try { _routineViewMode = 'weekly'; } catch (_) {}
let _logsMap = {};
let _sleepMap = {};
let _lastEvent = {};
let _autoRefreshTimer = null;
let _attendanceChannel = null;
let _routineChannel = null;
let _presentIds = new Set();
let _attendanceCount = 0;
let _scheduleConfig = null;
let _visibilityBound = false;
let _scBuildMode = 'library';
let _buildDraft = null;
let _buildStartTime = '07:30';

const SCHEDULE_STORAGE_KEY = 'sonrisas_schedule_config';
const SCHEDULE_DB_SEED_KEY = 'sonrisas_schedule_db_seed';
const DAILY_OVERRIDES_KEY = 'sonrisas_daily_overrides';
const SCHEDULE_VERSION = 5;

const DEFAULT_SCHEDULE = [
  { id: 'welcome',      emoji: '🖐️', label: 'Bienvenida',         color: '#FF8A00', startTime: '07:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true },
  { id: 'roll_call',    emoji: '📋', label: 'Pase de Lista',       color: '#0B63C7', startTime: '07:45', duration: 15,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true },
  { id: 'breakfast',    emoji: '🍞', label: 'Desayuno',            color: '#FF8A00', startTime: '08:00', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'breakfast' },
  { id: 'handwash',     emoji: '🧼', label: 'Lavado de manos',     color: '#0B63C7', startTime: '08:30', duration: 10,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'handwash' },
  { id: 'activity',     emoji: '🎨', label: 'Actividad educativa', color: '#7C3AED', startTime: '09:00', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
  { id: 'playground',   emoji: '🌳', label: 'Salida al Patio',     color: '#16A34A', startTime: '09:45', duration: 30,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'playground' },
  { id: 'snack',        emoji: '🍎', label: 'Refrigerio',          color: '#28B54D', startTime: '10:15', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'snack' },
  { id: 'sensorial',    emoji: '🔬', label: 'Actividad sensorial', color: '#6366F1', startTime: '11:00', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true },
  { id: 'lunch',        emoji: '🍽️', label: 'Almuerzo',            color: '#28B54D', startTime: '11:45', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'lunch' },
  { id: 'toothbrush',   emoji: '🪥', label: 'Cepillado',           color: '#06B6D4', startTime: '12:15', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'toothbrush' },
  { id: 'sleep_start',  emoji: '😴', label: 'Siesta',              color: '#8B5CF6', startTime: '12:30', duration: 120, type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'sleep_start' },
  { id: 'sleep_end',    emoji: '😊', label: 'Despertar',           color: '#FFD43B', startTime: '14:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'sleep_end' },
  { id: 'snack2',       emoji: '🎁', label: 'Merienda',            color: '#F59E0B', startTime: '15:00', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true, groupEventId: 'snack' },
  { id: 'free_play',    emoji: '🎮', label: 'Juego libre',         color: '#EC4899', startTime: '15:30', duration: 30,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true },
  { id: 'departure',    emoji: '👋', label: 'Entrega de niños',    color: '#EF4444', startTime: '16:00', duration: 60,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true,  visibleDirector: true,  days: [1,2,3,4,5,6], active: true }
];

const INDIV_EVENTS = [
  { id: 'poop',     icon: '💩', label: 'Popó',            color: '#FF8A00', type: 'diaper', subtype: 'soiled' },
  { id: 'pee',      icon: '💧', label: 'Pipí',            color: '#0B63C7', type: 'diaper', subtype: 'wet' },
  { id: 'toilet',   icon: '🚽', label: 'Uso del Baño',    color: '#28B54D', type: 'bath' },
  { id: 'diaper',   icon: '🧻', label: 'Cambio de Pañal',  color: '#94A3B8', type: 'diaper_change' },
  { id: 'temp',     icon: '🌡️', label: 'Temperatura',      color: '#EF4444', type: 'temp' },
  { id: 'med',      icon: '💊', label: 'Medicamento',      color: '#EC4899', type: 'med' },
  { id: 'hit',      icon: '🤕', label: 'Golpe / Caída',    color: '#EF4444', type: 'incident', subtype: 'hit' },
  { id: 'vomit',    icon: '🤮', label: 'Vómito',          color: '#EF4444', type: 'health', subtype: 'vomit' },
  { id: 'cough',    icon: '😷', label: 'Tos / Congestión', color: '#6366F1', type: 'health', subtype: 'cough' },
  { id: 'milk',     icon: '🍼', label: 'Biberón',         color: '#0B63C7', type: 'milk' },
  { id: 'note',     icon: '📝', label: 'Nota Individual',  color: '#64748B', type: 'note' }
];

const EXTRA_EVENTS = [
  { id: 'fever',       icon: '🤒', label: 'Fiebre',           color: '#EF4444', type: 'incident', subtype: 'fever' },
  { id: 'accident',    icon: '🩹', label: 'Accidente',        color: '#F97316', type: 'incident', subtype: 'accident' },
  { id: 'parent_call', icon: '📞', label: 'Llamada a padres',  color: '#8B5CF6', type: 'incident', subtype: 'parent_call' },
  { id: 'other',       icon: '📌', label: 'Otro',             color: '#64748B', type: 'incident', subtype: 'other' }
];

const MOOD_OPTIONS = [
  { val: 'feliz',      emoji: '😊', label: 'Feliz' },
  { val: 'tranquilo',  emoji: '🙂', label: 'Tranquilo' },
  { val: 'normal',     emoji: '😐', label: 'Normal' },
  { val: 'triste',     emoji: '😢', label: 'Triste' },
  { val: 'llanto',     emoji: '😭', label: 'Llanto' },
  { val: 'enfermo',    emoji: '🤒', label: 'Enfermo' },
  { val: 'somnoliento',emoji: '😴', label: 'Somnoliento' },
  { val: 'irritable',  emoji: '😡', label: 'Irritable' }
];

const TEMP_OPTIONS = [
  { val: 'fria',     label: 'Fría',    icon: '🧊', color: '#0B63C7' },
  { val: 'natural',  label: 'Natural', icon: '💧', color: '#28B54D' },
  { val: 'tibia',    label: 'Tibia',   icon: '♨️', color: '#FF8A00' },
  { val: 'caliente', label: 'Caliente', icon: '🔥', color: '#EF4444' }
];

const COLLECTIVE_QUICK_EVENTS = [
  { id: 'bathroom',  emoji: '🚽', label: 'Baño',        color: '#28B54D', groupEventId: 'bathroom',  type: '_group',  eventType: 'bath',    active: true },
  { id: 'poop_gr',   emoji: '💩', label: 'Popó',        color: '#FF8A00', groupEventId: 'poop_gr',   type: '_group',  eventType: 'diaper',   active: true },
  { id: 'milk_gr',   emoji: '🍼', label: 'Biberón',     color: '#0B63C7', groupEventId: 'milk_gr',   type: '_group',  eventType: 'milk',     active: true }
];

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// PERFILES POR NIVEL — adapta eventos, rutinas y horario según la edad del aula
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Categoría de nivel derivada del classroom.level.
 * infants   – · Párvulos I – II      (45 días – 23 meses)
 * toddlers  – · Párvulos III         (24 – 35 meses)
 * preschool – · Pre-Kínder, Kínder   (3 – 5 años)
 * preprimary– · Pre-Primario         (5 – 6 años)
 * primary   – · 1° – 6° Primaria     (6 – 12 años)
 * special   – · Verano, Inglés, etc.
 */
function _getLevelCategory() {
  const classroom = AppState.get('classroom');
  const level = (classroom?.level || classroom?.name || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, ''); // quitar tildes
  if (/parvulos?\s*(iii|3)\b/.test(level)) return 'toddlers';
  if (/parvulos?\s*(i{1,2}|1|2)\b|parv[uo]los?\s*i{1,2}$/.test(level)) return 'infants';
  if (/pre[- ]?kinder|kinder/.test(level)) return 'preschool';
  if (/pre[- ]?primari/.test(level)) return 'preprimary';
  if (/\d[°o]|primero|segundo|tercero|cuarto|quinto|sexto|primaria/.test(level)) return 'primary';
  if (/verano|ingles|ballet|taekwondo|tarea|cuido/.test(level)) return 'special';
  return 'preschool'; // fallback razonable
}

/** IDs de eventos individuales permitidos por categoría */
const LEVEL_INDIV_IDS = {
  infants:    ['milk', 'poop', 'pee', 'diaper', 'temp', 'med', 'hit', 'vomit', 'cough', 'note'],
  toddlers:   ['poop', 'pee', 'toilet', 'diaper', 'milk', 'temp', 'med', 'hit', 'vomit', 'cough', 'note'],
  preschool:  ['toilet', 'poop', 'pee', 'temp', 'med', 'hit', 'vomit', 'cough', 'note'],
  preprimary: ['toilet', 'temp', 'med', 'hit', 'vomit', 'cough', 'note'],
  primary:    ['temp', 'med', 'hit', 'vomit', 'cough', 'note'],
  special:    ['temp', 'med', 'hit', 'vomit', 'cough', 'note'],
};

/** Categorías de WHOLE_CLASS_ROUTINES permitidas por nivel */
const LEVEL_ROUTINE_CATS = {
  infants:    ['Estancia', 'Higiene', 'Alimentación', 'Descanso', 'Motricidad'],
  toddlers:   ['Estancia', 'Higiene', 'Alimentación', 'Descanso', 'Motricidad', 'Arte y música', 'Social'],
  preschool:  ['Estancia', 'Higiene', 'Alimentación', 'Descanso', 'Actividades', 'Juego', 'Motricidad', 'Arte y música', 'Lenguaje', 'Social', 'Exterior'],
  preprimary: ['Estancia', 'Higiene', 'Alimentación', 'Actividades', 'Juego', 'Motricidad', 'Arte y música', 'Lenguaje', 'Social', 'Exterior', 'Transiciones'],
  primary:    ['Estancia', 'Actividades', 'Juego', 'Motricidad', 'Arte y música', 'Lenguaje', 'Social', 'Exterior', 'Transiciones'],
  special:    ['Estancia', 'Actividades', 'Juego', 'Motricidad', 'Arte y música', 'Social', 'Exterior'],
};

/** Horario por defecto según nivel */
const LEVEL_DEFAULT_SCHEDULE = {
  infants: [
    { id: 'welcome',     emoji: '🖐️', label: 'Bienvenida',         color: '#FF8A00', startTime: '07:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'roll_call',   emoji: '📋', label: 'Pase de Lista',       color: '#0B63C7', startTime: '07:45', duration: 15,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'breakfast',   emoji: '🍼', label: 'Biberón / Desayuno',  color: '#FF8A00', startTime: '08:00', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'breakfast' },
    { id: 'diaper1',     emoji: '🧷', label: 'Cambio de pañal',     color: '#94A3B8', startTime: '08:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'diaper_change' },
    { id: 'stimulation', emoji: '🧸', label: 'Estimulación',        color: '#7C3AED', startTime: '09:00', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'sleep_start', emoji: '😴', label: 'Siesta',              color: '#8B5CF6', startTime: '10:00', duration: 90,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'sleep_start' },
    { id: 'sleep_end',   emoji: '😊', label: 'Despertar',           color: '#FFD43B', startTime: '11:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'sleep_end' },
    { id: 'milk2',       emoji: '🍼', label: 'Biberón tarde',       color: '#0B63C7', startTime: '11:45', duration: 20,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'snack' },
    { id: 'diaper2',     emoji: '🧷', label: 'Cambio pañal tarde',  color: '#94A3B8', startTime: '12:10', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'diaper_change' },
    { id: 'free_play',   emoji: '🎮', label: 'Juego sensorial',     color: '#EC4899', startTime: '12:30', duration: 30,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'departure',   emoji: '👋', label: 'Entrega de niños',    color: '#EF4444', startTime: '16:00', duration: 60,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
  ],
  toddlers: [
    { id: 'welcome',     emoji: '🖐️', label: 'Bienvenida',         color: '#FF8A00', startTime: '07:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'roll_call',   emoji: '📋', label: 'Pase de Lista',       color: '#0B63C7', startTime: '07:45', duration: 15,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'breakfast',   emoji: '🍞', label: 'Desayuno',            color: '#FF8A00', startTime: '08:00', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'breakfast' },
    { id: 'handwash',    emoji: '🧼', label: 'Lavado de manos',     color: '#0B63C7', startTime: '08:30', duration: 10,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'handwash' },
    { id: 'activity',    emoji: '🧸', label: 'Estimulación',        color: '#7C3AED', startTime: '09:00', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'playground',  emoji: '🌳', label: 'Salida al Patio',     color: '#16A34A', startTime: '09:45', duration: 20,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'playground' },
    { id: 'lunch',       emoji: '🍽️', label: 'Almuerzo',            color: '#28B54D', startTime: '11:00', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'lunch' },
    { id: 'toothbrush',  emoji: '🪥', label: 'Cepillado',           color: '#06B6D4', startTime: '11:30', duration: 10,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'toothbrush' },
    { id: 'sleep_start', emoji: '😴', label: 'Siesta',              color: '#8B5CF6', startTime: '12:00', duration: 90,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'sleep_start' },
    { id: 'sleep_end',   emoji: '😊', label: 'Despertar',           color: '#FFD43B', startTime: '13:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'sleep_end' },
    { id: 'snack2',      emoji: '🎁', label: 'Merienda',            color: '#F59E0B', startTime: '14:00', duration: 20,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'snack' },
    { id: 'free_play',   emoji: '🎮', label: 'Juego libre',         color: '#EC4899', startTime: '15:00', duration: 30,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'departure',   emoji: '👋', label: 'Entrega de niños',    color: '#EF4444', startTime: '16:00', duration: 60,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
  ],
  preschool: DEFAULT_SCHEDULE, // same as current default
  preprimary: [
    { id: 'welcome',     emoji: '🖐️', label: 'Bienvenida',         color: '#FF8A00', startTime: '07:30', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'roll_call',   emoji: '📋', label: 'Pase de Lista',       color: '#0B63C7', startTime: '07:45', duration: 15,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'breakfast',   emoji: '🍞', label: 'Desayuno',            color: '#FF8A00', startTime: '08:00', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'breakfast' },
    { id: 'morning_act', emoji: '🎨', label: 'Actividad matutina',  color: '#7C3AED', startTime: '08:30', duration: 60,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'playground',  emoji: '🌳', label: 'Recreo',              color: '#16A34A', startTime: '09:30', duration: 30,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'playground' },
    { id: 'handwash',    emoji: '🧼', label: 'Lavado de manos',     color: '#0B63C7', startTime: '10:00', duration: 10,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'handwash' },
    { id: 'snack',       emoji: '🍎', label: 'Refrigerio',          color: '#28B54D', startTime: '10:10', duration: 20,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'snack' },
    { id: 'afternoon_act',emoji:'🔬', label: 'Actividad de la tarde',color:'#6366F1', startTime: '10:30', duration: 60,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'lunch',       emoji: '🍽️', label: 'Almuerzo',            color: '#28B54D', startTime: '11:45', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'lunch' },
    { id: 'toothbrush',  emoji: '🪥', label: 'Cepillado',           color: '#06B6D4', startTime: '12:15', duration: 10,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'toothbrush' },
    { id: 'free_play',   emoji: '🎮', label: 'Juego libre',         color: '#EC4899', startTime: '13:00', duration: 30,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'departure',   emoji: '👋', label: 'Entrega de niños',    color: '#EF4444', startTime: '16:00', duration: 60,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
  ],
  primary: [
    { id: 'welcome',     emoji: '🖐️', label: 'Bienvenida',         color: '#FF8A00', startTime: '07:30', duration: 10,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'roll_call',   emoji: '📋', label: 'Pase de Lista',       color: '#0B63C7', startTime: '07:40', duration: 10,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'class1',      emoji: '📚', label: 'Clase 1',             color: '#7C3AED', startTime: '07:50', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'class2',      emoji: '✏️', label: 'Clase 2',             color: '#2563EB', startTime: '08:35', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'snack',       emoji: '🍎', label: 'Refrigerio',          color: '#28B54D', startTime: '09:20', duration: 20,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'snack' },
    { id: 'playground',  emoji: '🌳', label: 'Recreo',              color: '#16A34A', startTime: '09:40', duration: 20,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'playground' },
    { id: 'class3',      emoji: '🔬', label: 'Clase 3',             color: '#0891B2', startTime: '10:00', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'class4',      emoji: '🎨', label: 'Clase 4',             color: '#EC4899', startTime: '10:45', duration: 45,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'lunch',       emoji: '🍽️', label: 'Almuerzo',            color: '#28B54D', startTime: '11:30', duration: 30,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'lunch' },
    { id: 'afternoon',   emoji: '📖', label: 'Actividades tarde',   color: '#6366F1', startTime: '12:00', duration: 60,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'departure',   emoji: '👋', label: 'Salida',              color: '#EF4444', startTime: '16:00', duration: 30,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
  ],
  special: [
    { id: 'welcome',     emoji: '🖐️', label: 'Bienvenida',         color: '#FF8A00', startTime: '08:00', duration: 15,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
    { id: 'activity',    emoji: '🎨', label: 'Actividad principal', color: '#7C3AED', startTime: '08:15', duration: 90,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'snack',       emoji: '🍎', label: 'Refrigerio',          color: '#28B54D', startTime: '10:00', duration: 20,  type: 'colectivo', auto: true,  needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'snack' },
    { id: 'playground',  emoji: '🌳', label: 'Recreo',              color: '#16A34A', startTime: '10:20', duration: 20,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'playground' },
    { id: 'activity2',   emoji: '🎭', label: 'Actividad 2',         color: '#EC4899', startTime: '10:40', duration: 60,  type: 'colectivo', auto: false, needsConfirm: false, visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true, groupEventId: 'activity' },
    { id: 'departure',   emoji: '👋', label: 'Salida',              color: '#EF4444', startTime: '16:00', duration: 30,  type: 'colectivo', auto: false, needsConfirm: true,  visibleParents: true, visibleDirector: true, days: [1,2,3,4,5,6], active: true },
  ],
};

/** Eventos rápidos colectivos por nivel */
const LEVEL_COLLECTIVE_QUICK = {
  infants:    [
    { id: 'milk_gr',  emoji: '🍼', label: 'Biberón',      color: '#0B63C7', groupEventId: 'milk_gr',  type: '_group', eventType: 'milk',   active: true },
    { id: 'poop_gr',  emoji: '💩', label: 'Popó',         color: '#FF8A00', groupEventId: 'poop_gr',  type: '_group', eventType: 'diaper', active: true },
    { id: 'bathroom', emoji: '🧷', label: 'Cambio pañal', color: '#94A3B8', groupEventId: 'diaper_change', type: '_group', eventType: 'diaper_change', active: true },
  ],
  toddlers:   [
    { id: 'bathroom', emoji: '🚽', label: 'Baño',         color: '#28B54D', groupEventId: 'bathroom', type: '_group', eventType: 'bath',   active: true },
    { id: 'poop_gr',  emoji: '💩', label: 'Popó',         color: '#FF8A00', groupEventId: 'poop_gr',  type: '_group', eventType: 'diaper', active: true },
    { id: 'milk_gr',  emoji: '🍼', label: 'Biberón',      color: '#0B63C7', groupEventId: 'milk_gr',  type: '_group', eventType: 'milk',   active: true },
  ],
  preschool:  [
    { id: 'bathroom', emoji: '🚽', label: 'Baño',         color: '#28B54D', groupEventId: 'bathroom', type: '_group', eventType: 'bath',   active: true },
    { id: 'poop_gr',  emoji: '💩', label: 'Popó',         color: '#FF8A00', groupEventId: 'poop_gr',  type: '_group', eventType: 'diaper', active: true },
    { id: 'milk_gr',  emoji: '🍼', label: 'Biberón',      color: '#0B63C7', groupEventId: 'milk_gr',  type: '_group', eventType: 'milk',   active: true },
  ],
  preprimary: [
    { id: 'bathroom', emoji: '🚽', label: 'Baño',         color: '#28B54D', groupEventId: 'bathroom', type: '_group', eventType: 'bath',   active: true },
    { id: 'poop_gr',  emoji: '💩', label: 'Popó',         color: '#FF8A00', groupEventId: 'poop_gr',  type: '_group', eventType: 'diaper', active: true },
  ],
  primary:    [
    { id: 'bathroom', emoji: '🚽', label: 'Baño',         color: '#28B54D', groupEventId: 'bathroom', type: '_group', eventType: 'bath',   active: true },
  ],
  special:    [
    { id: 'bathroom', emoji: '🚽', label: 'Baño',         color: '#28B54D', groupEventId: 'bathroom', type: '_group', eventType: 'bath',   active: true },
  ],
};

/** Devuelve INDIV_EVENTS filtrados para el nivel actual */
function _getIndivEvents() {
  const cat = _getLevelCategory();
  const allowed = new Set(LEVEL_INDIV_IDS[cat] || LEVEL_INDIV_IDS.preschool);
  return INDIV_EVENTS.filter(e => allowed.has(e.id));
}

/** Devuelve WHOLE_CLASS_ROUTINES filtrados para el nivel actual */
function _getWholeClassRoutines() {
  const cat = _getLevelCategory();
  const allowedCats = new Set(LEVEL_ROUTINE_CATS[cat] || LEVEL_ROUTINE_CATS.preschool);
  allowedCats.add('Estancia');
  return WHOLE_CLASS_ROUTINES.filter(r => allowedCats.has(r.cat));
}

/** Devuelve el DEFAULT_SCHEDULE para el nivel actual */
function _getLevelDefaultSchedule() {
  const cat = _getLevelCategory();
  return LEVEL_DEFAULT_SCHEDULE[cat] || DEFAULT_SCHEDULE;
}

/** Devuelve los eventos rápidos colectivos para el nivel actual */
function _getLevelCollectiveQuick() {
  const cat = _getLevelCategory();
  return LEVEL_COLLECTIVE_QUICK[cat] || LEVEL_COLLECTIVE_QUICK.preschool;
}

// ────────────────────────────────────────────────────────────────
// REGLAS DEL SISTEMA DE RUTINA PARA TODO EL AULA (10 reglas)
// Se aplican en initRoutine(), routineQuickGroup() y markWholeClassRoutine().
// ────────────────────────────────────────────────────────────────
const ROUTINE_RULES = [
  { n: 1,  rule: 'Solo se marcan los alumnos PRESENTES hoy: la maestra pasa asistencia manual o los padres entran por QR en attendance-live.html.' },
  { n: 2,  rule: 'Si aún no se tomó asistencia del día, la rutina NO marca a nadie: primero se pasa lista.' },
  { n: 3,  rule: 'Un mismo evento no se registra dos veces al mismo alumno en el mismo día.' },
  { n: 4,  rule: 'Cada acción se registra con fecha, hora y un identificador de ocurrencia único.' },
  { n: 5,  rule: 'Las acciones del aula se reflejan en el reporte diario de los padres en tiempo real.' },
  { n: 6,  rule: 'Solo se permiten marcar rutinas dentro del horario del aula (05:00 a 22:00).' },
  { n: 7,  rule: 'Las acciones masivas se confirman antes de marcar para evitar toques accidentales.' },
  { n: 8,  rule: 'Siesta y despertar se sincronizan: al despertar a todos, el banner de siesta desaparece.' },
  { n: 9,  rule: 'Solo la maestra del aula (rol maestra autorizado) puede marcar rutinas del aula.' },
  { n: 10, rule: 'Todas las acciones quedan auditadas con origen "colectivo" para trazabilidad.' },
];

// ────────────────────────────────────────────────────────────────
// CATÁLOGO DE EVENTOS — biblioteca ampliada que la maestra puede agregar a su
// cronología. Agrupados por categoría para mostrarse en el modal de Configurar
// Horario. groupEventId marca los eventos que se registran como acción colectiva.
// ────────────────────────────────────────────────────────────────
const SCHEDULE_CATALOG = {
  base: { label: '📋 Rutina base', color: '#0B63C7', items: [
    { id: 'welcome',       emoji: '🖐️', label: 'Bienvenida',        color: '#FF8A00', duration: 15 },
    { id: 'roll_call',     emoji: '📋', label: 'Pase de Lista',     color: '#0B63C7', duration: 15 },
    { id: 'departure',     emoji: '👋', label: 'Entrega de niños',  color: '#EF4444', duration: 60 },
    { id: 'sleep_start',   emoji: '😴', label: 'Siesta',            color: '#8B5CF6', duration: 120, groupEventId: 'sleep_start' },
    { id: 'sleep_end',     emoji: '😊', label: 'Despertar',         color: '#FFD43B', duration: 15,  groupEventId: 'sleep_end' }
  ]},
  hygiene: { label: '🧼 Higiene y cuidado', color: '#0EA5E9', items: [
    { id: 'bath_full',      emoji: '🛁', label: 'Baño completo',     color: '#0EA5E9', duration: 30, groupEventId: 'bath' },
    { id: 'diaper_change',  emoji: '🧷', label: 'Cambio de pañal',   color: '#94A3B8', duration: 15, groupEventId: 'diaper_change' },
    { id: 'handwash',       emoji: '🧼', label: 'Lavado de manos',   color: '#0B63C7', duration: 10, groupEventId: 'handwash' },
    { id: 'toothbrush',     emoji: '🪥', label: 'Cepillado',         color: '#06B6D4', duration: 15, groupEventId: 'toothbrush' }
  ]},
  food: { label: '🍽️ Alimentación', color: '#FF8A00', items: [
    { id: 'breakfast',     emoji: '🍞', label: 'Desayuno',           color: '#FF8A00', duration: 30, groupEventId: 'breakfast' },
    { id: 'papilla',       emoji: '🥣', label: 'Papilla',            color: '#F59E0B', duration: 20, groupEventId: 'snack' },
    { id: 'hydration',     emoji: '💧', label: 'Hidratación',        color: '#0B63C7', duration: 15, groupEventId: 'water' },
    { id: 'fruit',         emoji: '🍊', label: 'Fruta',              color: '#28B54D', duration: 20, groupEventId: 'snack' },
    { id: 'snack',         emoji: '🍎', label: 'Refrigerio',         color: '#28B54D', duration: 30, groupEventId: 'snack' },
    { id: 'lunch',         emoji: '🍽️', label: 'Almuerzo',           color: '#28B54D', duration: 30, groupEventId: 'lunch' },
    { id: 'snack2',        emoji: '🎁', label: 'Merienda',           color: '#F59E0B', duration: 30, groupEventId: 'snack' }
  ]},
  stimulation: { label: '🎯 Estimulación y juego', color: '#7C3AED', items: [
    { id: 'early_stimulation', emoji: '🧸', label: 'Estimulación temprana', color: '#7C3AED', duration: 30 },
    { id: 'crawling',          emoji: '🐣', label: 'Gateo',                   color: '#EC4899', duration: 25 },
    { id: 'sensorial_games',   emoji: '🎯', label: 'Juegos sensoriales',      color: '#6366F1', duration: 30 },
    { id: 'symbolic_play',     emoji: '🎭', label: 'Juego simbólico',         color: '#D946EF', duration: 30 },
    { id: 'blocks',            emoji: '🧱', label: 'Bloques',                 color: '#F97316', duration: 25 },
    { id: 'group_game',        emoji: '👫', label: 'Juego grupal',            color: '#F59E0B', duration: 30 }
  ]},
  socioemotional: { label: '❤️ Social-emocional', color: '#EF4444', items: [
    { id: 'group_hug',         emoji: '🤗', label: 'Abrazo grupal',          color: '#EF4444', duration: 10 },
    { id: 'emotional_ed',      emoji: '❤️', label: 'Educación emocional',    color: '#F43F5E', duration: 20 },
    { id: 'identify_emotions', emoji: '😊', label: 'Identificar emociones',  color: '#FBBF24', duration: 20 }
  ]},
  motor: { label: '🏃 Motricidad', color: '#16A34A', items: [
    { id: 'ball_play',    emoji: '⚽', label: 'Juego con pelota', color: '#16A34A', duration: 30 },
    { id: 'coordination', emoji: '🎯', label: 'Coordinación',      color: '#0B63C7', duration: 30 },
    { id: 'exercises',    emoji: '🏃', label: 'Ejercicios',        color: '#22C55E', duration: 20 }
  ]},
  cognitive: { label: '🧠 Cognitivo y aprendizaje', color: '#8B5CF6', items: [
    { id: 'cognitive_stim',  emoji: '🧠', label: 'Estimulación cognitiva', color: '#8B5CF6', duration: 30 },
    { id: 'experiment',      emoji: '🔬', label: 'Experimento',            color: '#6366F1', duration: 30 },
    { id: 'oral_expression', emoji: '🗣️', label: 'Expresión oral',         color: '#EC4899', duration: 20 },
    { id: 'activity',        emoji: '🎨', label: 'Actividad educativa',    color: '#7C3AED', duration: 45, groupEventId: 'activity' },
    { id: 'sensorial',       emoji: '🔬', label: 'Actividad sensorial',    color: '#6366F1', duration: 45 }
  ]},
  art: { label: '🎨 Arte y creatividad', color: '#EC4899', items: [
    { id: 'coloring', emoji: '🖍️', label: 'Colorear',  color: '#F472B6', duration: 25 },
    { id: 'art',      emoji: '🎨', label: 'Arte',      color: '#EC4899', duration: 30 },
    { id: 'music',    emoji: '🎵', label: 'Música',    color: '#8B5CF6', duration: 25 }
  ]},
  language: { label: '📚 Lenguaje y lectura', color: '#2563EB', items: [
    { id: 'reading',      emoji: '📚', label: 'Lectura',       color: '#0B63C7', duration: 20 },
    { id: 'storytelling', emoji: '📖', label: 'Cuentacuentos', color: '#2563EB', duration: 25 }
  ]},
  recreation: { label: '⚽ Recreación y deportes', color: '#16A34A', items: [
    { id: 'recreational_games', emoji: '🎡', label: 'Juegos recreativos', color: '#F59E0B', duration: 30 },
    { id: 'sports',             emoji: '⚽', label: 'Deportes',           color: '#16A34A', duration: 30 },
    { id: 'playground',         emoji: '🌳', label: 'Salida al Patio',   color: '#16A34A', duration: 30, groupEventId: 'playground' },
    { id: 'free_play',          emoji: '🎮', label: 'Juego libre',        color: '#EC4899', duration: 30 }
  ]}
};

const _CATALOG_BY_ID = (() => {
  const map = {};
  Object.values(SCHEDULE_CATALOG).forEach(cat => cat.items.forEach(it => { map[it.id] = it; }));
  return map;
})();

// ────────────────────────────────────────────────────────────────
// CATÁLOGO DE RUTINAS PARA TODO EL AULA (120+ rutinas bien distribuidas)
// Cada chip de la sección "Rutinas del Aula" marca la rutina a TODOS los
// alumnos presentes en un solo toque y cumple las 10 reglas anteriores.
// ────────────────────────────────────────────────────────────────
const WHOLE_CLASS_ROUTINES = [
  // 🏠 Estancia — rutinas básicas disponibles en TODOS los niveles
  { id: 'es_colorear',      emoji: '🖍️', label: 'Colorear',              cat: 'Estancia' },
  { id: 'es_pintar',        emoji: '🎨', label: 'Pintar',                cat: 'Estancia' },
  { id: 'es_dibujar',       emoji: '✏️', label: 'Dibujar',               cat: 'Estancia' },
  { id: 'es_correr',        emoji: '🏃', label: 'Correr',                cat: 'Estancia' },
  { id: 'es_caminar',       emoji: '🚶', label: 'Caminar',               cat: 'Estancia' },
  { id: 'es_saltar',        emoji: '🤸', label: 'Saltar',                cat: 'Estancia' },
  { id: 'es_bloques',       emoji: '🧱', label: 'Jugar con bloques',     cat: 'Estancia' },
  { id: 'es_puzzle',        emoji: '🧩', label: 'Armar rompecabezas',    cat: 'Estancia' },
  { id: 'es_leer',          emoji: '📖', label: 'Leer cuento',           cat: 'Estancia' },
  { id: 'es_cantar',        emoji: '🎵', label: 'Cantar',                cat: 'Estancia' },
  { id: 'es_bailar',        emoji: '💃', label: 'Bailar',                cat: 'Estancia' },
  { id: 'es_manualidad',    emoji: '✂️', label: 'Manualidad',            cat: 'Estancia' },
  { id: 'es_recortar',      emoji: '✂️', label: 'Recortar',              cat: 'Estancia' },
  { id: 'es_pegar',         emoji: '🧴', label: 'Pegar',                 cat: 'Estancia' },
  { id: 'es_plastilina',    emoji: '🪆', label: 'Moldear plastilina',    cat: 'Estancia' },
  { id: 'es_sensorial',     emoji: '🔬', label: 'Juego sensorial',       cat: 'Estancia' },
  { id: 'es_ordenar',       emoji: '🧺', label: 'Ordenar juguetes',      cat: 'Estancia' },
  { id: 'es_guardar',       emoji: '📦', label: 'Guardar materiales',    cat: 'Estancia' },
  { id: 'es_agua',          emoji: '💧', label: 'Tomar agua',            cat: 'Estancia' },
  { id: 'es_descansar',     emoji: '😌', label: 'Descansar',             cat: 'Estancia' },
  { id: 'es_charlar',       emoji: '💬', label: 'Charlar',               cat: 'Estancia' },
  { id: 'es_laminas',       emoji: '🖼️', label: 'Mirar láminas',         cat: 'Estancia' },
  { id: 'es_escribir',      emoji: '✍️', label: 'Escribir',              cat: 'Estancia' },
  { id: 'es_contar',        emoji: '🔢', label: 'Contar',                cat: 'Estancia' },

  // 🧼 Higiene y cuidado personal
  { id: 'wh_manos',      emoji: '🧼', label: 'Lavado de manos',            cat: 'Higiene' },
  { id: 'wh_cara',       emoji: '🧼', label: 'Lavado de cara',             cat: 'Higiene' },
  { id: 'wh_dientes',    emoji: '🪥', label: 'Cepillado dental',           cat: 'Higiene' },
  { id: 'wh_bano',       emoji: '🛁', label: 'Baño completo',              cat: 'Higiene' },
  { id: 'wh_esponja',    emoji: '🧽', label: 'Baño de esponja',            cat: 'Higiene' },
  { id: 'wh_panal',      emoji: '🧷', label: 'Cambio de pañal',            cat: 'Higiene' },
  { id: 'wh_bano_uso',   emoji: '🚽', label: 'Uso del baño',               cat: 'Higiene' },
  { id: 'wh_peinado',    emoji: '💇', label: 'Peinado',                    cat: 'Higiene' },
  { id: 'wh_pies',       emoji: '🦶', label: 'Lavado de pies',             cat: 'Higiene' },
  { id: 'wh_unias',      emoji: '💅', label: 'Higiene de uñas',            cat: 'Higiene' },
  { id: 'wh_nariz',      emoji: '🤧', label: 'Limpiar la nariz',           cat: 'Higiene' },
  { id: 'wh_manos_comer',emoji: '🧼', label: 'Lavado antes de comer',      cat: 'Higiene' },
  { id: 'wh_dientes_pm', emoji: '🪥', label: 'Cepillado tras comer',       cat: 'Higiene' },
  { id: 'wh_rostro',     emoji: '🧴', label: 'Losión y protección',        cat: 'Higiene' },

  // 🍽️ Alimentación
  { id: 'al_desayuno',   emoji: '🍞', label: 'Desayuno',                   cat: 'Alimentación' },
  { id: 'al_almuerzo',   emoji: '🍽️', label: 'Almuerzo',                  cat: 'Alimentación' },
  { id: 'al_merienda',   emoji: '🎁', label: 'Merienda',                   cat: 'Alimentación' },
  { id: 'al_refrigerio', emoji: '🍎', label: 'Refrigerio',                 cat: 'Alimentación' },
  { id: 'al_hidratacion',emoji: '💧', label: 'Hidratación',                cat: 'Alimentación' },
  { id: 'al_agua',       emoji: '💧', label: 'Agua',                       cat: 'Alimentación' },
  { id: 'al_fruta',      emoji: '🍊', label: 'Fruta',                      cat: 'Alimentación' },
  { id: 'al_papilla',    emoji: '🥣', label: 'Papilla',                    cat: 'Alimentación' },
  { id: 'al_sopa',       emoji: '🍲', label: 'Sopa',                       cat: 'Alimentación' },
  { id: 'al_verduras',   emoji: '🥦', label: 'Verduras',                   cat: 'Alimentación' },
  { id: 'al_proteina',   emoji: '🍗', label: 'Proteína',                   cat: 'Alimentación' },
  { id: 'al_leche',      emoji: '🥛', label: 'Leche',                      cat: 'Alimentación' },
  { id: 'al_biberon',    emoji: '🍼', label: 'Biberón',                    cat: 'Alimentación' },
  { id: 'al_postre',     emoji: '🍮', label: 'Postre',                     cat: 'Alimentación' },

  // 🎨 Actividades educativas
  { id: 'ac_cuento',     emoji: '📚', label: 'Lectura de cuento',          cat: 'Actividades' },
  { id: 'ac_cantos',     emoji: '🎵', label: 'Cantos y rimas',             cat: 'Actividades' },
  { id: 'ac_colores',    emoji: '🌈', label: 'Colores',                    cat: 'Actividades' },
  { id: 'ac_numeros',    emoji: '🔢', label: 'Números',                    cat: 'Actividades' },
  { id: 'ac_letras',     emoji: '🔤', label: 'Letras',                     cat: 'Actividades' },
  { id: 'ac_manualidad', emoji: '✂️', label: 'Manualidad',                 cat: 'Actividades' },
  { id: 'ac_pintura',    emoji: '🖌️', label: 'Pintura',                    cat: 'Actividades' },
  { id: 'ac_plastilina', emoji: '🪆', label: 'Plastilina',                 cat: 'Actividades' },
  { id: 'ac_puzzle',     emoji: '🧩', label: 'Rompecabezas',               cat: 'Actividades' },
  { id: 'ac_bloques',    emoji: '🧱', label: 'Bloques',                    cat: 'Actividades' },
  { id: 'ac_sensorial',  emoji: '🔬', label: 'Experimento sensorial',      cat: 'Actividades' },
  { id: 'ac_clasificar', emoji: '🗂️', label: 'Clasificación',              cat: 'Actividades' },
  { id: 'ac_formas',     emoji: '📐', label: 'Figuras geométricas',         cat: 'Actividades' },
  { id: 'ac_seriacion',  emoji: '🔢', label: 'Seriación',                  cat: 'Actividades' },

  // 🎨 Juego
  { id: 'ju_libre',      emoji: '🎮', label: 'Juego libre',                cat: 'Juego' },
  { id: 'ju_dirigido',   emoji: '🎯', label: 'Juego dirigido',             cat: 'Juego' },
  { id: 'ju_roles',      emoji: '🎭', label: 'Juego de roles',             cat: 'Juego' },
  { id: 'ju_munecas',    emoji: '🪆', label: 'Muñecas',                    cat: 'Juego' },
  { id: 'ju_carritos',   emoji: '🚗', label: 'Carritos',                   cat: 'Juego' },
  { id: 'ju_arena',      emoji: '⏳', label: 'Arenero',                    cat: 'Juego' },
  { id: 'ju_cocina',     emoji: '🍳', label: 'Cocina de juguete',          cat: 'Juego' },
  { id: 'ju_pelotas',    emoji: '⚽', label: 'Pelotas',                    cat: 'Juego' },
  { id: 'ju_escondite',  emoji: '🙈', label: 'Escondite',                  cat: 'Juego' },
  { id: 'ju_casita',     emoji: '🏠', label: 'Casita de juego',            cat: 'Juego' },
  { id: 'ju_piso_puzzle',emoji: '🧩', label: 'Rompecabezas de piso',       cat: 'Juego' },
  { id: 'ju_dominos',    emoji: '🁣', label: 'Dominó gigante',              cat: 'Juego' },

  // 🏃 Motricidad
  { id: 'mo_ejercicios', emoji: '🏃', label: 'Ejercicios matutinos',        cat: 'Motricidad' },
  { id: 'mo_marcha',     emoji: '🚶', label: 'Marcha',                     cat: 'Motricidad' },
  { id: 'mo_correr',     emoji: '🏃', label: 'Correr',                     cat: 'Motricidad' },
  { id: 'mo_saltar',     emoji: '🪅', label: 'Saltar la cuerda',           cat: 'Motricidad' },
  { id: 'mo_baile',      emoji: '💃', label: 'Baile',                      cat: 'Motricidad' },
  { id: 'mo_yoga',       emoji: '🧘', label: 'Yoga infantil',              cat: 'Motricidad' },
  { id: 'mo_equilibrio', emoji: '⚖️', label: 'Equilibrio',                 cat: 'Motricidad' },
  { id: 'mo_gateo',      emoji: '🐣', label: 'Gateo',                      cat: 'Motricidad' },
  { id: 'mo_lanzar',     emoji: '🎯', label: 'Lanzar pelota',              cat: 'Motricidad' },
  { id: 'mo_circuito',   emoji: '🏃', label: 'Circuito motriz',            cat: 'Motricidad' },
  { id: 'mo_escalar',    emoji: '🧗', label: 'Escalada',                   cat: 'Motricidad' },
  { id: 'mo_rodar',      emoji: '🛹', label: 'Rodar en colchoneta',        cat: 'Motricidad' },

  // 😴 Descanso
  { id: 'de_preparar',   emoji: '🛏️', label: 'Preparar la siesta',         cat: 'Descanso' },
  { id: 'de_siesta',     emoji: '😴', label: 'Siesta',                     cat: 'Descanso' },
  { id: 'de_despertar',  emoji: '😊', label: 'Despertar',                  cat: 'Descanso' },
  { id: 'de_relajar',    emoji: '😌', label: 'Relajación',                 cat: 'Descanso' },
  { id: 'de_masaje',     emoji: '💆', label: 'Masaje',                     cat: 'Descanso' },
  { id: 'de_silencio',   emoji: '🤫', label: 'Momento tranquilo',          cat: 'Descanso' },
  { id: 'de_musica',     emoji: '🎵', label: 'Música relajante',           cat: 'Descanso' },
  { id: 'de_ojos',       emoji: '😌', label: 'Ojos cerrados',              cat: 'Descanso' },
  { id: 'de_mantas',     emoji: '🛏️', label: 'Sacar las mantas',           cat: 'Descanso' },
  { id: 'de_luz',        emoji: '🌙', label: 'Bajar la luz',               cat: 'Descanso' },

  // ❤️ Social y emocional
  { id: 'so_abrazo',     emoji: '🤗', label: 'Abrazo grupal',              cat: 'Social' },
  { id: 'so_buenosdias', emoji: '🌅', label: 'Buenos días',                cat: 'Social' },
  { id: 'so_emociones',  emoji: '😊', label: 'Identificar emociones',      cat: 'Social' },
  { id: 'so_saludar',    emoji: '👋', label: 'Saludar a los amigos',       cat: 'Social' },
  { id: 'so_compartir',  emoji: '🤝', label: 'Compartir materiales',       cat: 'Social' },
  { id: 'so_gracias',    emoji: '🙏', label: 'Decir por favor y gracias',  cat: 'Social' },
  { id: 'so_esperar',    emoji: '⏸️', label: 'Esperar el turno',           cat: 'Social' },
  { id: 'so_perdon',     emoji: '🙇', label: 'Pedir perdón',               cat: 'Social' },
  { id: 'so_ayudar',     emoji: '🤝', label: 'Ayudar a un compañero',      cat: 'Social' },
  { id: 'so_familia',    emoji: '👨‍👩‍👧', label: 'Hablar de la familia',   cat: 'Social' },
  { id: 'so_normas',     emoji: '📋', label: 'Repasar las normas',         cat: 'Social' },
  { id: 'so_ronda',      emoji: '💬', label: 'Ronda de conversación',      cat: 'Social' },

  // 🌳 Exterior
  { id: 'ex_sol',        emoji: '☀️', label: 'Juego al sol',               cat: 'Exterior' },
  { id: 'ex_aire',       emoji: '🌿', label: 'Aire fresco',                cat: 'Exterior' },
  { id: 'ex_parque',     emoji: '🌳', label: 'Esparcimiento',              cat: 'Exterior' },
  { id: 'ex_paseo',      emoji: '👀', label: 'Paseo de observación',       cat: 'Exterior' },
  { id: 'ex_naturaleza', emoji: '🌱', label: 'Contacto con la naturaleza', cat: 'Exterior' },
  { id: 'ex_insectos',   emoji: '🐛', label: 'Observar insectos',          cat: 'Exterior' },
  { id: 'ex_nubes',      emoji: '☁️', label: 'Mirar las nubes',            cat: 'Exterior' },
  { id: 'ex_higiene',    emoji: '☀️', label: 'Tomar sol (vitamina D)',     cat: 'Exterior' },
  { id: 'ex_lluvia',     emoji: '🌧️', label: 'Observar la lluvia',         cat: 'Exterior' },
  { id: 'ex_guardia',    emoji: '🏡', label: 'Guardia en la veranda',      cat: 'Exterior' },

  // 🎨 Arte y música
  { id: 'ar_pintarp',    emoji: '🖌️', label: 'Pintar con pincel',          cat: 'Arte y música' },
  { id: 'ar_pinitos',    emoji: '🖐️', label: 'Pintar con las manos',       cat: 'Arte y música' },
  { id: 'ar_dibujar',    emoji: '✏️', label: 'Dibujar',                    cat: 'Arte y música' },
  { id: 'ar_pegar',      emoji: '✂️', label: 'Pegar y recortar',           cat: 'Arte y música' },
  { id: 'ar_moldear',    emoji: '🪆', label: 'Moldear plastilina',         cat: 'Arte y música' },
  { id: 'ar_papel',      emoji: '🎨', label: 'Papel de colores',           cat: 'Arte y música' },
  { id: 'ar_canciones',  emoji: '🎤', label: 'Cantar',                     cat: 'Arte y música' },
  { id: 'ar_ritmo',      emoji: '🥁', label: 'Instrumentos de ritmo',      cat: 'Arte y música' },
  { id: 'ar_musical',    emoji: '🎵', label: 'Juego musical',              cat: 'Arte y música' },
  { id: 'ar_danza',      emoji: '💃', label: 'Danza',                      cat: 'Arte y música' },
  { id: 'ar_titeres',    emoji: '🎭', label: 'Títeres',                    cat: 'Arte y música' },
  { id: 'ar_runas',      emoji: '🥁', label: 'Percusión corporal',         cat: 'Arte y música' },
  { id: 'ar_origami',    emoji: '📄', label: 'Plegado de papel',            cat: 'Arte y música' },
  { id: 'ar_collage',    emoji: '🖼️', label: 'Collage',                    cat: 'Arte y música' },

  // 💬 Lenguaje y comunicación
  { id: 'le_cuento',     emoji: '📚', label: 'Cuento con imágenes',        cat: 'Lenguaje' },
  { id: 'le_cancion',    emoji: '🎵', label: 'Canción infantil',           cat: 'Lenguaje' },
  { id: 'le_rondas',     emoji: '🤲', label: 'Rondas y juegos de dedos',   cat: 'Lenguaje' },
  { id: 'le_laminas',    emoji: '🖼️', label: 'Láminas de palabras',        cat: 'Lenguaje' },
  { id: 'le_vocales',    emoji: '🔤', label: 'Reconocer vocales',          cat: 'Lenguaje' },
  { id: 'le_nombres',    emoji: '🏷️', label: 'Decir los nombres',          cat: 'Lenguaje' },
  { id: 'le_opuesto',    emoji: '↔️', label: 'Opuestos',                   cat: 'Lenguaje' },
  { id: 'le_pregunta',   emoji: '❓', label: 'Responder preguntas',        cat: 'Lenguaje' },
  { id: 'le_cuento2',    emoji: '📖', label: 'Cuento narrado',             cat: 'Lenguaje' },
  { id: 'le_sonidos',    emoji: '🐾', label: 'Sonidos de animales',        cat: 'Lenguaje' },
  { id: 'le_poema',      emoji: '📜', label: 'Poema y verso',              cat: 'Lenguaje' },
  { id: 'le_onomato',    emoji: '🔊', label: 'Onomatopeyas',               cat: 'Lenguaje' },

  // 🔄 Transiciones
  { id: 'tr_prep_guard', emoji: '⏰', label: 'Prepararse para salir',      cat: 'Transiciones' },
  { id: 'tr_guardar',    emoji: '🧹', label: 'Guardar juguetes',           cat: 'Transiciones' },
  { id: 'tr_fila',       emoji: '👣', label: 'Formar la fila',             cat: 'Transiciones' },
  { id: 'tr_lavar',      emoji: '🧼', label: 'Lavarse antes de comer',     cat: 'Transiciones' },
  { id: 'tr_sentarse',   emoji: '🪑', label: 'Sentarse a la mesa',         cat: 'Transiciones' },
  { id: 'tr_descansar',  emoji: '🛏️', label: 'Retirarse a descansar',      cat: 'Transiciones' },
];

// ────────────────────────────────────────────────────────────────
// CATÁLOGO DE EVENTOS — biblioteca ampliada que la maestra puede agregar a su
// cronología. Agrupados por categoría para mostrarse en el modal de Configurar
// Horario. groupEventId marca los eventos que se registran como acción colectiva.
// ────────────────────────────────────────────────────────────────
function _today() { return AppState.today(); }
function _fmtTime(d) {
  return new Date(d).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function _nowHHMM(date) {
  const d = date || new Date();
  return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
}

function _isoFromHHMM(time) {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return new Date().toISOString();
  const [hh, mm] = time.split(':').map(Number);
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
}
function _fmtTimeShort(timeStr) {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}
function _isWithin12h(d) {
  return d ? (Date.now() - new Date(d).getTime()) < 43200000 : false;
}

function _fmtDuration(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

function _sleepIntervals(log, now = new Date()) {
  const events = (log?.infant_data || [])
    .filter(e => e && e.type === 'sleep')
    .map(e => {
      const start = new Date(e.start_time || e.created_at || 0);
      const end = e.end_time ? new Date(e.end_time) : null;
      return { ev: e, start, end: end && !isNaN(end.getTime()) ? end : null };
    })
    .filter(x => !isNaN(x.start.getTime()))
    .sort((a, b) => a.start - b.start);

  const intervals = [];
  let open = null;

  const addInterval = (start, end, isOpen, origin, startEventId, endEventId) => {
    const effectiveEnd = end || now;
    intervals.push({
      start,
      end: end || null,
      open: !!isOpen,
      minutes: Math.max(0, Math.round((effectiveEnd.getTime() - start.getTime()) / 60000)),
      origin: origin || 'individual',
      startEventId: startEventId || null,
      endEventId: endEventId || null
    });
  };

  for (const { ev, start, end } of events) {
    const origin = ev.origin === 'colectivo' ? 'aula' : 'individual';
    if (end) {
      if (open) {
        addInterval(open.start, end, false, open.origin, open.eventId, ev.id);
        open = null;
      } else if (end.getTime() - start.getTime() > 60000) {
        addInterval(start, end, false, origin, ev.id, ev.id);
      }
    } else if (!open) {
      open = { start, origin, eventId: ev.id };
    }
  }

  if (open) addInterval(open.start, null, true, open.origin, open.eventId, null);
  return intervals;
}

/** Detecta si una rutina corresponde a cambio de pañal (pipí/popó). */
function _isDiaperLabel(label) {
  const s = String(label || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /cambio\s*(de\s*)?panal|panal/.test(s);
}

/** Etiqueta visible cuando el cambio de pañal se asocia a pipí o popó. */
function _diaperLabelWithSubtype(label, subtype) {
  if (!subtype) return label;
  return `${label} · ${subtype === 'wet' ? 'Pipí' : 'Popó'}`;
}

/** Selector visual Pipí / Popó para las confirmaciones de hora. */
function _diaperPickerHTML(inputName) {
  const option = (value, emoji, text) => `
    <label class="flex items-center justify-center gap-2 py-3 rounded-xl border-2 cursor-pointer transition-all" style="border-color:#E2E8F0;background:#fff">
      <input type="radio" name="${inputName}" value="${value}" class="w-4 h-4" style="accent-color:#475569"
        onchange="this.closest('[data-diaper-picker]').querySelectorAll('label').forEach(function(l){l.style.borderColor='#E2E8F0';l.style.background='#fff';});this.closest('label').style.borderColor='#475569';this.closest('label').style.background='#F1F5F9';">
      <span class="text-sm font-black" style="color:#334155">${emoji} ${text}</span>
    </label>`;
  return `
    <div data-diaper-picker>
      <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">¿Fue por?</label>
      <div class="grid grid-cols-2 gap-2 mt-2">
        ${option('wet', '💧', 'Pipí')}
        ${option('soiled', '💩', 'Popó')}
      </div>
    </div>`;
}

/** Lee la opción Pipí/Popó elegida en un modal. */
function _readDiaperSubtype(inputName) {
  return document.querySelector(`input[name="${inputName}"]:checked`)?.value || null;
}

/**
 * Muestra un mini-modal para que la maestra elija la hora del evento.
 * Retorna una Promise<{ time: string, subtype: string|null }|null>.
 */
function _promptEventTime(emoji, label, defaultTime, opts = {}) {
  return new Promise((resolve) => {
    const modalId = 'eventTimePromptModal';
    const askDiaper = opts.diaper === true || _isDiaperLabel(label);
    const content = `
      <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:320px;margin:0 auto">
        <div class="p-4" style="background:linear-gradient(135deg,#475569,#64748B)">
          <div class="flex items-center gap-3">
            <span class="text-2xl">${emoji || '⏰'}</span>
            <div>
              <h3 class="text-sm font-black text-white">${safeEscapeHTML(label)}</h3>
              <p class="text-xs font-bold text-white/80">¿A qué hora ocurrió?</p>
            </div>
          </div>
        </div>
        <div class="p-4 space-y-3">
          <p class="text-xs text-slate-500 font-medium">Si lo marcas tarde, ajusta la hora para que los padres lo vean en el momento correcto.</p>
          ${askDiaper ? _diaperPickerHTML('eventTimeDiaperSubtype') : ''}
          <input type="time" id="eventTimePromptInput" value="${defaultTime || _nowHHMM()}"
            class="w-full p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-slate-400">
          <div class="flex gap-2">
            <button id="eventTimePromptCancel" class="flex-1 py-3 rounded-xl font-black text-xs uppercase bg-slate-100 text-slate-500">Cancelar</button>
            <button id="eventTimePromptOk" class="flex-[2] py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#475569">Confirmar</button>
          </div>
        </div>
      </div>
    `;
    UI.Modal.open(modalId, content);
    // Si la maestra cierra tocando fuera, resolver como cancelado (evita promesa colgada)
    const overlay = document.getElementById(modalId);
    overlay?.addEventListener('click', (e) => { if (e.target === overlay) resolve(null); });
    setTimeout(() => {
      document.getElementById('eventTimePromptOk')?.addEventListener('click', () => {
        const val = document.getElementById('eventTimePromptInput')?.value || _nowHHMM();
        const subtype = askDiaper ? _readDiaperSubtype('eventTimeDiaperSubtype') : null;
        if (askDiaper && !subtype) { safeToast('Selecciona si fue por Pipí o Popó', 'warning'); return; }
        UI.Modal.close(modalId);
        resolve({ time: val, subtype });
      });
      document.getElementById('eventTimePromptCancel')?.addEventListener('click', () => {
        UI.Modal.close(modalId);
        resolve(null);
      });
    }, 50);
  });
}
function _timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}
function _minutesToTime(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
const REPEATABLE_EVENT_KEYS = new Set([
  'diaper', 'diaper_change', 'poop', 'pee', 'toilet', 'bath', 'bathroom',
  'poop_gr', 'milk', 'milk_gr', 'water', 'med', 'temp', 'health', 'incident',
  'handwash', 'toothbrush'
]);

function _isRepeatableEvent(key) {
  return REPEATABLE_EVENT_KEYS.has(String(key || ''));
}

function _isRepeatableLabel(label) {
  return /pa[nñ]al|ba[nñ]o|biber|leche|agua|medic|temperatura|lavado de manos|cepillado|pop[oó]|pip[ií]/i
    .test(String(label || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

/**
 * Deduce el tipo de evento real de una rutina del catálogo a partir de su
 * nombre. Sin esto, "Cambio de pañal" se guardaba como `activity` y no
 * aparecía en los contadores de higiene/pañales de maestra ni de padres.
 */
function _routineMetaFromLabel(label) {
  const s = String(label || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/cambio\s*(de\s*)?panal|panal/.test(s)) return { type: 'diaper_change' };
  if (/\bpopo\b/.test(s)) return { type: 'diaper', subtype: 'soiled' };
  if (/\bpipi\b/.test(s)) return { type: 'diaper', subtype: 'wet' };
  if (/\bbano\b/.test(s)) return { type: 'bath' };
  return { type: 'activity' };
}

function _isDuplicate(studentId, eventType) {
  const key = `${studentId}:${eventType}`;
  const last = _lastEvent[key];
  const windowMs = _isRepeatableEvent(eventType) ? 3000 : 15000;
  if (last && Date.now() - last < windowMs) return true;
  _lastEvent[key] = Date.now();
  return false;
}
function _calcProgress(log) {
  if (!log || !_isWithin12h(log.created_at)) return 0;
  let score = 0;
  if (log.mood) score++;
  if (log.food) score++;
  if (log.nap !== undefined && log.nap !== null) score++;
  const evTypes = new Set((log.infant_data || []).map(e => e.type));
  if (evTypes.has('milk')) score++;
  if (evTypes.has('diaper') || evTypes.has('bath') || evTypes.has('diaper_change')) score++;
  return Math.round((score / 5) * 100);
}
function _getDayOfWeek() { return new Date().getDay(); }
function _getNowMinutes() { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); }

function _loadScheduleConfig() {
  // Usar el horario base según el nivel del aula
  const levelDefaults = _getLevelDefaultSchedule();
  const defaults = levelDefaults.map(e => ({ ...e }));

  // Clave de storage por nivel para que cada aula mantenga sus ajustes independientes
  const classroom = AppState.get('classroom');
  const levelKey = SCHEDULE_STORAGE_KEY + ':' + (_getLevelCategory()) + ':' + (classroom?.id || '');

  try {
    const stored = localStorage.getItem(levelKey) || localStorage.getItem(SCHEDULE_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed._version === SCHEDULE_VERSION && Array.isArray(parsed.events) && parsed.events.length > 0) {
        const savedMap = new Map(parsed.events.map(e => [e.id, e]));
        const merged = defaults.map(def => savedMap.has(def.id) ? { ...def, ...savedMap.get(def.id) } : def);
        parsed.events.forEach(ev => {
          if (!levelDefaults.some(d => d.id === ev.id) && !merged.some(m => m.id === ev.id)) merged.push(ev);
        });
        _scheduleConfig = merged;
        _saveScheduleConfig();
        return _scheduleConfig;
      }
    }
  } catch {}
  _scheduleConfig = defaults;
  _saveScheduleConfig();
  return _scheduleConfig;
}
function _saveScheduleConfig() {
  const classroom = AppState.get('classroom');
  const levelKey = SCHEDULE_STORAGE_KEY + ':' + (_getLevelCategory()) + ':' + (classroom?.id || '');
  try {
    localStorage.setItem(levelKey, JSON.stringify({ _version: SCHEDULE_VERSION, events: _scheduleConfig }));
  } catch {}
  _syncScheduleToDb();
}

// ────────────────────────────────────────────────────────────────
// SINCROMACIÓN A LA BD — la cronología del día se persiste en
// classroom_daily_schedule para que el panel de padres la muestre en tiempo
// real (el plan que ve la maestra es el mismo que ven los padres).
// ────────────────────────────────────────────────────────────────
let _scheduleSyncTimer = null;

function _syncScheduleToDb() {
  const classroom = AppState.get('classroom');
  if (!classroom?.id) return;
  if (_scheduleSyncTimer) clearTimeout(_scheduleSyncTimer);
  _scheduleSyncTimer = setTimeout(async () => {
    _scheduleSyncTimer = null;
    try {
      const events = _getSchedule();
      const { error } = await supabase
        .from('classroom_daily_schedule')
        .upsert(
          { classroom_id: classroom.id, schedule_date: _today(), events },
          { onConflict: 'classroom_id,schedule_date' }
        );
      if (error) console.warn('[schedule] sync error:', error.message);
    } catch {}
  }, 500);
}

function _getScheduleConfig() {
  if (!_scheduleConfig) _loadScheduleConfig();
  return _scheduleConfig;
}

/**
 * Cronología V8: si la BD tiene bloques para el aula (classroom_schedule_blocks),
 * los usa como fuente para sembrar el schedule por primera vez. Después de
 * sembrar (flag en localStorage) las ediciones locales de la maestra se
 * conservan. Si la BD no tiene bloques o falla, no toca nada (fallback a
 * DEFAULT_SCHEDULE / config previa).
 */
async function _seedScheduleFromCatalog(classroomId) {
  if (!classroomId) return;
  try {
    if (localStorage.getItem(SCHEDULE_DB_SEED_KEY)) return;
    const blocks = await RoutineCatalog.getScheduleBlocks(classroomId);
    if (!blocks || blocks.length === 0) return;

    const byLabel = new Map(blocks.map(b => [b.label, b]));
    const levelBase = _getLevelDefaultSchedule();
    const rebuilt = levelBase.map(base => {
      const db = byLabel.get(base.label);
      if (!db) return { ...base, sort_order: base.sort_order ?? 100 };
      return {
        ...base,
        startTime: String(db.start_time).slice(0, 5),
        duration: db.duration_min,
        emoji: db.emoji,
        color: db.color,
        days: db.days,
        active: db.is_active,
        sort_order: db.sort_order
      };
    });

    blocks.forEach(db => {
      if (!levelBase.some(b => b.label === db.label)) {
        rebuilt.push({
          id: 'block-' + db.id,
          emoji: db.emoji,
          label: db.label,
          color: db.color,
          startTime: String(db.start_time).slice(0, 5),
          duration: db.duration_min,
          type: 'colectivo',
          auto: false,
          needsConfirm: false,
          visibleParents: true,
          visibleDirector: true,
          days: db.days,
          active: db.is_active,
          sort_order: db.sort_order
        });
      }
    });

    rebuilt.sort((a, z) => a.sort_order - z.sort_order);
    _scheduleConfig = rebuilt;
    _saveScheduleConfig();
    localStorage.setItem(SCHEDULE_DB_SEED_KEY, '1');
  } catch {}
}

function _getSchedule() {
  const levelBase = _getLevelDefaultSchedule();
  if (!_scheduleConfig || _scheduleConfig.length === 0) {
    _scheduleConfig = levelBase.map(e => ({ ...e }));
    _saveScheduleConfig();
  }
  const omitted = _getDailyOmittedEvents();
  let filtered = _scheduleConfig.filter(e => e.active && e.days.includes(_getDayOfWeek()) && !omitted.includes(e.id));
  if (filtered.length === 0 && !omitted.length) {
    _scheduleConfig = levelBase.map(e => ({ ...e }));
    _saveScheduleConfig();
    filtered = _scheduleConfig.filter(e => e.active && e.days.includes(_getDayOfWeek()) && !omitted.includes(e.id));
  }
  return filtered;
}

function _getEventStatus(event, nowMinutes) {
  if (!event || !event.startTime) return 'pending';
  const startMin = _timeToMinutes(event.startTime);
  const endMin = startMin + (event.duration || 30);

  if (nowMinutes < startMin) return 'pending';
  if (nowMinutes >= startMin && nowMinutes < endMin) return 'in_progress';
  return 'completed';
}

function _getEventProgress(event, students, logsMap) {
  if (!students || students.length === 0) return { done: 0, total: 0, pct: 0 };
  const gid = event.groupEventId;
  if (!gid) return { done: 0, total: students.length, pct: 0 };
  const GROUP_MAP = {
    breakfast: { field: 'food', key: 'breakfast' }, lunch: { field: 'food', key: 'lunch' }, snack: { field: 'food', key: 'snack' },
    handwash: { field: '_group', type: 'handwash' }, toothbrush: { field: '_group', type: 'toothbrush' },
    activity: { field: '_group', type: 'activity' }, playground: { field: '_group', type: 'playground' },
    sleep_start: { field: '_sleep', type: 'sleep' }, sleep_end: { field: '_sleep_end', type: 'sleep' },
    bathroom: { field: '_group', type: 'bath' }, poop_gr: { field: '_group', type: 'diaper' }, milk_gr: { field: '_group', type: 'milk' },
    diaper_change: { field: '_group', type: 'diaper_change' }
  };
  const mapping = GROUP_MAP[gid];
  if (!mapping) return { done: 0, total: students.length, pct: 0, occurrences: 0 };
  let done = 0;
  let occurrences = 0;
  const markedStudents = [];
  for (const s of students) {
    const log = logsMap[s.id];
    if (!log || !_isWithin12h(log.created_at)) continue;
    let counted = false;
    if (mapping.field === 'food') {
      try { const foodObj = JSON.parse(log.food || '{}'); if (foodObj[mapping.key]) { counted = true; done++; occurrences++; } } catch {}
    } else if (mapping.field === '_group') {
      const matches = (log.infant_data || []).filter(e => e.type === mapping.type);
      if (matches.length) { counted = true; done++; occurrences += matches.length; }
    } else if (mapping.field === '_sleep') {
      const matches = _sleepIntervals(log);
      if (matches.length) { counted = true; done++; occurrences += matches.length; }
    } else if (mapping.field === '_sleep_end') {
      const matches = _sleepIntervals(log).filter(iv => !iv.open);
      if (matches.length) { counted = true; done++; occurrences += matches.length; }
    }
    if (counted) markedStudents.push(s.name);
  }
  return { done, total: students.length, pct: Math.round((done / students.length) * 100), markedStudents, occurrences };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// LEVEL 2 — ACCIONES COLECTIVAS DEL AULA
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function _renderCollectiveActions(schedule, students, logsMap, nowMinutes) {
  const fullConfig = _getScheduleConfig() || [];
  const levelQuick = _getLevelCollectiveQuick();
  const allCollective = [
    ...fullConfig.filter(e => e.groupEventId && e.active),
    ...levelQuick.filter(qe => !fullConfig.some(e => e.groupEventId === qe.groupEventId))
  ];
  const unique = [];
  const seen = new Set();
  allCollective.forEach(e => { if (!seen.has(e.groupEventId)) { seen.add(e.groupEventId); unique.push(e); } });

  return `
    <div class="routine-card">
      <div class="routine-card-head">
        <span class="routine-card-icon" style="background:#fff7ed;color:#FF8A00">🎯</span>
        <div>
          <div class="routine-card-title">Acciones del Aula</div>
          <div class="routine-card-sub">Toca para registrar ${students.length > 0 ? `· ${students.length} alumnos` : ''}</div>
        </div>
      </div>
      <div class="routine-card-body">
      <style>
        .ra-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(90px,1fr));gap:8px}
        .ra-btn{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 6px;border-radius:16px;border:2px solid #f1f5f9;background:white;cursor:pointer;transition:all .15s;touch-action:manipulation;position:relative;overflow:hidden}
        .ra-btn:active{transform:scale(.93);background:#f8fafc}
        .ra-btn.done{border-color:#bbf7d0;background:#f0fdf4}
        .ra-btn.active{border-color:var(--ev-color,#FF8A00);background:color-mix(in srgb,var(--ev-color,#FF8A00) 6%,white)}
        .ra-btn.active::before{content:'';position:absolute;top:0;left:0;right:0;height:3px;background:var(--ev-color,#FF8A00);border-radius:0 0 4px 4px}
        .ra-emoji{font-size:1.6rem;line-height:1}
        .ra-label{font-size:.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.03em;color:#64748b;text-align:center;line-height:1.2}
        .ra-btn.done .ra-label{color:#16a34a}
        .ra-btn.active .ra-label{color:var(--ev-color,#FF8A00)}
        .ra-count{font-size:.5rem;font-weight:800;color:#94a3b8;margin-top:1px}
        .ra-btn.done .ra-count{color:#22c55e}
        .ra-check{font-size:.7rem;font-weight:900;color:#22c55e}
        .ra-occ{font-size:.45rem;font-weight:900;color:#0B63C7;background:#eff6ff;border-radius:99px;padding:1px 5px;letter-spacing:.02em}
      </style>
      <div class="ra-grid">
        ${unique.map(ev => {
          const status = ev.startTime ? _getEventStatus(ev, nowMinutes) : null;
          const progress = ev.groupEventId ? _getEventProgress(ev, students, logsMap) : null;
          const isDone = status === 'completed';
          const isActive = status === 'in_progress';
          const evColor = ev.color || '#94A3B8';
          const isRepeatable = _isRepeatableLabel(ev.label);
          return `
            <div class="ra-btn ${isDone ? 'done' : isActive ? 'active' : ''}"
              style="--ev-color:${ev.color}" onclick="App.routineQuickGroup('${ev.groupEventId}')">
              <span class="ra-emoji">${ev.emoji}</span>
              <span class="ra-label" style="${isActive ? 'color:' + evColor : ''}">${safeEscapeHTML(ev.label)}</span>
              ${progress && progress.total > 0 ? `<span class="ra-count">${progress.done}/${progress.total}${isRepeatable && progress.occurrences > progress.done ? ` · ${progress.occurrences} reg.` : ''}</span>` : ''}
              ${isDone && !isRepeatable ? '<span class="ra-check">✓</span>' : ''}
              ${isRepeatable ? '<span class="ra-occ">🔁</span>' : ''}
            </div>
          `;
        }).join('')}
      </div>
      </div>
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// ACCIONES DEL AULA — eventos fijos de la administración + catálogo amplio
// visible con buscador y carrusel por categorías (las 10 reglas son internas).
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

// Eventos fijos diarios/frecuentes definidos por la administración.
const FIXED_DAILY_EVENTS = [
  { id: 'welcome',     emoji: '🖐️', label: 'Bienvenida',      color: '#F59E0B' },
  { id: 'handwash',    emoji: '🧼', label: 'Lavado de manos', color: '#0EA5E9' },
  { id: 'breakfast',   emoji: '🍞', label: 'Desayuno',        color: '#FF8A00' },
  { id: 'milk_gr',     emoji: '🥛', label: 'Leche',           color: '#0B63C7' },
  { id: 'playground',  emoji: '🌳', label: 'Patio',           color: '#16A34A' },
  { id: 'snack',       emoji: '🍎', label: 'Refrigerio',      color: '#28B54D' },
  { id: 'departure',   emoji: '👋', label: 'Salida',          color: '#64748B' },
  { id: 'lunch',       emoji: '🍽️', label: 'Almuerzo',       color: '#F97316' },
  { id: 'toothbrush',  emoji: '🪥', label: 'Cepillado',       color: '#06B6D4' },
  { id: 'sleep_start', emoji: '😴', label: 'Duerme',          color: '#7C3AED' },
  { id: 'sleep_end',   emoji: '😊', label: 'Despertó',        color: '#FFD43B' },
  { id: 'es_colorear', routineId: 'es_colorear', emoji: '🖍️', label: 'Colorear', color: '#EC4899' },
  { id: 'es_pintar',   routineId: 'es_pintar',   emoji: '🎨', label: 'Pintar',   color: '#EC4899' },
  { id: 'es_correr',   routineId: 'es_correr',   emoji: '🏃', label: 'Correr',   color: '#16A34A' }
];

let _aaQuery = '';
let _aaIndex = 0;
let _aaBound = false;
let _studentFilter = 'all';
let _studentQuery = '';

const STUDENT_FILTERS = [
  { id: 'all', label: 'Todos', icon: '👥' },
  { id: 'pending', label: 'Pendientes', icon: '⏳' },
  { id: 'sleep', label: 'Durmiendo', icon: '😴' },
  { id: 'alert', label: 'Alertas', icon: '🔔' }
];

const _WH_CAT_COLORS = {
  'Estancia':       '#14B8A6',
  'Higiene':        '#0EA5E9',
  'Alimentación':   '#FF8A00',
  'Actividades':    '#7C3AED',
  'Juego':          '#F59E0B',
  'Motricidad':     '#16A34A',
  'Descanso':       '#6366F1',
  'Social':         '#EF4444',
  'Exterior':       '#22C55E',
  'Arte y música':  '#EC4899',
  'Lenguaje':       '#0B63C7',
  'Transiciones':   '#64748B'
};

function _aaChip(r, color) {
  return `
    <button type="button" class="aa-btn" onclick="App.markWholeClassRoutine('${r.id}')">
      <span class="aa-btn-emoji">${r.emoji}</span>
      <span class="aa-btn-label">${safeEscapeHTML(r.label)}</span>
      <span class="aa-btn-cat" style="color:${color || '#94a3b8'}">${safeEscapeHTML(r.cat)}</span>
    </button>`;
}

function _aaSlidesHTML(query) {
  const q = (query || '').trim().toLowerCase();

  function fixedChip(f) {
    const onclick = f.routineId
      ? `App.markWholeClassRoutine('${f.routineId}')`
      : `App.routineQuickGroup('${f.id}')`;
    return `
      <button type="button" class="aa-btn aa-fixedchip" onclick="${onclick}">
        <span class="aa-btn-emoji">${f.emoji}</span>
        <span class="aa-btn-label" style="color:#78350f">${safeEscapeHTML(f.label)}</span>
        <span class="aa-btn-cat" style="color:#d97706">fijo</span>
      </button>`;
  }

  // BUSCADOR ACTIVO — filtra por nombre del evento o por su categoría
  if (q) {
    const fixedMatches = FIXED_DAILY_EVENTS.filter(f => f.label.toLowerCase().includes(q));
    const matches = _getWholeClassRoutines().filter(r =>
      r.label.toLowerCase().includes(q) || r.cat.toLowerCase().includes(q)
    );
    const total = fixedMatches.length + matches.length;
    if (total === 0) {
      return `<div class="aa-slide"><div class="aa-empty">Sin resultados para “${safeEscapeHTML(query.trim())}”</div></div>`;
    }
    const grouped = [...new Set(matches.map(r => r.cat))];
    return `
      <div class="aa-slide">
        <div class="aa-cathead">
          <span class="aa-cattitle">🔍 Resultados</span>
          <span class="aa-count">${total}</span>
        </div>
        ${fixedMatches.length ? `
          <div class="aa-subcat">⭐ Fijos del día</div>
          <div class="aa-grid">${fixedMatches.map(fixedChip).join('')}</div>` : ''}
        ${grouped.map(cat => {
          const c = _WH_CAT_COLORS[cat] || '#64748B';
          return `
            <div class="aa-subcat">${safeEscapeHTML(cat)}</div>
            <div class="aa-grid">
              ${matches.filter(r => r.cat === cat).map(r => _aaChip(r, c)).join('')}
            </div>`;
        }).join('')}
      </div>`;
  }

  // PORTADA (solo los eventos fijos) + una diapositiva por categoría con TODOS sus eventos del nivel
  const _levelRoutines = _getWholeClassRoutines();
  const cats = [...new Set(_levelRoutines.map(r => r.cat))];
  return `
    <div class="aa-slide">
      <div class="aa-cathead">
        <span class="aa-catdot" style="background:#f59e0b"></span>
        <span class="aa-cattitle">📋 Fijos del día</span>
        <span class="aa-count">${FIXED_DAILY_EVENTS.length}</span>
      </div>
      <div class="aa-grid">
        ${FIXED_DAILY_EVENTS.map(fixedChip).join('')}
      </div>
      <div class="aa-hint">Usa las flechas ‹ › para ver las rutinas por categoría</div>
    </div>
    ${cats.map(cat => {
      const items = _levelRoutines.filter(r => r.cat === cat);
      const color = _WH_CAT_COLORS[cat] || '#64748B';
      return `
        <div class="aa-slide">
          <div class="aa-cathead">
            <span class="aa-catdot" style="background:${color}"></span>
            <span class="aa-cattitle">${safeEscapeHTML(cat)}</span>
            <span class="aa-count">${items.length}</span>
          </div>
          <div class="aa-grid">
            ${items.map(r => _aaChip(r, color)).join('')}
          </div>
        </div>`;
    }).join('')}`;
}

export function aaNav(dir) {
  const wrap = document.getElementById('aaCatWrap');
  if (!wrap) return;
  wrap.scrollBy({ left: dir * wrap.clientWidth, behavior: 'smooth' });
}

export function aaSearch(value) {
  _aaQuery = (value || '').trim();
  _renderAACatWrap();
  const clear = document.getElementById('aaClear');
  if (clear) clear.style.display = _aaQuery ? 'flex' : 'none';
}

function _renderAACatWrap() {
  const wrap = document.getElementById('aaCatWrap');
  if (!wrap) return;
  wrap.innerHTML = _aaSlidesHTML(_aaQuery);
  wrap.scrollLeft = 0;
  _aaIndex = 0;
  _bindAAScroll();
  _syncAADots();
}

function _bindAAScroll() {
  if (_aaBound) return;
  _aaBound = true;
  document.addEventListener('scroll', (e) => {
    if (e.target && e.target.id === 'aaCatWrap') _syncAADots();
  }, { passive: true });
}

function _syncAADots() {
  const wrap = document.getElementById('aaCatWrap');
  const dots = document.getElementById('aaDots');
  if (!wrap || !dots) return;
  const count = wrap.children.length;
  const idx = Math.max(0, Math.min(count - 1, Math.round(wrap.scrollLeft / Math.max(wrap.clientWidth, 1))));
  _aaIndex = idx;
  dots.innerHTML = Array.from({ length: count }, (_, i) =>
    `<span class="aa-dot ${i === idx ? 'on' : ''}"></span>`
  ).join('');
}

function _renderAccionesAula() {
  return `
    <div class="routine-card">
      <div class="routine-card-head">
        <span class="routine-card-icon" style="background:#fff7ed;color:#FF8A00">🎯</span>
        <div>
          <div class="routine-card-title">Acciones del Aula</div>
          <div class="routine-card-sub">Portada: fijos del día · flechas ‹ › para ${WHOLE_CLASS_ROUTINES.length} rutinas por categoría</div>
        </div>
      </div>
      <div class="routine-card-body">
        <style>
          .aa-fixedchip{border-color:#fde68a;background:#fffbeb}
          .aa-fixedchip .aa-btn-label{font-size:.55rem}
          .aa-hint{margin-top:11px;padding:8px 10px;border-radius:12px;background:#f8fafc;color:#94a3b8;font-size:.6rem;font-weight:800;text-align:center}
          .aa-search{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:14px;border:2px solid #e2e8f0;background:#fff;margin-bottom:12px}
          .aa-search input{flex:1;border:none;outline:none;font-size:.75rem;font-weight:700;color:#334155;background:transparent;min-width:0}
          .aa-search input::placeholder{color:#94a3b8}
          .aa-clear{width:24px;height:24px;border-radius:9px;border:none;background:#fee2e2;color:#dc2626;font-size:11px;font-weight:900;display:none;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
          .aa-cat{display:flex;align-items:center;gap:8px}
          .aa-nav{width:30px;height:34px;border-radius:12px;border:2px solid #e2e8f0;background:#fff;color:#2563eb;font-size:14px;font-weight:900;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:all .15s;line-height:1}
          .aa-nav:active{transform:scale(.92)}
          .aa-wrap{flex:1;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;border-radius:14px;touch-action:pan-x;-webkit-overflow-scrolling:touch}
          .aa-wrap::-webkit-scrollbar{display:none}
          .aa-slide{flex:0 0 100%;min-width:100%;scroll-snap-align:start}
          .aa-cathead{display:flex;align-items:center;gap:8px;margin:2px 0 8px}
          .aa-catdot{width:10px;height:10px;border-radius:5px;flex-shrink:0}
          .aa-cattitle{font-size:.6rem;font-weight:900;color:#334155;text-transform:uppercase;letter-spacing:.05em}
          .aa-count{margin-left:auto;font-size:.55rem;font-weight:800;color:#94a3b8;background:#f8fafc;padding:2px 8px;border-radius:99px}
          .aa-subcat{font-size:.55rem;font-weight:800;color:#94a3b8;margin:8px 0 5px}
          .aa-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:7px}
          .aa-btn{display:flex;flex-direction:column;align-items:center;gap:3px;padding:9px 3px;border-radius:14px;border:2px solid #f1f5f9;background:#fff;cursor:pointer;transition:all .15s;touch-action:manipulation}
          .aa-btn:active{transform:scale(.93);background:#eff6ff}
          .aa-btn-emoji{font-size:1.3rem;line-height:1}
          .aa-btn-label{font-size:.52rem;font-weight:900;color:#475569;text-align:center;line-height:1.15;text-transform:uppercase}
          .aa-btn-cat{font-size:.48rem;font-weight:800;color:#94a3b8;margin-top:-1px}
          .aa-dots{display:flex;justify-content:center;gap:5px;margin-top:11px}
          .aa-dot{width:7px;height:7px;border-radius:99px;background:#e2e8f0;flex-shrink:0;transition:all .2s}
          .aa-dot.on{background:#2563eb;width:18px}
          .aa-empty{text-align:center;padding:26px 10px;color:#94a3b8;font-size:.7rem;font-weight:800}
        </style>

        <!-- BUSCADOR DE EVENTOS (nombre o categoría) -->
        <div class="aa-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2.4" style="flex-shrink:0"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
          <input id="aaSearch" placeholder="Buscar rutina por nombre o categoría..." value="${safeEscapeHTML(_aaQuery)}" oninput="App.aaSearch(this.value)">
          <button type="button" id="aaClear" class="aa-clear" onclick="document.getElementById('aaSearch').value='';App.aaSearch('')" style="${_aaQuery ? 'display:flex' : ''}">✕</button>
        </div>

        <!-- CARRUSEL: portada (fijos) + categorías -->
        <div class="aa-cat">
          <button type="button" class="aa-nav" onclick="App.aaNav(-1)" aria-label="Anterior">‹</button>
          <div class="aa-wrap" id="aaCatWrap">${_aaSlidesHTML(_aaQuery)}</div>
          <button type="button" class="aa-nav" onclick="App.aaNav(1)" aria-label="Siguiente">›</button>
        </div>
        <div class="aa-dots" id="aaDots"></div>
      </div>
    </div>
  `;
}

function _renderAttendanceBanner(hasAttendance) {
  if (hasAttendance) return '';
  return `
    <button onclick="App.goToAttendance()" class="w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left active:scale-[.98]" style="background:#fffbeb;border:2px solid #fcd34d">
      <div class="flex items-center gap-3">
        <span class="text-2xl">📋</span>
        <div>
          <div class="text-sm font-black" style="color:#92400e">Aún no se tomó asistencia hoy</div>
          <div class="text-xs" style="color:#b45309">La rutina no marca a nadie hasta pasar lista</div>
        </div>
      </div>
      <span class="text-[10px] font-black text-white px-3 py-1.5 rounded-full" style="background:#f59e0b">Pasar lista</span>
    </button>
  `;
}

function _timeRange(ev) {
  if (!ev?.startTime) return '';
  const start = _timeToMinutes(ev.startTime);
  const end = _minutesToTime(start + (ev.duration || 30));
  return `${_fmtTimeShort(ev.startTime)} – ${_fmtTimeShort(end)}`;
}

function _renderSmartDay(schedule, students, logsMap, nowMinutes) {
  const timed = schedule.filter(e => e.startTime).map(ev => {
    const start = _timeToMinutes(ev.startTime);
    const end = start + (ev.duration || 30);
    return { ev, start, end, status: _getEventStatus(ev, nowMinutes), progress: _getEventProgress(ev, students, logsMap) };
  }).sort((a, b) => a.start - b.start);

  if (!timed.length) {
    return `
      <div class="routine-card smart-day">
        <div class="smart-main">
          <div class="smart-ico">🗓️</div>
          <div class="smart-copy">
            <div class="smart-kicker">Rutina del día</div>
            <div class="smart-title">Sin bloques de horario configurados</div>
            <div class="smart-sub">Agrega actividades para que el panel te guíe automáticamente.</div>
          </div>
          <button class="smart-cta" onclick="App.openScheduleConfig()">Configurar</button>
        </div>
      </div>`;
  }

  const current = timed.filter(t => t.status === 'in_progress').sort((a, b) => a.start - b.start)[0];
  const next = timed.find(t => t.start > nowMinutes);
  const focus = current || next;
  const overdue = timed.filter(t =>
    t.end < nowMinutes && nowMinutes - t.end <= 120 && t.ev.groupEventId && t.progress.total > 0 &&
    t.progress.done < t.progress.total && !_isRepeatableLabel(t.ev.label)
  ).slice(-2).reverse();

  if (!focus) {
    const done = timed.filter(t => t.progress.total > 0 && t.progress.done >= t.progress.total).length;
    return `
      <div class="routine-card smart-day is-done">
        <div class="smart-main">
          <div class="smart-ico">📋</div>
          <div class="smart-copy">
            <div class="smart-kicker">Rutina del día</div>
            <div class="smart-title">Actividades del horario completadas</div>
            <div class="smart-sub">${done} bloque(s) marcados. Puedes seguir registrando eventos individuales.</div>
          </div>
        </div>
      </div>`;
  }

  const pct = focus.progress.total > 0 ? Math.round((focus.progress.done / focus.progress.total) * 100) : 0;
  const minsUntil = focus.start - nowMinutes;
  const isCurrent = !!current;
  const canQuick = !!focus.ev.groupEventId;
  const statusTxt = isCurrent
    ? `En curso · ${_timeRange(focus.ev)}`
    : minsUntil <= 1 ? 'Comienza ahora' : `Comienza en ${minsUntil} min`;

  return `
    <div class="routine-card smart-day${isCurrent ? ' is-now' : ''}" style="--smart:${focus.ev.color || '#0B63C7'}">
      <div class="smart-main">
        <div class="smart-ico">${focus.ev.emoji || '⏰'}</div>
        <div class="smart-copy">
          <div class="smart-kicker">${isCurrent ? 'Ahora en el aula' : 'Siguiente actividad'} · ${safeEscapeHTML(statusTxt)}</div>
          <div class="smart-title">${safeEscapeHTML(focus.ev.label)}</div>
          <div class="smart-sub">${focus.ev.groupEventId ? `${focus.progress.done}/${focus.progress.total} alumnos marcados` : _timeRange(focus.ev)}</div>
        </div>
        ${canQuick ? `<button class="smart-cta" onclick="App.routineQuickGroup('${focus.ev.groupEventId}')">Marcar</button>` : ''}
      </div>
      ${focus.progress.total > 0 ? `
        <div class="smart-bar"><span style="width:${pct}%"></span></div>` : ''}
      ${next && next !== focus ? `
        <div class="smart-next">⏭️ Después: <b>${safeEscapeHTML(next.ev.label)}</b> · ${_fmtTimeShort(next.ev.startTime)}</div>` : ''}
      ${overdue.length ? `
        <div class="smart-sugg">
          <span class="smart-sugg-label">Sugerencias</span>
          ${overdue.map(t => `
            <button class="smart-sugg-chip" onclick="App.routineQuickGroup('${t.ev.groupEventId}')">
              ${t.ev.emoji} ${safeEscapeHTML(t.ev.label)}
              <b>${t.progress.total - t.progress.done} pend.</b>
            </button>`).join('')}
        </div>` : ''}
    </div>`;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// LEVEL 3 — TARJETAS DE LOS ALUMNOS
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function _scheduleExitTime(schedule) {
  const m = String(schedule || '').match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  return m ? `${String(m[3]).padStart(2, '0')}:${m[4]}` : '';
}

function _lastLogEvent(log) {
  const evs = (log?.infant_data || []).slice().sort((a, b) =>
    new Date(b.created_at || b.start_time || 0) - new Date(a.created_at || a.start_time || 0)
  );
  return evs[0] || null;
}

function _studentMatches(s, log) {
  const q = _studentQuery.trim().toLowerCase();
  if (q && !String(s.name || '').toLowerCase().includes(q)) return false;
  const prog = _calcProgress(log);
  const sleeping = !!_sleepMap[s.id];
  const alert = (log?.infant_data || []).some(e => ['med', 'incident', 'health'].includes(e.type));
  if (_studentFilter === 'pending') return prog < 50;
  if (_studentFilter === 'sleep') return sleeping;
  if (_studentFilter === 'alert') return alert;
  return true;
}

function _studentCardMini(s, log) {
  const prog = _calcProgress(log);
  const sleeping = !!_sleepMap[s.id];
  const evs = log?.infant_data || [];
  const hasMed = evs.some(e => e.type === 'med');
  const hasAlert = evs.some(e => ['med', 'incident', 'health'].includes(e.type));
  const lastEv = _lastLogEvent(log);
  const exitT = _scheduleExitTime(s.schedule);

  let borderStyle = '';
  if (hasAlert) borderStyle = 'border-color:#fca5a5';
  else if (sleeping) borderStyle = 'border-color:#c4b5fd';
  else if (prog >= 80) borderStyle = 'border-color:#86efac';

  const moodObj = MOOD_OPTIONS.find(m => m.val === log?.mood);
  const moodEmoji = moodObj ? moodObj.emoji : '😐';
  let foodIcons = '';
  if (log?.food) {
    try {
      const foodObj = JSON.parse(log.food);
      if (foodObj.breakfast) foodIcons += '🍞';
      if (foodObj.lunch) foodIcons += '🍽️';
      if (foodObj.snack) foodIcons += '🍎';
    } catch {}
  }
  const napIcon = log?.nap ? '😴' : '';
  const sleepIvs = _sleepIntervals(log);
  const sleepMins = sleepIvs.reduce((sum, iv) => sum + iv.minutes, 0);
  const sleepOpen = sleepIvs.some(iv => iv.open);
  const diaperCount = evs.filter(e => ['diaper', 'bath', 'diaper_change'].includes(e.type)).length;
  const milkCount = evs.filter(e => e.type === 'milk').length;
  const lastTxt = lastEv
    ? `${_timelineEmoji(lastEv)} ${lastEv.created_at || lastEv.start_time ? _fmtTimeShort(_nowHHMM(new Date(lastEv.created_at || lastEv.start_time))) : ''}`
    : 'Sin eventos';

  return `
    <div class="sc-card${_studentMatches(s, log) ? '' : ' is-hidden'}"
      style="${borderStyle}"
      data-sid="${encodeURIComponent(s.id)}"
      data-name="${safeEscapeHTML(String(s.name || '').toLowerCase())}"
      data-pending="${prog < 50 ? '1' : '0'}"
      data-sleep="${sleeping ? '1' : '0'}"
      data-alert="${hasAlert ? '1' : '0'}"
      data-exit="${exitT || ''}"
      onclick="App.openStudentRoutine(this.dataset.sid)">
      ${sleeping ? '<div class="sc-badge sc-badge-sleep">😴</div>' : ''}
      ${hasAlert ? '<div class="sc-badge sc-badge-med">' + (hasMed ? '💊' : '⚠️') + '</div>' : ''}
      <div class="sc-avatar">
        ${s.avatar_url ? `<img src="${safeUrl(s.avatar_url)}" class="w-full h-full object-cover rounded-xl">` : `<span>${safeEscapeHTML((s.name || '?').charAt(0))}</span>`}
      </div>
      <div class="sc-name">${safeEscapeHTML((s.name || '').split(' ')[0])}</div>
      <div class="sc-last">${lastTxt}</div>
      ${sleepIvs.length ? `<div class="sc-sleep">😴 ${sleepOpen ? 'Ahora · ' : ''}${_fmtDuration(sleepMins)}</div>` : ''}
      <div class="sc-icons">${moodEmoji}${foodIcons || ''}${napIcon}${diaperCount > 0 ? '💩' + diaperCount : ''}${milkCount > 1 ? '🍼' + milkCount : ''}</div>
      <div class="sc-exit">${exitT ? '🚪 ' + _fmtTimeShort(exitT) : ''}</div>
      <div class="sc-prog"><div class="sc-prog-fill" style="width:${prog}%;background:${prog >= 80 ? '#28B54D' : prog >= 50 ? '#FF8A00' : '#94A3B8'}"></div></div>
    </div>
  `;
}

function _renderStudentCards(students, logsMap) {
  const total = students.length;
  const visible = students.filter(s => _studentMatches(s, logsMap[s.id])).length;
  return `
    <div class="routine-card">
      <div class="routine-card-head">
        <span class="routine-card-icon" style="background:#eff6ff;color:#0B63C7">🧑‍🎓</span>
        <div class="flex-1">
          <div class="routine-card-title">Reportes Individuales</div>
          <div class="routine-card-sub">${total} alumno(s) hoy · toca una tarjeta para registrar</div>
        </div>
        <button onclick="App.openBulkRoutineModal()" class="text-[10px] font-black text-blue-600 uppercase tracking-wide px-2 py-1 rounded-lg hover:bg-blue-50 transition-all">Reporte masivo</button>
      </div>
      <div class="routine-card-body">
      <style>
        .sc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}
        .sc-card{border-radius:16px;padding:10px 6px;border:2px solid #e2e8f0;background:white;cursor:pointer;touch-action:manipulation;transition:all .15s;display:flex;flex-direction:column;align-items:center;text-align:center;gap:3px;position:relative;min-height:120px}
        .sc-card:active{transform:scale(.94);box-shadow:0 4px 16px rgba(0,0,0,.08)}
        .sc-card.is-hidden{display:none}
        .sc-badge{position:absolute;top:4px;font-size:.5rem;border-radius:6px;padding:1px 5px;font-weight:900;z-index:2}
        .sc-badge-sleep{left:4px;background:#ede9fe;color:#7c3aed}
        .sc-badge-med{right:4px;background:#fecdd3;color:#ef4444}
        .sc-avatar{width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#fff7ed,#ffedd5);overflow:hidden;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:.8rem;color:#FF8A00;border:2px solid white;box-shadow:0 2px 8px rgba(0,0,0,.06);flex-shrink:0}
        .sc-name{font-size:.6rem;font-weight:900;color:#1e293b;line-height:1.1;max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .sc-last{font-size:.48rem;font-weight:800;color:#94a3b8;line-height:1.1;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .sc-sleep{font-size:.48rem;font-weight:900;color:#7c3aed;background:#f5f3ff;border-radius:99px;padding:1px 7px;max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .sc-icons{font-size:.72rem;line-height:1;letter-spacing:.5px}
        .sc-exit{font-size:.48rem;font-weight:800;color:#64748b;background:#f8fafc;border-radius:99px;padding:1px 6px}
        .sc-prog{height:3px;border-radius:2px;background:#f1f5f9;overflow:hidden;width:100%;margin-top:1px}
        .sc-prog-fill{height:100%;border-radius:2px;transition:width .5s}
        .sc-tools{display:flex;flex-direction:column;gap:8px;margin-bottom:11px}
        .sc-search{display:flex;align-items:center;gap:7px;padding:8px 11px;border-radius:13px;border:2px solid #e2e8f0;background:#f8fafc}
        .sc-search input{flex:1;border:0;outline:0;background:transparent;font-size:.72rem;font-weight:700;color:#334155;min-width:0}
        .sc-filters{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:1px}
        .sc-filters::-webkit-scrollbar{display:none}
        .sc-filter{border:1.5px solid #e2e8f0;background:#fff;color:#64748b;border-radius:99px;padding:6px 10px;font-size:.55rem;font-weight:900;white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
        .sc-filter.on{background:#0B63C7;border-color:#0B63C7;color:#fff}
        .sc-empty{display:none;text-align:center;padding:18px 10px;color:#94a3b8;font-size:.68rem;font-weight:800}
        .sc-empty.on{display:block}
      </style>
      <div class="sc-tools">
        <div class="sc-search">
          <span>🔍</span>
          <input id="routineStudentSearch" placeholder="Buscar alumno..." value="${safeEscapeHTML(_studentQuery)}" oninput="App.filterRoutineStudents(this.value)">
        </div>
        <div class="sc-filters" id="routineStudentFilters">
          ${STUDENT_FILTERS.map(f => `
            <button type="button" class="sc-filter${_studentFilter === f.id ? ' on' : ''}" data-rfilter="${f.id}" onclick="App.setRoutineFilter('${f.id}')">
              <span>${f.icon}</span> ${f.label}
            </button>`).join('')}
        </div>
      </div>
      <div class="sc-grid" id="routineStudentsGrid">
        ${students.map(s => _studentCardMini(s, logsMap[s.id])).join('')}
      </div>
      <div class="sc-empty${visible === 0 ? ' on' : ''}" id="routineStudentsEmpty">No hay alumnos que coincidan con el filtro.</div>
      </div>
    </div>
  `;
}

function _applyStudentFilter() {
  const grid = document.getElementById('routineStudentsGrid');
  if (!grid) return;
  let visible = 0;
  grid.querySelectorAll('.sc-card').forEach(card => {
    const name = card.dataset.name || '';
    const matchName = !_studentQuery || name.includes(_studentQuery.trim().toLowerCase());
    let matchFilter = true;
    if (_studentFilter === 'pending') matchFilter = card.dataset.pending === '1';
    else if (_studentFilter === 'sleep') matchFilter = card.dataset.sleep === '1';
    else if (_studentFilter === 'alert') matchFilter = card.dataset.alert === '1';
    const show = matchName && matchFilter;
    card.classList.toggle('is-hidden', !show);
    if (show) visible++;
  });
  const empty = document.getElementById('routineStudentsEmpty');
  if (empty) empty.classList.toggle('on', visible === 0);
  document.querySelectorAll('#routineStudentFilters .sc-filter').forEach(b => {
    b.classList.toggle('on', b.dataset.rfilter === _studentFilter);
  });
}

export function filterRoutineStudents(value) {
  _studentQuery = value || '';
  _applyStudentFilter();
}

export function setRoutineFilter(id) {
  _studentFilter = STUDENT_FILTERS.some(f => f.id === id) ? id : 'all';
  _applyStudentFilter();
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// MAIN UI BUILDER
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const ROUTINE_UI_STYLES = `
  .routine-card{background:#fff;border-radius:22px;border:2px solid #f1f5f9;box-shadow:0 4px 18px rgba(15,23,42,.05);overflow:hidden}
  .routine-card-head{display:flex;align-items:center;gap:10px;padding:13px 14px;border-bottom:2px solid #f8fafc}
  .routine-card-icon{width:36px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:17px;flex-shrink:0}
  .routine-card-title{font-size:.68rem;font-weight:900;color:#334155;text-transform:uppercase;letter-spacing:.08em}
  .routine-card-sub{font-size:.55rem;font-weight:700;color:#94a3b8}
  .routine-card-body{padding:13px}
  .routine-divider{display:flex;align-items:center;gap:10px;margin:16px 2px}
  .routine-divider::before,.routine-divider::after{content:'';flex:1;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,#dbeafe)}
  .routine-divider::after{background:linear-gradient(90deg,#dbeafe,transparent)}
  .routine-divider span{width:28px;height:28px;border-radius:50%;background:#fff;border:2px solid #dbeafe;display:flex;align-items:center;justify-content:center;font-size:12px;box-shadow:0 2px 10px rgba(37,99,235,.12);flex-shrink:0}
  .smart-day{padding:14px;border-color:#dbeafe;background:linear-gradient(135deg,#f8fbff,#fff)}
  .smart-day.is-now{border-color:var(--smart,#0B63C7);box-shadow:0 8px 24px color-mix(in srgb,var(--smart,#0B63C7) 18%,transparent)}
  .smart-day.is-done{border-color:#bbf7d0;background:linear-gradient(135deg,#f0fdf4,#fff)}
  .smart-main{display:flex;align-items:center;gap:11px}
  .smart-ico{width:46px;height:46px;border-radius:15px;background:#fff;border:2px solid #e2e8f0;display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0;box-shadow:0 3px 10px rgba(15,23,42,.06)}
  .smart-copy{flex:1;min-width:0}
  .smart-kicker{font-size:.55rem;font-weight:900;text-transform:uppercase;letter-spacing:.07em;color:#64748b}
  .smart-title{font-size:.95rem;font-weight:900;color:#0f172a;line-height:1.15;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .smart-sub{font-size:.63rem;font-weight:700;color:#94a3b8;margin-top:1px}
  .smart-cta{border:0;border-radius:12px;background:var(--smart,#0B63C7);color:#fff;font-size:.65rem;font-weight:900;text-transform:uppercase;letter-spacing:.04em;padding:10px 14px;cursor:pointer;flex-shrink:0}
  .smart-cta:active{transform:scale(.95)}
  .smart-bar{height:7px;border-radius:99px;background:#e2e8f0;overflow:hidden;margin-top:11px}
  .smart-bar span{display:block;height:100%;border-radius:99px;background:var(--smart,#0B63C7);transition:width .4s}
  .smart-next{margin-top:9px;font-size:.63rem;font-weight:800;color:#64748b;background:#fff;border:1.5px solid #eef2f7;border-radius:11px;padding:7px 10px}
  .smart-sugg{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:10px;padding-top:10px;border-top:1.5px dashed #e2e8f0}
  .smart-sugg-label{font-size:.5rem;font-weight:900;text-transform:uppercase;letter-spacing:.08em;color:#94a3b8;width:100%}
  .smart-sugg-chip{display:inline-flex;align-items:center;gap:5px;border:1.5px solid #fed7aa;background:#fff7ed;color:#9a3412;border-radius:99px;padding:6px 9px;font-size:.58rem;font-weight:800;cursor:pointer}
  .smart-sugg-chip b{color:#ea580c}
`;

function _routineDivider(icon) {
  return `      <div class="routine-divider"><span>${icon || '•'}</span></div>`;
}

function _renderRoutineModeSwitch() {
  const options = [
    { id: 'weekly', emoji: '📅', label: 'Horario Semanal' },
  ];
  _routineViewMode = 'weekly';
  try { localStorage.setItem('sonrisas_routine_view', 'weekly'); } catch (_) {}
  return `<div class="flex items-center gap-1.5 p-1.5 rounded-2xl mb-2" style="background:#F1F5F9;border:1.5px solid #E2E8F0">
    ${options.map(opt => {
      const active = true;
      return `<button type="button" class="flex-1 flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-black transition-all"
        style="background:#fff;color:#0F172A;box-shadow:0 3px 10px rgba(15,23,42,.09);border:1.5px solid #E2E8F0">
        <span>${opt.emoji}</span><span>${opt.label}</span>
      </button>`;
    }).join('')}
  </div>`;
}

function _getWeeklyFallback() {
  const source = (_scheduleConfig && _scheduleConfig.length ? _scheduleConfig : _getLevelDefaultSchedule())
    .filter(e => e.active !== false);
  return source.map(e => ({ ...e, days: (e.days || [1, 2, 3, 4, 5]).filter(d => d >= 1 && d <= 5) }));
}

function _renderPrimaryLevelNotice() {
  return `<div class="space-y-4 pb-28" id="routineView">
    <style>${ROUTINE_UI_STYLES}${WEEKLY_CSS}</style>
    <div class="wk-primary-note" style="margin-top:8px">
      <div class="wk-primary-icon">🎓</div>
      <h4>Primaria: el registro es académico</h4>
      <p>En Primaria la rutina diaria se sustituye por el horario de materias, tareas y calificaciones. Usa el módulo de Tareas para dar seguimiento al aprendizaje del grupo.</p>
      <button type="button" class="wk-btn wk-btn-primary" onclick="App.activateTab?.('tasks')">Ir a Tareas y Calificaciones</button>
    </div>
  </div>`;
}

function _buildUI(students, schedule, nowMinutes, weeklyBlocks = []) {
  const openSleeps = Object.keys(_sleepMap).length;

  return `
    <div class="space-y-3 pb-28" id="routineView">
      <style>${ROUTINE_UI_STYLES}</style>
      ${_renderRoutineModeSwitch()}
      ${WeeklySchedule.renderWeeklySchedule({
        blocks: weeklyBlocks,
        fallback: _getWeeklyFallback(),
        students,
        logsMap: _logsMap,
        now: nowMinutes,
      })}

      <!-- OPEN SLEEP ALERT -->
        ${openSleeps > 0 ? `
          <button onclick="App.routineWakeAll()" class="w-full flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left active:scale-[.98]" style="background:#f5f3ff;border:2px solid #c4b5fd">
            <div class="flex items-center gap-3">
              <span class="text-2xl">😴</span>
            <div>
              <div class="text-sm font-black" style="color:#7c3aed">${openSleeps} siesta(s) activa(s)</div>
              <div class="text-xs" style="color:#a78bfa">Toca para registrar que despertaron todos</div>
            </div>
          </div>
          <span class="text-[10px] font-black text-white px-3 py-1.5 rounded-full" style="background:#7c3aed">Despertar</span>
        </button>
      ` : ''}

      ${_routineDivider('📋')}

      <!-- NIVEL DEL AULA — badge informativo -->
      ${(() => {
        const lc = _getLevelCategory();
        const meta = {
          infants:    { emoji: '👶', label: 'Bebés – Párvulos I-II',     color: '#F472B6' },
          toddlers:   { emoji: '🧸', label: 'Caminadores – Párvulos III', color: '#FACC15' },
          preschool:  { emoji: '🎓', label: 'Pre-Kínder / Kínder',        color: '#9CA3AF' },
          preprimary: { emoji: '📚', label: 'Pre-Primario',               color: '#374151' },
          primary:    { emoji: '🏫', label: 'Primaria',                   color: '#3B82F6' },
          special:    { emoji: '⭐', label: 'Programa Especial',           color: '#8B5CF6' },
        }[lc] || { emoji: '🏫', label: 'Aula', color: '#64748B' };
        return `<div class="flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold mb-1" style="background:${meta.color}18;color:${meta.color};border:1.5px solid ${meta.color}33">
          <span>${meta.emoji}</span>
          <span>Perfil: ${meta.label}</span>
        </div>`;
      })()}

      <!-- ASISTENCIA DEL DÍA (Regla 1 y 2) -->
      ${_renderAttendanceBanner(_attendanceCount > 0)}

      <!-- ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────── -->
      <!-- ACCIONES DEL AULA — fijos del día + buscador + carrusel por categoría -->
      ${_renderAccionesAula()}

      ${_routineDivider('👥')}

      <!-- PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP -->
      <!-- TARJETAS DE LOS ALUMNOS -->
      ${_renderStudentCards(students, _logsMap)}
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function initRoutine() {
  const classroom = AppState.get('classroom');
  const container = document.getElementById('tab-daily-routine');
  if (!container) return;

  // Resetear config de horario al cambiar de aula para cargar el nivel correcto
  const classroomKey = classroom?.id + ':' + _getLevelCategory();
  if (initRoutine._lastClassroomKey && initRoutine._lastClassroomKey !== classroomKey) {
    _scheduleConfig = null;
  }
  initRoutine._lastClassroomKey = classroomKey;

  if (_getLevelCategory() === 'primary') {
    _clearAutoRefresh();
    _clearRoutineChannels();
    container.innerHTML = _renderPrimaryLevelNotice();
    if (window.lucide) lucide.createIcons();
    return;
  }

  container.innerHTML = `<div class="animate-pulse space-y-4">
    <div class="h-16 bg-slate-100 rounded-2xl"></div>
    <div class="h-24 bg-slate-50 rounded-2xl"></div>
    <div class="grid grid-cols-5 gap-3">${Array(10).fill('<div class="h-20 bg-slate-50 rounded-2xl"></div>').join('')}</div>
  </div>`;

  const allStudents = AppState.get('students') || [];
  const today = _today();
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  await _seedScheduleFromCatalog(classroom.id);
  const schedule = _getSchedule();

  const attendance = await MaestraApi.getAttendance(classroom.id, today);
  const presentStudentIds = new Set(
    attendance.filter(a => ['present', 'late'].includes(a.status)).map(a => a.student_id)
  );
  // Si aún no se tomó asistencia hoy, no excluir a nadie del registro de rutina:
  // en caso contrario los padres verían "sin reporte" aunque la maestra sí registre.
  const students = attendance.length === 0
    ? allStudents
    : allStudents.filter(s => presentStudentIds.has(s.id));
  _presentIds = presentStudentIds;
  _attendanceCount = attendance.length;

  const logs = await MaestraApi.getDailyRoutine(classroom.id, today);
  _logsMap = {};
  (logs || []).forEach(log => { _logsMap[log.student_id] = log; });

  _sleepMap = {};
  (logs || []).forEach(log => {
    const openIv = _sleepIntervals(log).find(iv => iv.open);
    if (openIv) _sleepMap[log.student_id] = openIv;
  });

  let weeklyBlocks = [];
  if (_routineViewMode === 'weekly') {
    weeklyBlocks = await WeeklySchedule.loadBlocks(classroom.id);
  }

  const wasAASearchFocused = document.activeElement && document.activeElement.id === 'aaSearch';
  container.innerHTML = _buildUI(students, schedule, nowMinutes, weeklyBlocks);

  _bindAAScroll();
  _syncAADots();
  if (wasAASearchFocused) {
    const inp = document.getElementById('aaSearch');
    if (inp) { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {} }
  }

  if (window.lucide) lucide.createIcons();

  _clearAutoRefresh();
  _autoRefreshTimer = setInterval(() => {
    const c = document.getElementById('tab-daily-routine');
    if (c && !c.classList.contains('hidden')) initRoutine();
  }, 60000);

  _ensureRoutineRealtime(classroom.id);
  _bindVisibilityRefresh();
}

function _clearAutoRefresh() {
  if (_autoRefreshTimer) { clearInterval(_autoRefreshTimer); _autoRefreshTimer = null; }
}

function _clearRoutineChannels() {
  if (_attendanceChannel) {
    supabase.removeChannel(_attendanceChannel);
    _attendanceChannel = null;
  }
  if (_routineChannel) {
    supabase.removeChannel(_routineChannel);
    _routineChannel = null;
  }
  _realtimeClassroomId = null;
}

let _realtimePending = null;
let _realtimeClassroomId = null;

function _scheduleRealtimeRefresh() {
  if (_realtimePending) return;
  _realtimePending = setTimeout(() => {
    _realtimePending = null;
    const c = document.getElementById('tab-daily-routine');
    if (c && !c.classList.contains('hidden')) initRoutine();
  }, 300);
}

function _ensureRoutineRealtime(classroomId) {
  if (!classroomId) return;
  if (_realtimeClassroomId === classroomId && (_attendanceChannel || _routineChannel)) return;
  _clearRoutineChannels();
  _realtimeClassroomId = classroomId;
  _attendanceChannel = supabase
    .channel(`routine-attendance-${classroomId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'attendance', filter: `classroom_id=eq.${classroomId}` },
      () => { _scheduleRealtimeRefresh(); }
    )
    .subscribe();
  _routineChannel = supabase
    .channel(`routine-live-${classroomId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'daily_logs', filter: `classroom_id=eq.${classroomId}` },
      () => { _scheduleRealtimeRefresh(); }
    )
    .subscribe();
}

function _bindVisibilityRefresh() {
  if (_visibilityBound) return;
  _visibilityBound = true;
  const refreshIfVisible = () => {
    const c = document.getElementById('tab-daily-routine');
    if (c && !c.classList.contains('hidden')) initRoutine();
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshIfVisible(); });
  window.addEventListener('pageshow', refreshIfVisible);
  window.addEventListener('focus', refreshIfVisible);
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// EVENT CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function openEventConfig(eventId) {
  const ev = (_scheduleConfig || _getLevelDefaultSchedule()).find(e => e.id === eventId);
  if (!ev) return;
  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const modalContent = `
    <div class="bg-white overflow-hidden" style="border-radius:32px">
      <div class="p-6" style="background:linear-gradient(135deg,${ev.color},${ev.color}cc)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-3xl">${ev.emoji}</span>
            <div>
              <h3 class="text-xl font-black text-white">${safeEscapeHTML(ev.label)}</h3>
              <p class="text-sm font-bold text-white/80">Configurar evento</p>
            </div>
          </div>
          <button onclick="UI.Modal.close('eventConfigModal')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Hora de inicio</label>
          <input type="time" id="cfgStartTime" value="${ev.startTime}" class="w-full mt-1 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Emoji</label>
          <input type="text" id="cfgEmoji" value="${ev.emoji}" maxlength="4" class="w-full mt-1 p-3 border-2 border-slate-100 rounded-xl text-2xl text-center outline-none focus:border-blue-400">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Color</label>
          <input type="color" id="cfgColor" value="${ev.color}" class="w-full mt-1 h-12 border-2 border-slate-100 rounded-xl cursor-pointer">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Días de ejecución</label>
          <div class="flex gap-1.5 mt-1 flex-wrap">
            ${[0,1,2,3,4,5,6].map(d => `
              <button onclick="this.classList.toggle('border-blue-400');this.classList.toggle('bg-blue-50');this.classList.toggle('border-slate-100')"
                class="cfg-day-btn px-3 py-2 rounded-xl border-2 ${ev.days.includes(d) ? 'border-blue-400 bg-blue-50' : 'border-slate-100'} text-xs font-black ${ev.days.includes(d) ? 'text-blue-600' : 'text-slate-400'}"
                data-day="${d}">${dayNames[d]}</button>
            `).join('')}
          </div>
        </div>
        <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50">
          <span class="text-sm font-bold text-slate-700">Activo</span>
          <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" id="cfgActive" ${ev.active ? 'checked' : ''} class="sr-only"
              onchange="var track=this.parentElement.querySelector('.cfg-track');var knob=this.parentElement.querySelector('.cfg-knob');if(this.checked){track.style.background='#22c55e';knob.style.left='22px';}else{track.style.background='#cbd5e1';knob.style.left='2px';}var l=document.getElementById('cfgActiveLabel');l.textContent=this.checked?'Activo':'Inactivo';l.className='ml-2 text-[10px] font-black uppercase tracking-wide px-2.5 py-1 rounded-lg '+(this.checked?'bg-green-100 text-green-700':'bg-slate-200 text-slate-500');">
            <div class="cfg-track w-11 h-6 rounded-full transition-all" style="background:${ev.active ? '#22c55e' : '#cbd5e1'};position:relative">
              <div class="cfg-knob w-5 h-5 rounded-full bg-white transition-all" style="position:absolute;top:2px;${ev.active ? 'left:22px' : 'left:2px'}"></div>
            </div>
            <span id="cfgActiveLabel" class="ml-2 text-[10px] font-black uppercase tracking-wide px-2.5 py-1 rounded-lg ${ev.active ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-500'}">${ev.active ? 'Activo' : 'Inactivo'}</span>
          </label>
        </div>
        <div class="flex items-center gap-2 p-3 rounded-xl bg-blue-50">
          <input type="checkbox" id="cfgRecalc" class="w-4 h-4 accent-blue-600">
          <label for="cfgRecalc" class="text-[11px] font-bold text-blue-700 cursor-pointer">Mover eventos siguientes automáticamente</label>
        </div>
        <div class="flex gap-3 pt-2">
          <button onclick="UI.Modal.close('eventConfigModal')" class="flex-1 py-3 rounded-xl border-2 border-slate-200 font-black text-xs uppercase text-slate-500">Cancelar</button>
          <button onclick="App.saveEventConfig('${ev.id}')" class="flex-1 py-3 rounded-xl font-black text-xs uppercase text-white" style="background:${ev.color}">Guardar</button>
        </div>
      </div>
    </div>
  `;
  UI.Modal.open('eventConfigModal', modalContent);
}

export function saveEventConfig(eventId) {
  const evIndex = (_scheduleConfig || []).findIndex(e => e.id === eventId);
  if (evIndex === -1) return;
  const oldStart = _scheduleConfig[evIndex].startTime;
  const newStart = document.getElementById('cfgStartTime')?.value || oldStart;
  const doRecalc = document.getElementById('cfgRecalc')?.checked || false;

  _scheduleConfig[evIndex] = {
    ..._scheduleConfig[evIndex],
    startTime: newStart,
    emoji: document.getElementById('cfgEmoji')?.value || _scheduleConfig[evIndex].emoji,
    color: document.getElementById('cfgColor')?.value || _scheduleConfig[evIndex].color,
    active: document.getElementById('cfgActive')?.checked ?? true,
    days: (() => { const d = []; document.querySelectorAll('.cfg-day-btn').forEach(b => { if (b.classList.contains('border-blue-400')) d.push(parseInt(b.dataset.day)); }); return d.length > 0 ? d : _scheduleConfig[evIndex].days; })()
  };

  if (doRecalc) {
    const shiftMin = _timeToMinutes(newStart) - _timeToMinutes(oldStart);
    if (shiftMin !== 0) {
      for (let i = evIndex + 1; i < _scheduleConfig.length; i++) {
        const curStartMin = _timeToMinutes(_scheduleConfig[i].startTime);
        _scheduleConfig[i].startTime = _minutesToTime(Math.max(0, Math.min(1439, curStartMin + shiftMin)));
      }
    }
  }

  _saveScheduleConfig();
  UI.Modal.close('eventConfigModal');
  safeToast('Evento configurado' + (doRecalc ? ' — horarios siguientes recalculados' : ''), 'success');
  initRoutine();
}

export function addScheduleEvent() {
  const id = 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const newEv = {
    id, emoji: '➕', label: 'Nuevo evento', color: '#64748B',
    startTime: '08:00', duration: 30, type: 'colectivo', auto: false,
    needsConfirm: false, visibleParents: true, visibleDirector: true,
    days: [1,2,3,4,5,6], active: true
  };
  _getScheduleConfig().push(newEv);
  _saveScheduleConfig();
  openScheduleConfig();
  initRoutine();
  safeToast('Nuevo evento agregado — configúralo', 'success');
}

export function deleteScheduleEvent(eventId) {
  if (!_scheduleConfig) return;
  const idx = _scheduleConfig.findIndex(e => e.id === eventId);
  if (idx === -1) return;
  const isDefault = _getLevelDefaultSchedule().some(d => d.id === eventId);
  if (isDefault) { safeToast('No puedes eliminar un evento predeterminado', 'warning'); return; }
  if (!confirm('¿Eliminar este evento de la rutina?')) return;
  _scheduleConfig.splice(idx, 1);
  _saveScheduleConfig();
  openScheduleConfig();
  safeToast('Evento eliminado', 'success');
}

export function _moveScheduleEvent(fromIdx, toIdx) {
  if (!_scheduleConfig || fromIdx === toIdx) return;
  const [moved] = _scheduleConfig.splice(fromIdx, 1);
  _scheduleConfig.splice(toIdx, 0, moved);
  _saveScheduleConfig();
}

let _dragEvIdx = null;

export function openScheduleConfig() {
  const schedule = _getScheduleConfig();
  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const buildMode = _scBuildMode === 'build';
  if (buildMode && !_buildDraft) _initBuildDraft();

  const omitted = _getDailyOmittedEvents();
  let scheduleHtml = '';
  if (!buildMode) {
    schedule.forEach((ev, i) => {
      const isDefault = _getLevelDefaultSchedule().some(d => d.id === ev.id);
      const isOmittedToday = omitted.includes(ev.id);
      scheduleHtml += `
        <div class="flex items-center justify-center" style="margin:-4px 0">
          <button onclick="App.insertEventAt(${i})" class="w-7 h-7 rounded-full border-2 border-dashed border-blue-200 bg-white flex items-center justify-center text-blue-400 hover:bg-blue-50 hover:border-blue-400 transition-all text-xs font-black" title="Insertar evento aquí">+</button>
        </div>
        <div draggable="true"
          data-idx="${i}"
          class="flex items-center gap-2 p-3 rounded-xl border ${isOmittedToday ? 'border-amber-200 bg-amber-50 opacity-60' : 'border-slate-100 bg-white'} hover:border-blue-200 transition-all cursor-pointer schedule-row"
          onclick="if(!this.dataset.dragging)App.openEventConfig('${ev.id}')"
          ondragstart="event.dataTransfer.setData('text/plain','${i}');_dragEvIdx=${i};this.dataset.dragging='1';this.classList.add('opacity-40','border-blue-400')"
          ondragend="this.classList.remove('opacity-40','border-blue-400');delete this.dataset.dragging;_dragEvIdx=null"
          ondragover="event.preventDefault();this.parentElement.querySelectorAll('.schedule-row').forEach(r=>r.classList.remove('border-blue-400','bg-blue-50'));this.classList.add('border-blue-400','bg-blue-50')"
          ondragleave="this.classList.remove('border-blue-400','bg-blue-50')"
          ondrop="event.preventDefault();this.classList.remove('border-blue-400','bg-blue-50');var from=_dragEvIdx;if(from===null)return;var to=parseInt(this.dataset.idx);if(from===to)return;App._moveScheduleEvent(from,to);App.openScheduleConfig()">
          <span class="text-slate-300 cursor-grab active:cursor-grabbing select-none text-sm" title="Arrastrar para reordenar">≡</span>
          <span class="text-xl">${ev.emoji}</span>
          <div class="flex-1 min-w-0">
            <div class="text-sm font-black text-slate-800 truncate">${safeEscapeHTML(ev.label)}</div>
            <div class="text-[10px] font-bold text-slate-400">${_fmtTimeShort(ev.startTime)}${isOmittedToday ? ' · <span class="text-amber-500">Omitido hoy</span>' : ''}</div>
          </div>
          <div class="flex items-center gap-2">
            <span class="w-3 h-3 rounded-full" style="background:${ev.color}"></span>
            <span class="text-[10px] font-bold ${ev.active ? 'text-green-600' : 'text-slate-300'}">${ev.active ? 'Activo' : 'Inactivo'}</span>
            ${!isDefault ? `<button onclick="event.stopPropagation();App.deleteScheduleEvent('${ev.id}')" class="p-1 rounded-lg hover:bg-red-50 text-slate-300 hover:text-red-500 transition-all" title="Eliminar">🗑️</button>` : ''}
          </div>
        </div>
      `;
    });
    scheduleHtml += `
      <div class="flex items-center justify-center" style="margin:-4px 0">
        <button onclick="App.addScheduleEvent()" class="w-7 h-7 rounded-full border-2 border-dashed border-blue-200 bg-white flex items-center justify-center text-blue-400 hover:bg-blue-50 hover:border-blue-400 transition-all text-xs font-black" title="Agregar al final">+</button>
      </div>`;
  }

  const catalogHtml = Object.entries(SCHEDULE_CATALOG).map(([key, cat]) => `
    <div class="mt-4">
      <div class="cat-title"><span class="w-2 h-2 rounded-full inline-block mr-1.5" style="background:${cat.color}"></span>${cat.label}</div>
      <div class="grid grid-cols-3 gap-2 mt-2">
        ${cat.items.map(it => {
          if (buildMode) {
            const selected = _buildDraft.some(r => r.catId === it.id);
            return `
              <button onclick="App.buildModeAdd('${it.id}')" class="cat-chip ${selected ? 'sel' : ''}" title="${safeEscapeHTML(it.label)}">
                <span class="text-lg leading-none">${it.emoji}</span>
                <span class="cat-chip-name">${safeEscapeHTML(it.label)}</span>
                <span class="cat-chip-badge">${selected ? '✓' : '+'}</span>
              </button>`;
          }
          const added = schedule.some(s => s.label === it.label);
          return `
            <button onclick="App.addCatalogEvent('${it.id}')" class="cat-chip ${added ? 'added' : ''}" title="${safeEscapeHTML(it.label)}">
              <span class="text-lg leading-none">${it.emoji}</span>
              <span class="cat-chip-name">${safeEscapeHTML(it.label)}</span>
              <span class="cat-chip-badge">${added ? '✓' : '+'}</span>
            </button>`;
        }).join('')}
      </div>
    </div>`).join('');

  const builderSection = `
    <div class="rounded-2xl p-3 mb-3" style="background:linear-gradient(135deg,#fdf2f8,#eff6ff);border:2px solid #fbcfe8">
      <div class="flex items-center justify-between mb-2">
        <span class="text-xs font-black text-pink-600 uppercase tracking-wider">🕒 Tu cronología personal</span>
        <span class="bd-count">${(_buildDraft || []).length} evento(s)</span>
      </div>
      <div class="flex gap-1.5 flex-wrap mb-2">
        <label class="bd-start"><span>Inicio</span><input type="time" value="${_buildStartTime}" onchange="App.buildModeSetStart(this.value)"></label>
        <button onclick="App.buildModeStack()" class="bd-act" title="Encadena las horas de los eventos en orden">⏱️ Auto-ordenar</button>
        <button onclick="App.buildModeClear()" class="bd-act bd-act-red">🧼 Vaciar</button>
        <button onclick="App.buildModeApply()" class="bd-act bd-act-green">✓ Aplicar cronología</button>
      </div>
      ${(_buildDraft || []).length
        ? `<div class="bd-list">${_buildDraft.map((r, i) => {
            const cat = r.catId ? _CATALOG_BY_ID[r.catId] : null;
            const emoji = cat ? cat.emoji : (r.emoji || '📋');
            const label = cat ? cat.label : (r.label || 'Evento');
            const color = cat ? cat.color : (r.color || '#0B63C7');
            return `
              <div class="bd-row" style="--c:${color}">
                <span class="bd-emoji">${emoji}</span>
                <div class="flex-1 min-w-0"><div class="bd-name">${safeEscapeHTML(label)}</div></div>
                <input type="time" value="${r.time}" class="bd-in" onchange="App.buildModeSetTime(${i},this.value)" title="Hora de inicio">
                <button onclick="App.buildModeMove(${i},-1)" class="bd-btn" title="Subir">↑</button>
                <button onclick="App.buildModeMove(${i},1)" class="bd-btn" title="Bajar">↓</button>
                <button onclick="App.buildModeRemove(${i})" class="bd-btn bd-del" title="Quitar">✕</button>
              </div>`;
          }).join('')}</div>`
        : `<div class="bd-empty">👆 Toca los eventos de abajo y se irán agregando aquí en orden</div>`}
    </div>`;

  UI.Modal.open('scheduleConfigModal', `
    <style>
      .cat-title{font-size:.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.06em;color:#475569;display:flex;align-items:center}
      .cat-chip{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 4px;border-radius:16px;border:2px solid #f1f5f9;background:#fff;cursor:pointer;transition:all .15s}
      .cat-chip:active{transform:scale(.92)}
      .cat-chip:hover{border-color:#93c5fd;background:#f8fafc}
      .cat-chip.added{border-color:#86efac;background:#f0fdf4}
      .cat-chip.sel{border-color:#f9a8d4;background:#fdf2f8}
      .cat-chip.sel .cat-chip-name{color:#db2777}
      .cat-chip.sel .cat-chip-badge{background:#db2777}
      .cat-chip-name{font-size:.5rem;font-weight:800;color:#64748b;text-align:center;line-height:1.15;max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
      .cat-chip.added .cat-chip-name{color:#16a34a}
      .cat-chip-badge{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:.6rem;font-weight:900;color:#fff}
      .cat-chip:not(.added):not(.sel) .cat-chip-badge{background:#0B63C7}
      .cat-chip.added .cat-chip-badge{background:#28B54D}
      .sc-search{width:100%;margin-top:8px;padding:10px 14px;border:2px solid #e2e8f0;border-radius:14px;font-size:.72rem;font-weight:700;color:#334155;outline:none}
      .sc-search:focus{border-color:#0B63C7}
      .sc-mode-btn{font-size:.6rem;font-weight:900;text-transform:uppercase;letter-spacing:.05em;padding:10px 8px;border-radius:14px;border:2px solid #e2e8f0;background:#fff;color:#64748b;transition:all .15s}
      .sc-mode-btn:active{transform:scale(.96)}
      .sc-mode-btn.on{border-color:#0B63C7;background:#eff6ff;color:#0B63C7;box-shadow:0 0 0 3px rgba(11,99,199,.12)}
      .bd-count{font-size:.55rem;font-weight:900;color:#db2777;background:#fce7f3;padding:2px 8px;border-radius:999px}
      .bd-start{display:inline-flex;align-items:center;gap:6px;font-size:.55rem;font-weight:800;color:#64748b;background:#fff;border:2px solid #f1f5f9;padding:6px 10px;border-radius:12px}
      .bd-start input{border:none;outline:none;font-weight:900;color:#0B63C7;font-size:.62rem}
      .bd-act{font-size:.55rem;font-weight:900;color:#64748b;background:#fff;border:2px solid #f1f5f9;padding:6px 10px;border-radius:12px;text-transform:uppercase;letter-spacing:.03em}
      .bd-act:active{transform:scale(.95)}
      .bd-act-green{color:#fff;background:#28B54D;border-color:#28B54D}
      .bd-act-red{color:#ef4444;border-color:#fecaca;background:#fef2f2}
      .bd-list{max-height:38vh;overflow-y:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}
      .bd-row{display:flex;align-items:center;gap:6px;padding:8px 10px;border-radius:14px;border:2px solid #f1f5f9;background:#fff;margin-bottom:6px}
      .bd-row:last-child{margin-bottom:0}
      .bd-emoji{font-size:1.1rem;flex-shrink:0}
      .bd-name{font-size:.62rem;font-weight:900;color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-left:3px solid var(--c,#0B63C7);padding-left:6px}
      .bd-in{width:68px;padding:5px 6px;border:2px solid #e2e8f0;border-radius:10px;font-size:.62rem;font-weight:800;color:#334155;outline:none;text-align:center;flex-shrink:0}
      .bd-in:focus{border-color:#0B63C7}
      .bd-dur-wrap{position:relative;flex-shrink:0}
      .bd-dur{width:52px;padding-right:20px}
      .bd-dur-t{position:absolute;right:6px;top:50%;transform:translateY(-50%);font-size:.45rem;font-weight:800;color:#94a3b8}
      .bd-btn{width:24px;height:24px;border-radius:8px;border:1px solid #e2e8f0;background:#f8fafc;color:#64748b;font-size:.5rem;font-weight:900;flex-shrink:0}
      .bd-btn:active{transform:scale(.9)}
      .bd-del{color:#ef4444;border-color:#fecaca;background:#fef2f2}
      .bd-empty{padding:14px;text-align:center;font-size:.62rem;font-weight:800;color:#94a3b8;border:2px dashed #e2e8f0;border-radius:14px;background:#fff}
      .shift-ctl{margin-top:14px;padding:10px 12px;border-radius:14px;background:#fff;border:2px solid #f1f5f9;display:flex;flex-direction:column;gap:8px}
      .shift-lbl{font-size:.6rem;font-weight:900;color:#475569;text-transform:uppercase;letter-spacing:.05em}
      .shift-actions{display:flex;align-items:center;gap:6px}
      .shift-btn{font-size:.55rem;font-weight:900;color:#0B63C7;background:#eff6ff;border:2px solid #dbeafe;padding:7px 10px;border-radius:11px;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap}
      .shift-btn:active{transform:scale(.95)}
      .shift-in{width:56px;padding:6px;border:2px solid #e2e8f0;border-radius:10px;font-size:.7rem;font-weight:900;color:#334155;text-align:center;outline:none}
      .shift-unit{font-size:.55rem;font-weight:800;color:#94a3b8}
    </style>
    <div class="bg-white overflow-hidden" style="border-radius:32px;max-height:88vh;display:flex;flex-direction:column">
      <div class="p-5 flex-shrink-0" style="background:linear-gradient(135deg,#0B63C7,#28B54D)">
        <div class="flex items-center justify-between">
          <div><h3 class="text-xl font-black text-white">Configurar Horario</h3><p class="text-sm font-bold text-white/80">Arrastra ≡ · toca para configurar · + para insertar</p></div>
          <button onclick="UI.Modal.close('scheduleConfigModal')" class="p-2 rounded-xl bg-white/20 text-white"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg></button>
        </div>
      </div>
      <div class="p-4 overflow-y-auto flex-1" id="sc-list">
        <div class="grid grid-cols-2 gap-2 mb-3">
          <button onclick="App.setScheduleConfigMode('library')" class="sc-mode-btn ${!buildMode ? 'on' : ''}">📚 Biblioteca</button>
          <button onclick="App.setScheduleConfigMode('build')" class="sc-mode-btn ${buildMode ? 'on' : ''}">🧱 Construir cronología</button>
        </div>
        ${buildMode ? builderSection : ''}
        <div class="rounded-2xl p-3" style="background:linear-gradient(135deg,#eff6ff,#fdf4ff);border:2px dashed #bfdbfe">
          ${buildMode ? `
            <input class="sc-search" placeholder="🔍 Buscar evento..." oninput="var q=this.value.toLowerCase();document.querySelectorAll('#sc-catalog-b .cat-chip').forEach(function(c){c.style.display=c.textContent.toLowerCase().includes(q)?'':'none'})">
            <div id="sc-catalog-b">${catalogHtml}</div>
          ` : `
            <button onclick="var c=document.getElementById('sc-catalog');var t=this.querySelector('.sc-ic');c.classList.toggle('hidden');t.textContent=c.classList.contains('hidden')?'▾':'▴'" class="w-full flex items-center justify-between">
              <span class="text-xs font-black text-blue-600 uppercase tracking-wider">📚 Biblioteca de eventos</span>
              <span class="sc-ic">▾</span>
            </button>
            <div id="sc-catalog" class="hidden">
              <input class="sc-search" placeholder="🔍 Buscar evento..." oninput="var q=this.value.toLowerCase();document.querySelectorAll('#sc-catalog .cat-chip').forEach(function(c){c.style.display=c.textContent.toLowerCase().includes(q)?'':'none'})">
              ${catalogHtml}
            </div>
            <div class="mt-4">${scheduleHtml}</div>
            <div class="shift-ctl">
              <span class="shift-lbl">⏱️ Correr todo el horario</span>
              <div class="shift-actions">
                <button onclick="App.shiftAllScheduleTimes(-1)" class="shift-btn">⏪ Adelantar</button>
                <input type="number" id="scShiftMin" value="5" min="1" max="180" inputmode="numeric" class="shift-in">
                <span class="shift-unit">min</span>
                <button onclick="App.shiftAllScheduleTimes(1)" class="shift-btn">Atrasar ⏩</button>
              </div>
            </div>
          `}
        </div>
      </div>
      <div class="p-4 border-t border-slate-100 flex-shrink-0 space-y-2">
        <button onclick="App.resetScheduleConfig()" class="w-full py-3 rounded-xl border-2 border-red-200 font-black text-xs uppercase text-red-500 hover:bg-red-50 transition-all">Restaurar Horario Predeterminado</button>
        <p class="text-center text-[9px] font-bold text-slate-300">Consejo: construye tu cronología y ajusta la hora de cada evento</p>
      </div>
    </div>
  `);
}

export function resetScheduleConfig() {
  localStorage.removeItem(SCHEDULE_DB_SEED_KEY);
  _scheduleConfig = _getLevelDefaultSchedule().map(e => ({ ...e }));
  _buildDraft = null;
  _saveScheduleConfig();
  UI.Modal.close('scheduleConfigModal');
  safeToast('Horario restaurado', 'success');
  initRoutine();
}

// Desplaza la hora de TODAS las rutinas del horario a la vez (individual o en general).
// sign = 1 → atrasa (más tarde) · sign = -1 → adelanta (más temprano)
export function shiftAllScheduleTimes(sign) {
  const mins = Math.abs(parseInt(document.getElementById('scShiftMin')?.value, 10)) || 5;
  const delta = (sign < 0 ? -1 : 1) * mins;
  const cfg = _getScheduleConfig();
  if (!cfg || cfg.length === 0) return;
  cfg.forEach(ev => {
    if (!ev.startTime) return;
    const t = _timeToMinutes(ev.startTime);
    ev.startTime = _minutesToTime(Math.max(0, Math.min(1439, t + delta)));
  });
  _saveScheduleConfig();
  openScheduleConfig();
  safeToast(`Horario ${delta > 0 ? 'atrasado' : 'adelantado'} ${mins} min en ${cfg.length} evento(s)`, 'success');
  initRoutine();
}

// ────────────────────────────────────────────────────────────────
// BIBLIOTECA DE EVENTOS
// ────────────────────────────────────────────────────────────────

function _catalogScheduleEvent(catId, startTime, duration, customId) {
  const cat = _CATALOG_BY_ID[catId];
  if (!cat) return null;
  return {
    id: customId || catId,
    emoji: cat.emoji,
    label: cat.label,
    color: cat.color,
    startTime,
    duration: duration || cat.duration,
    type: 'colectivo',
    auto: false,
    needsConfirm: false,
    visibleParents: true,
    visibleDirector: true,
    days: [1, 2, 3, 4, 5, 6],
    active: true,
    ...(cat.groupEventId ? { groupEventId: cat.groupEventId } : {})
  };
}

export function addCatalogEvent(catId) {
  const cat = _CATALOG_BY_ID[catId];
  if (!cat) return;
  const id = catId + '_' + Date.now().toString(36);
  const newEv = _catalogScheduleEvent(catId, '08:00', cat.duration, id);
  if (!newEv) return;
  _getScheduleConfig().push(newEv);
  localStorage.setItem(SCHEDULE_DB_SEED_KEY, '1');
  _buildDraft = null;
  _saveScheduleConfig();
  openScheduleConfig();
  initRoutine();
  safeToast(`"${cat.label}" agregado al horario — configúralo`, 'success');
}

// ────────────────────────────────────────────────────────────────
// MODO CONSTRUIR CRONOLOGÍA — la maestra selecciona eventos del catálogo y al
// hacerlo se va armando su cronología personal en orden, con horarios que se
// encadenan solos. Puede reordenar, quitar y ajustar horas/duración antes de
// aplicarla.
// ────────────────────────────────────────────────────────────────

function _initBuildDraft() {
  _buildDraft = (_getScheduleConfig() || []).map(ev => {
    const cat = _CATALOG_BY_ID[ev.id];
    return cat
      ? { uid: ev.id, catId: cat.id, time: ev.startTime, dur: ev.duration || cat.duration }
      : { uid: ev.id, catId: null, emoji: ev.emoji || '📋', label: ev.label || 'Evento', color: ev.color || '#64748B', time: ev.startTime, dur: ev.duration || 30 };
  });
}

function _nextDraftTime() {
  if (!_buildDraft.length) return _buildStartTime || '07:30';
  const last = _buildDraft[_buildDraft.length - 1];
  return _minutesToTime(_timeToMinutes(last.time) + last.dur);
}

export function setScheduleConfigMode(mode) {
  _scBuildMode = mode === 'build' ? 'build' : 'library';
  if (mode === 'build' && !_buildDraft) _initBuildDraft();
  openScheduleConfig();
}

export function buildModeAdd(catId) {
  if (!_buildDraft) _initBuildDraft();
  const cat = _CATALOG_BY_ID[catId];
  if (!cat) return;
  const idx = _buildDraft.findIndex(r => r.catId === catId);
  if (idx > -1) {
    _buildDraft.splice(idx, 1);
  } else {
    _buildDraft.push({ uid: catId + '_' + Date.now().toString(36), catId, time: _nextDraftTime(), dur: cat.duration });
  }
  openScheduleConfig();
}

export function buildModeRemove(index) {
  if (!_buildDraft) _initBuildDraft();
  if (index < 0 || index >= _buildDraft.length) return;
  _buildDraft.splice(index, 1);
  openScheduleConfig();
}

export function buildModeMove(index, delta) {
  if (!_buildDraft) _initBuildDraft();
  const to = index + delta;
  if (to < 0 || to >= _buildDraft.length) return;
  const [item] = _buildDraft.splice(index, 1);
  _buildDraft.splice(to, 0, item);
  openScheduleConfig();
}

export function buildModeSetTime(index, value) {
  if (!_buildDraft) _initBuildDraft();
  if (_buildDraft[index]) _buildDraft[index].time = value;
}

export function buildModeSetDur(index, value) {
  if (!_buildDraft) _initBuildDraft();
  const d = parseInt(value);
  if (_buildDraft[index] && d && d >= 5) _buildDraft[index].dur = d;
}

export function buildModeSetStart(value) {
  _buildStartTime = value || '07:30';
}

export function buildModeStack() {
  if (!_buildDraft) _initBuildDraft();
  let t = _buildStartTime || '07:30';
  _buildDraft.forEach(r => {
    r.time = t;
    t = _minutesToTime(_timeToMinutes(t) + r.dur);
  });
  openScheduleConfig();
}

export function buildModeClear() {
  if (!_buildDraft) _initBuildDraft();
  _buildDraft = [];
  openScheduleConfig();
}

export function buildModeApply() {
  if (!_buildDraft.length) {
    safeToast('Agrega al menos un evento para aplicar tu cronología', 'error');
    return;
  }
  const events = _buildDraft.map((r, i) => {
    const cat = r.catId ? _CATALOG_BY_ID[r.catId] : null;
    const id = (r.catId || 'custom') + '_' + Date.now().toString(36) + '_' + i;
    return {
      id,
      emoji: cat ? cat.emoji : (r.emoji || '📋'),
      label: cat ? cat.label : (r.label || 'Evento'),
      color: cat ? cat.color : (r.color || '#64748B'),
      startTime: r.time,
      duration: r.dur || 30,
      type: 'colectivo',
      auto: false,
      needsConfirm: false,
      visibleParents: true,
      visibleDirector: true,
      days: [1, 2, 3, 4, 5, 6],
      active: true,
      ...(cat && cat.groupEventId ? { groupEventId: cat.groupEventId } : {})
    };
  });
  _scheduleConfig = events;
  localStorage.setItem(SCHEDULE_DB_SEED_KEY, '1');
  _buildDraft = null;
  _saveScheduleConfig();
  UI.Modal.close('scheduleConfigModal');
  openScheduleConfig();
  initRoutine();
  safeToast('¡Tu cronología personalizada fue aplicada!', 'success');
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// DAILY ROUTINE OVERRIDES (Rutina del Día)
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function _loadDailyOverrides() {
  try { return JSON.parse(localStorage.getItem(DAILY_OVERRIDES_KEY) || '{}'); } catch { return {}; }
}

function _saveDailyOverrides(data) {
  localStorage.setItem(DAILY_OVERRIDES_KEY, JSON.stringify(data));
}

function _getDailyKey() {
  return _today();
}

function _getDailyOmittedEvents() {
  const all = _loadDailyOverrides();
  return all[_getDailyKey()]?.omitted || [];
}

export function toggleOmitToday(eventId) {
  const all = _loadDailyOverrides();
  const key = _getDailyKey();
  if (!all[key]) all[key] = { omitted: [] };
  const idx = all[key].omitted.indexOf(eventId);
  if (idx > -1) { all[key].omitted.splice(idx, 1); safeToast('Evento visible hoy', 'success'); }
  else { all[key].omitted.push(eventId); safeToast('Evento omitido hoy', 'success'); }
  _saveDailyOverrides(all);
  _syncScheduleToDb();
  initRoutine();
}

export function insertEventAt(index) {
  const id = 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const newEv = {
    id, emoji: '➕', label: 'Nuevo evento', color: '#64748B',
    startTime: '08:00', duration: 30, type: 'colectivo', auto: false,
    needsConfirm: false, visibleParents: true, visibleDirector: true,
    days: [1,2,3,4,5,6], active: true
  };
  _getScheduleConfig().splice(index, 0, newEv);
  _saveScheduleConfig();
  openScheduleConfig();
  initRoutine();
  safeToast('Evento insertado — configúralo', 'success');
}

export function clearDailyOverrides() {
  const all = _loadDailyOverrides();
  delete all[_getDailyKey()];
  _saveDailyOverrides(all);
  _syncScheduleToDb();
  initRoutine();
  safeToast('Rutina de hoy restaurada', 'success');
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// QUICK GROUP EVENT
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function routineQuickGroup(eventId) {
  const classroom = AppState.get('classroom');
  const allStudents = AppState.get('students') || [];
  const today = _today();

  // Regla 6 — solo dentro del horario del aula
  const _nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  if (_nowMin < 5 * 60 || _nowMin >= 22 * 60) { safeToast('Regla 6: solo se pueden marcar rutinas de 05:00 a 22:00', 'warning'); return; }

  const attendance = await MaestraApi.getAttendance(classroom.id, today);
  // Regla 2 — sin asistencia tomada no se marca a nadie
  if (!attendance || attendance.length === 0) { safeToast('Regla 2: primero pasa asistencia del día', 'warning'); return; }
  const presentStudentIds = new Set(attendance.filter(a => ['present', 'late'].includes(a.status)).map(a => a.student_id));
  const students = allStudents.filter(s => presentStudentIds.has(s.id));
  // Regla 1 — solo se marcan alumnos presentes
  if (students.length === 0) { safeToast('No hay alumnos presentes para marcar', 'warning'); return; }

  const EVENT_MAP = {
    breakfast: { field: 'food', foodKey: 'breakfast', value: 'todo', label: 'Desayuno' },
    lunch: { field: 'food', foodKey: 'lunch', value: 'todo', label: 'Almuerzo' },
    snack: { field: 'food', foodKey: 'snack', value: 'todo', label: 'Merienda' },
    handwash: { field: '_group', value: 'handwash', label: 'Lavado de manos' },
    toothbrush: { field: '_group', value: 'toothbrush', label: 'Cepillado dental' },
    activity: { field: '_group', value: 'activity', label: 'Actividad educativa' },
    playground: { field: '_group', value: 'playground', label: 'Salida al patio' },
    welcome: { field: '_group', value: 'activity', label: 'Bienvenida' },
    departure: { field: '_group', value: 'activity', label: 'Salida' },
    sleep_start: { field: '_sleep', value: 'start', label: 'Iniciar siesta' },
    sleep_end: { field: '_sleep', value: 'end', label: 'Terminar siesta' },
    bathroom: { field: '_group', value: 'bath', label: 'Baño' },
    diaper_change: { field: '_group', value: 'diaper_change', label: 'Cambio de pañal' },
    poop_gr: { field: '_group', value: 'diaper', subtype: 'soiled', label: 'Popó' },
    milk_gr: { field: '_group', value: 'milk', label: 'Biberón' }
  };

  const ev = EVENT_MAP[eventId];
  if (!ev) return;

  // "Baño" y "Cambio pañal" comparten el mismo botón según el nivel: usa el
  // tipo real configurado para el nivel (infantiles = diaper_change).
  const levelQuickDef = _getLevelCollectiveQuick().find(q => q.id === eventId);
  if (levelQuickDef?.eventType && ev.field === '_group' && levelQuickDef.eventType !== ev.value) {
    ev.value = levelQuickDef.eventType;
    if (levelQuickDef.label) ev.label = levelQuickDef.label;
  }

  const catalogEvent = await RoutineCatalog.findEvent({ legacyKey: _legacyKeyForEvent(ev) });
  const occurrenceId = crypto.randomUUID?.() || Math.random().toString(36).substr(2, 12);
  const nowIso = new Date().toISOString();
  const enrich = (base) => ({
    ...base,
    origin: 'colectivo',
    occurrence_id: occurrenceId,
    ...(catalogEvent ? { event_id: catalogEvent.id } : {})
  });

  // Regla 7 — las acciones masivas se confirman antes de marcar
  if (students.length > 5 && !confirm(`¿Marcar "${ev.label}" para ${students.length} alumnos presentes?`)) {
    return;
  }

  try {
    let markedCount = 0;
    for (const s of students) {
      if (_isDuplicate(s.id, eventId)) continue;
      const payload = { student_id: s.id, classroom_id: classroom.id, date: today, created_at: nowIso };
      if (ev.field === 'food') {
        let currentFood = {};
        try { currentFood = JSON.parse(_logsMap[s.id]?.food || '{}'); } catch {}
        currentFood[ev.foodKey] = ev.value;
        currentFood._times = { ...(currentFood._times || {}), [ev.foodKey]: nowIso };
        payload.food = JSON.stringify(currentFood);
      } else if (ev.field === '_sleep') {
        payload.infant_event = enrich({ type: 'sleep', label: ev.value === 'end' ? 'Terminar siesta' : 'Iniciar siesta', start_time: nowIso, end_time: ev.value === 'end' ? nowIso : null });
      } else if (ev.field === '_group') {
        payload.infant_event = enrich({ type: ev.value, subtype: ev.subtype, label: ev.label });
      }
      await MaestraApi.upsertDailyLog(payload);
      markedCount++;
    }
    safeToast(markedCount > 0 ? `${ev.label} registrado para ${markedCount} alumno(s)!` : `${ev.label} ya estaba registrado hoy (Regla 3)`, markedCount > 0 ? 'success' : 'warning');
    await initRoutine();
  } catch (err) {
    safeToast('Error al registrar evento grupal', 'error');
  }
}

function _legacyKeyForEvent(ev) {
  if (ev.field === '_sleep') return ev.value === 'end' ? 'infant:sleep_end' : 'infant:sleep';
  const map = {
    handwash: 'infant:handwash',
    toothbrush: 'infant:toothbrush',
    activity: 'infant:activity',
    playground: 'infant:playground',
    bath: 'infant:bath',
    diaper: ev.subtype === 'soiled' ? 'infant:diaper:soiled' : 'infant:diaper:wet',
    diaper_change: 'infant:diaper_change',
    milk: 'infant:milk'
  };
  return map[ev.value];
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// RUTINAS DEL AULA — MARCADO COLECTIVO DESDE EL CATÁLOGO AMPLIO (10 reglas)
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function markWholeClassRoutine(routineId) {
  const routine = _getWholeClassRoutines().find(r => r.id === routineId);
  if (!routine) return;

  // Regla 9 — solo la maestra autorizada del aula
  const user = AppState.get('user') || {};
  const profile = AppState.get('profile') || {};
  if (profile.role && profile.role !== 'maestra') { safeToast('Regla 9: solo la maestra puede marcar rutinas del aula', 'warning'); return; }

  const classroom = AppState.get('classroom');
  if (!classroom?.id) { safeToast('Aula no disponible', 'warning'); return; }
  const allStudents = AppState.get('students') || [];
  const today = _today();

  // Regla 6 — solo dentro del horario del aula
  const _nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  if (_nowMin < 5 * 60 || _nowMin >= 22 * 60) { safeToast('Regla 6: solo se pueden marcar rutinas de 05:00 a 22:00', 'warning'); return; }

  const attendance = await MaestraApi.getAttendance(classroom.id, today);
  // Regla 2 — sin asistencia tomada no se marca a nadie
  if (!attendance || attendance.length === 0) { safeToast('Regla 2: primero pasa asistencia del día', 'warning'); return; }
  const presentStudentIds = new Set(attendance.filter(a => ['present', 'late'].includes(a.status)).map(a => a.student_id));
  // Regla 1 — solo se marcan alumnos presentes
  const students = allStudents.filter(s => presentStudentIds.has(s.id));
  if (students.length === 0) { safeToast('Regla 1: no hay alumnos presentes para marcar', 'warning'); return; }

  // Regla 7 — las acciones masivas se confirman antes de marcar
  if (students.length > 5 && !confirm(`¿Marcar "${routine.label}" (${routine.cat}) para ${students.length} alumnos presentes?`)) {
    return;
  }

  // Pedir hora del evento (puede ser retroactiva)
  const timeRes = await _promptEventTime(routine.emoji, routine.label);
  if (!timeRes) return; // cancelado
  const { time: event_time, subtype: pickedSubtype } = timeRes;

  // Regla 4 y 10 — ocurrencia única y origen colectivo para auditoría
  const occurrenceId = crypto.randomUUID?.() || Math.random().toString(36).substr(2, 12);

  try {
    let markedCount = 0;
    const meta = _routineMetaFromLabel(routine.label);
    const eventSubtype = meta.type === 'diaper_change' ? pickedSubtype : meta.subtype;
    const eventLabel = meta.type === 'diaper_change'
      ? _diaperLabelWithSubtype(routine.label, eventSubtype)
      : routine.label;
    const repeatable = _isRepeatableLabel(routine.label) || routine.cat === 'Higiene';
    for (const s of students) {
      const alreadyMarked = !repeatable && (_logsMap[s.id]?.infant_data || []).some(
        e => e.type === meta.type && e.label === eventLabel
      );
      if (alreadyMarked) continue;
      const payload = {
        student_id: s.id,
        classroom_id: classroom.id,
        date: today,
        created_at: new Date().toISOString(),
        infant_event: {
          type: meta.type,
          ...(eventSubtype ? { subtype: eventSubtype } : {}),
          label: eventLabel,
          emoji: routine.emoji,
          category: routine.cat,
          occurrence_id: occurrenceId,
          origin: 'colectivo',
          event_time
        }
      };
      await MaestraApi.upsertDailyLog(payload);
      markedCount++;
    }
    safeToast(markedCount > 0
      ? `${routine.emoji} ${routine.label} marcado para ${markedCount} alumno(s)`
      : `${routine.label} ya estaba registrado hoy para todos (Regla 3)`,
      markedCount > 0 ? 'success' : 'warning');
    await initRoutine();
  } catch (err) {
    safeToast('Error al registrar la rutina del aula', 'error');
  }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// LEVEL 4 — MODAL INDIVIDUAL (ENHANCED)
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function _renderMilkModal(studentId, existingEvent) {
  const ev = existingEvent || {};
  return `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:380px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#0B63C7,#3B82F6)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">🍼</span>
            <div><h3 class="text-lg font-black text-white">Biberón</h3><p class="text-xs font-bold text-white/80">Registrar toma</p></div>
          </div>
          <button onclick="UI.Modal.close('milkModal')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4">
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Cantidad (onzas)</label>
          <div class="flex gap-2 mt-2">
            ${[1,2,3,4,5,6,8].map(oz => `
              <button onclick="document.getElementById('milkOz').value='${oz}';this.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('border-blue-500','bg-blue-50'));this.classList.add('border-blue-500','bg-blue-50')"
                class="flex-1 py-2 rounded-xl border-2 border-slate-100 font-black text-sm text-slate-600 ${ev.oz == oz ? 'border-blue-500 bg-blue-50' : ''}">${oz}</button>
            `).join('')}
          </div>
          <input type="number" id="milkOz" min="0" max="20" step="0.5" value="${ev.oz || ''}" placeholder="Otro valor"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400" inputmode="decimal">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Temperatura</label>
          <div class="grid grid-cols-4 gap-2 mt-2">
            ${TEMP_OPTIONS.map(t => `
              <button onclick="document.getElementById('milkTemp').value='${t.val}';this.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('border-blue-500','bg-blue-50'));this.classList.add('border-blue-500','bg-blue-50')"
                class="p-2 rounded-xl border-2 ${ev.temp === t.val ? 'border-blue-500 bg-blue-50' : 'border-slate-100'} text-center">
                <span class="text-lg block">${t.icon}</span>
                <span class="text-[8px] font-black text-slate-600 block">${t.label}</span>
              </button>
            `).join('')}
          </div>
          <input type="hidden" id="milkTemp" value="${ev.temp || ''}">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Hora</label>
          <input type="time" id="milkTime" value="${ev.time || new Date().toTimeString().slice(0,5)}"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Observaciones</label>
          <textarea id="milkNotes" rows="2" placeholder="Notas adicionales..."
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-xs focus:border-blue-400 outline-none">${safeEscapeHTML(ev.notes || '')}</textarea>
        </div>
        <button onclick="App._confirmMilk('${studentId}')" class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#0B63C7">Guardar Biberón</button>
      </div>
    </div>
  `;
}

function _renderMedModal(studentId, existingEvent) {
  const ev = existingEvent || {};
  return `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:380px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#EC4899,#F472B6)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">💊</span>
            <div><h3 class="text-lg font-black text-white">Medicamento</h3><p class="text-xs font-bold text-white/80">Registrar administración</p></div>
          </div>
          <button onclick="UI.Modal.close('medModal')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4">
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Nombre del medicamento</label>
          <input type="text" id="medName" value="${safeEscapeHTML(ev.name || '')}" placeholder="Ej: Ibuprofeno"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Dosis</label>
          <input type="text" id="medDose" value="${safeEscapeHTML(ev.dose || '')}" placeholder="Ej: 5ml cada 8 horas"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Hora</label>
          <input type="time" id="medTime" value="${ev.time || new Date().toTimeString().slice(0,5)}"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400">
        </div>
        <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50">
          <span class="text-sm font-bold text-slate-700">Autorización de padres</span>
          <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" id="medAuth" ${ev.authorized ? 'checked' : ''} class="sr-only peer">
            <div class="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
          </label>
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Observaciones</label>
          <textarea id="medNotes" rows="2" placeholder="Notas adicionales..."
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-xs focus:border-blue-400 outline-none">${safeEscapeHTML(ev.notes || '')}</textarea>
        </div>
        <button onclick="App._confirmMed('${studentId}')" class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#EC4899">Guardar Medicamento</button>
      </div>
    </div>
  `;
}

function _renderExtraEventModal(studentId) {
  return `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:380px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#EF4444,#F87171)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">⚠️</span>
            <div><h3 class="text-lg font-black text-white">Evento Extra</h3><p class="text-xs font-bold text-white/80">Registrar incidente o evento</p></div>
          </div>
          <button onclick="UI.Modal.close('extraEventModal')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4">
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Tipo de evento</label>
          <div class="grid grid-cols-2 gap-2 mt-2">
            ${EXTRA_EVENTS.map(ev => `
              <button onclick="document.getElementById('extraType').value='${ev.id}';this.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('border-blue-500','bg-blue-50'));this.classList.add('border-blue-500','bg-blue-50')"
                class="p-3 rounded-xl border-2 border-slate-100 text-center flex flex-col items-center gap-1">
                <span class="text-xl">${ev.icon}</span>
                <span class="text-[9px] font-black text-slate-600">${ev.label}</span>
              </button>
            `).join('')}
          </div>
          <input type="hidden" id="extraType" value="">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Descripción</label>
          <textarea id="extraDesc" rows="3" placeholder="Describe lo que sucedió..."
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-xs focus:border-blue-400 outline-none"></textarea>
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Hora del evento</label>
          <input type="time" id="extraTime" value="${_nowHHMM()}"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-red-400">
        </div>
        <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50">
          <span class="text-sm font-bold text-slate-700">Notificar a padres</span>
          <label class="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" id="extraNotify" class="sr-only peer">
            <div class="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
          </label>
        </div>
        <button onclick="App._confirmExtraEvent('${studentId}')" class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#EF4444">Guardar Evento</button>
      </div>
    </div>
  `;
}

function _renderTempModal(studentId) {
  return `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:360px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#EF4444,#F87171)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">🌡️</span>
            <div><h3 class="text-lg font-black text-white">Temperatura</h3><p class="text-xs font-bold text-white/80">Registrar temperatura corporal</p></div>
          </div>
          <button onclick="UI.Modal.close('tempModal')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4">
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Temperatura (°C)</label>
          <div class="flex gap-2 mt-2">
            ${[36.0,36.5,37.0,37.5,38.0,38.5,39.0,39.5,40.0].map(t => `
              <button onclick="document.getElementById('tempValue').value='${t}';this.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('border-red-500','bg-red-50'));this.classList.add('border-red-500','bg-red-50')"
                class="flex-1 py-2 rounded-xl border-2 border-slate-100 font-black text-xs text-slate-600">${t}</button>
            `).join('')}
          </div>
          <input type="number" id="tempValue" min="34" max="42" step="0.1" placeholder="Otro valor"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-red-400" inputmode="decimal">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Hora</label>
          <input type="time" id="tempTime" value="${new Date().toTimeString().slice(0,5)}"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-red-400">
        </div>
        <button id="tempSaveBtn" onclick="App._confirmTemp('${studentId}')"
          class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#EF4444">Guardar Temperatura</button>
      </div>
    </div>
  `;
}

export function _openTempModal(studentId) {
  UI.Modal.open('tempModal', _renderTempModal(studentId));
}

export async function _confirmTemp(studentId) {
  const btn = document.getElementById('tempSaveBtn');
  btn.disabled = true; btn.textContent = 'Guardando...';
  const classroom = AppState.get('classroom');
  const value = parseFloat(document.getElementById('tempValue')?.value);
  if (isNaN(value) || value < 34 || value > 42) { safeToast('Ingresa una temperatura válida (34-42°C)', 'warning'); btn.disabled = false; btn.textContent = 'Guardar Temperatura'; return; }
  const time = document.getElementById('tempTime')?.value || null;
  try {
    await MaestraApi.upsertDailyLog({
      student_id: studentId, classroom_id: classroom.id, date: _today(),
      infant_event: { type: 'temp', label: 'Temperatura', value, time, event_time: time }
    });
    safeToast('Temperatura registrada', 'success');
    UI.Modal.close('tempModal');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); btn.disabled = false; btn.textContent = 'Guardar Temperatura'; }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// SECCIONES COLAPSABLES DEL MODAL INDIVIDUAL
// Cada "campo de evento" (emocional, alimentación, siesta…) puede ocultarse
// o mostrarse para ganar espacio, sobre todo en móvil. El estado queda
// guardado por maestra en localStorage: al reabrir (hoy o mañana) cada
// sección aparece como ella lo dejó.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const SR_SEC_KEY = 'msc_sr_sections_v1';
const SR_SEC_IDS = ['timeline', 'aula', 'mood', 'food', 'nap', 'milk', 'activities', 'hygiene', 'health', 'extra', 'behavior', 'note'];

function _srReadSecState() {
  try {
    const v = JSON.parse(localStorage.getItem(SR_SEC_KEY) || 'null');
    return (v && typeof v === 'object') ? v : {};
  } catch { return {}; }
}
function _srIsOpen(id, defOpen) {
  const st = _srReadSecState();
  return typeof st[id] === 'boolean' ? st[id] : !!defOpen;
}
function _srWriteSecState(st) { try { localStorage.setItem(SR_SEC_KEY, JSON.stringify(st)); } catch {} }

/** Muestra/oculta TODAS las categorías de rutinas del aula en el modal individual */
export function _srToggleAulaAll() {
  const box = document.getElementById('srAulaRoutines');
  const btn = document.getElementById('srAulaShowAllBtn');
  if (!box) return;
  const collapsed = box.classList.toggle('sr-aula-collapsed');
  if (btn) btn.textContent = collapsed ? 'Ver todo' : 'Ver menos';
  if (!collapsed) {
    box.querySelectorAll('.sr-evchip').forEach(c => { c.style.display = ''; });
  }
}

/** Filtra la línea del tiempo del modal individual por origen (all/aula/individual) */
export function _srTimelineFilter(kind) {
  const list = document.getElementById('srTimelineList');
  if (!list) return;
  list.querySelectorAll('.sr-tl-item').forEach(item => {
    const origin = item.getAttribute('data-tl-origin');
    item.style.display = (kind === 'all' || origin === kind) ? '' : 'none';
  });
  document.querySelectorAll('#srTlFilters .sr-tl-chip').forEach(btn => {
    btn.classList.toggle('sr-tl-chip--on', btn.getAttribute('data-tl-filter') === kind);
  });
}

/** Abre/cierra UNA sección del modal individual y persiste el estado */
export function _srToggleSec(id) {
  const head = document.querySelector(`#studentRoutineModal [data-sr-head="${id}"]`);
  const body = document.querySelector(`#studentRoutineModal [data-sr-body="${id}"]`);
  if (!body) return;
  const opening = body.style.display === 'none';
  body.style.display = opening ? '' : 'none';
  if (head) { head.classList.toggle('sr-collapsed', !opening); head.setAttribute('aria-expanded', String(opening)); }
  const st = _srReadSecState(); st[id] = opening; _srWriteSecState(st);
  _srSyncExpandBtn();
}

/** Abre o cierra TODAS las secciones del modal individual */
export function _srToggleAll(open) {
  const st = _srReadSecState();
  SR_SEC_IDS.forEach(id => { st[id] = !!open; });
  _srWriteSecState(st);
  document.querySelectorAll('#studentRoutineModal [data-sr-body]').forEach(b => { b.style.display = open ? '' : 'none'; });
  document.querySelectorAll('#studentRoutineModal [data-sr-head]').forEach(h => {
    h.classList.toggle('sr-collapsed', !open);
    h.setAttribute('aria-expanded', String(!!open));
  });
  _srSyncExpandBtn();
}

/** Sincroniza el estado (habilitado/atenuado) de los botones Expandir/Contraer todo */
function _srSyncExpandBtn() {
  const bodies = [...document.querySelectorAll('#studentRoutineModal [data-sr-body]')];
  if (!bodies.length) return;
  const allOpen = bodies.every(b => b.style.display !== 'none');
  const allClosed = bodies.every(b => b.style.display === 'none');
  document.getElementById('srExpandAllBtn')?.classList.toggle('sr-tool-off', allOpen);
  document.getElementById('srCollapseAllBtn')?.classList.toggle('sr-tool-off', allClosed);
}

// ────────────────────────────────────────────────────────────────
// LÍNEA DEL TIEMPO UNIFICADA — reúne TODOS los registros del día del alumno:
// ánimo, comidas, siesta, eventos individuales (biberón, medicamento,
// temperatura, pañal, salud…) y los eventos/rutinas del aula que se marcaron
// para él (tanto en grupo como individualmente). Cada registro indica su
// origen (Aula / Individual) para que la maestra vea de dónde salió.
// ────────────────────────────────────────────────────────────────
const TIMELINE_TYPE_META = {
  mood:           { emoji: '😊', color: '#3B82F6', group: 'Emocional' },
  breakfast:      { emoji: '🍞', color: '#FF8A00', group: 'Alimentación' },
  lunch:          { emoji: '🍽️', color: '#28B54D', group: 'Alimentación' },
  snack:          { emoji: '🍎', color: '#F59E0B', group: 'Alimentación' },
  nap:            { emoji: '😴', color: '#8B5CF6', group: 'Descanso' },
  sleep:          { emoji: '😴', color: '#8B5CF6', group: 'Descanso' },
  milk:           { emoji: '🍼', color: '#0B63C7', group: 'Alimentación' },
  activity:       { emoji: '🎨', color: '#7C3AED', group: 'Actividades' },
  sensorial:      { emoji: '🔬', color: '#6366F1', group: 'Actividades' },
  playground:     { emoji: '🌳', color: '#16A34A', group: 'Actividades' },
  handwash:       { emoji: '🧼', color: '#0B63C7', group: 'Higiene' },
  toothbrush:     { emoji: '🪥', color: '#06B6D4', group: 'Higiene' },
  bath:           { emoji: '🚿', color: '#28B54D', group: 'Higiene' },
  diaper:         { emoji: '💩', color: '#FF8A00', group: 'Higiene' },
  diaper_change:  { emoji: '🧷', color: '#94A3B8', group: 'Higiene' },
  temp:           { emoji: '🌡️', color: '#EF4444', group: 'Salud' },
  med:            { emoji: '💊', color: '#EC4899', group: 'Salud' },
  health:         { emoji: '🤒', color: '#6366F1', group: 'Salud' },
  incident:       { emoji: '🤕', color: '#EF4444', group: 'Salud' },
  behavior:       { emoji: '📋', color: '#F59E0B', group: 'Conducta' },
  note:           { emoji: '📝', color: '#64748B', group: 'Nota' }
};

/** Emoji correcto para un evento de infant_data (pañal usa subtype). */
function _timelineEmoji(ev) {
  if (ev.type === 'diaper') {
    if (ev.subtype === 'soiled') return '💩';
    if (ev.subtype === 'wet') return '💧';
    return '🧼';
  }
  if (ev.type === 'diaper_change') {
    if (ev.subtype === 'soiled') return '💩';
    if (ev.subtype === 'wet') return '💧';
    return '🧷';
  }
  return ev.emoji || TIMELINE_TYPE_META[ev.type]?.emoji || '📋';
}

/** Construye la lista cronológica completa de eventos del día del alumno. */
function _buildStudentTimeline(log, events, currentFood) {
  const all = [];
  const push = (o) => all.push(o);

  if (log?.mood) {
    const m = MOOD_OPTIONS.find(x => x.val === log.mood);
    push({ emoji: m?.emoji || '😐', label: 'Ánimo: ' + (m?.label || log.mood), time: log.created_at, color: TIMELINE_TYPE_META.mood.color, type: 'mood', editable: false, origin: 'individual' });
  }
  const mealTimes = currentFood._times || {};
  if (currentFood.breakfast) push({ emoji: '🍞', label: 'Desayuno: ' + (foodOptLabel(currentFood.breakfast)), time: mealTimes.breakfast || null, color: TIMELINE_TYPE_META.breakfast.color, type: 'food_breakfast', editable: false, origin: 'individual' });
  if (currentFood.lunch)     push({ emoji: '🍽️', label: 'Almuerzo: ' + (foodOptLabel(currentFood.lunch)), time: mealTimes.lunch || null, color: TIMELINE_TYPE_META.lunch.color, type: 'food_lunch', editable: false, origin: 'individual' });
  if (currentFood.snack)     push({ emoji: '🎁', label: 'Merienda: ' + (foodOptLabel(currentFood.snack)), time: mealTimes.snack || null, color: TIMELINE_TYPE_META.snack.color, type: 'food_snack', editable: false, origin: 'individual' });
  if (log?.nap) push({ emoji: '😴', label: 'Siesta: ' + ({ si: 'Durmió', no: 'No durmió', poco: 'Poco', excelente: 'Excelente' }[log.nap] || log.nap), time: null, color: TIMELINE_TYPE_META.nap.color, type: 'nap', editable: false, origin: 'individual' });

  const sleepIvs = _sleepIntervals(log);

  events.forEach(ev => {
    if (ev.type === 'sleep') return;
    const meta = TIMELINE_TYPE_META[ev.type] || {};
    const isClassEvent = ev.origin === 'colectivo';
    push({
      emoji: _timelineEmoji(ev),
      label: ev.label || meta.group || ev.type,
      time: ev.created_at || ev.start_time || null,
      color: ev.color || meta.color || '#475569',
      id: ev.id,
      type: ev.type,
      subtype: ev.subtype,
      editable: true,
      origin: isClassEvent ? 'aula' : 'individual'
    });
  });

  sleepIvs.forEach(iv => {
    push({
      emoji: '😴',
      label: iv.open ? 'Siesta en curso' : 'Siesta',
      time: iv.start.toISOString(),
      color: TIMELINE_TYPE_META.sleep.color,
      id: iv.startEventId,
      type: 'sleep',
      editable: !!iv.startEventId,
      origin: iv.origin,
      duration: _fmtDuration(iv.minutes)
    });
  });

  if (log?.notes) push({ emoji: '📝', label: 'Nota: ' + log.notes.substring(0, 60) + (log.notes.length > 60 ? '…' : ''), time: log.created_at, color: TIMELINE_TYPE_META.note.color, type: 'note', editable: false, origin: 'individual' });

  all.sort((a, b) => {
    if (!a.time && !b.time) return 0;
    if (!a.time) return 1;
    if (!b.time) return -1;
    return new Date(a.time).getTime() - new Date(b.time).getTime();
  });
  return all;
}

function foodOptLabel(val) {
  return ({ todo: 'Todo', poco: 'Poco', nada: 'Nada', ayuda: 'Ayuda' })[val] || val;
}

export function openStudentRoutine(studentId) {
  try { studentId = decodeURIComponent(studentId); } catch {}
  const students = AppState.get('students') || [];
  const student = students.find(s => String(s.id) === String(studentId));
  if (!student) { safeToast('No se encontró el estudiante', 'error'); return; }
  // ⚠️ Si el estudiante ya fue retirado hoy, se bloquea el registro de rutina.
  const _exitedIds = AppState.get('exitedStudentIds');
  const isExited = !!(_exitedIds && typeof _exitedIds.has === 'function' && _exitedIds.has(String(studentId)));
  const log = _logsMap[studentId];
  let currentFood = {};
  if (log?.food) { try { currentFood = JSON.parse(log.food); } catch {} }
  const events = log?.infant_data || [];
  const sleepIvs = _sleepIntervals(log);
  const hasEvent = (type, subtype) => events.some(e => e.type === type && (!subtype || e.subtype === subtype));

  const mealLabels = { breakfast: '🍞 Desayuno', lunch: '🍽️ Almuerzo', snack: '🍎 Merienda' };
  const foodOptions = [
    { val: 'todo', icon: '✅', label: 'Todo' },
    { val: 'poco', icon: '🍽️', label: 'Poco' },
    { val: 'nada', icon: '❌', label: 'Nada' },
    { val: 'ayuda', icon: '🤝', label: 'Ayuda' }
  ];

  // —–—– Collect all registered events for the top summary —–—–
  const registeredBadges = [];
  if (log?.mood) {
    const mood = MOOD_OPTIONS.find(m => m.val === log.mood);
    if (mood) registeredBadges.push({ emoji: mood.emoji, label: mood.label, color: '#3B82F6' });
  }
  if (currentFood.breakfast) registeredBadges.push({ emoji: '🍞', label: 'Desayuno: ' + (foodOptions.find(f => f.val === currentFood.breakfast)?.label || currentFood.breakfast), color: '#FF8A00' });
  if (currentFood.lunch) registeredBadges.push({ emoji: '🍽️', label: 'Almuerzo: ' + (foodOptions.find(f => f.val === currentFood.lunch)?.label || currentFood.lunch), color: '#28B54D' });
  if (currentFood.snack) registeredBadges.push({ emoji: '🎁', label: 'Merienda: ' + (foodOptions.find(f => f.val === currentFood.snack)?.label || currentFood.snack), color: '#F59E0B' });
  if (log?.nap) registeredBadges.push({ emoji: '😴', label: 'Siesta', color: '#8B5CF6' });
  if (hasEvent('milk')) registeredBadges.push({ emoji: '🍼', label: 'Biberón', color: '#0B63C7' });
  if (hasEvent('activity')) registeredBadges.push({ emoji: '🎨', label: 'Actividad', color: '#7C3AED' });
  if (hasEvent('sensorial')) registeredBadges.push({ emoji: '🔬', label: 'Sensorial', color: '#6366F1' });
  if (hasEvent('playground')) registeredBadges.push({ emoji: '🌳', label: 'Patio', color: '#16A34A' });
  if (hasEvent('handwash')) registeredBadges.push({ emoji: '🧼', label: 'Lavado', color: '#0B63C7' });
  if (hasEvent('toothbrush')) registeredBadges.push({ emoji: '🪥', label: 'Cepillado', color: '#06B6D4' });
  if (hasEvent('diaper', 'soiled')) registeredBadges.push({ emoji: '💩', label: 'Popó', color: '#FF8A00' });
  if (hasEvent('diaper', 'wet')) registeredBadges.push({ emoji: '💧', label: 'Pipí', color: '#0B63C7' });
  if (hasEvent('bath')) registeredBadges.push({ emoji: '🚽', label: 'Baño', color: '#28B54D' });
  if (hasEvent('temp')) registeredBadges.push({ emoji: '🌡️', label: 'Temperatura', color: '#EF4444' });
  if (hasEvent('med')) registeredBadges.push({ emoji: '💊', label: 'Medicamento', color: '#EC4899' });
  if (hasEvent('behavior')) registeredBadges.push({ emoji: '📋', label: 'Conducta', color: '#F59E0B' });
  if (log?.notes) registeredBadges.push({ emoji: '📝', label: 'Nota', color: '#64748B' });

  // —–—– Contadores de estado para los badges de cada sección —–—–
  const _nBy = (fn) => events.filter(fn).length;
  const nMilk     = _nBy(e => e.type === 'milk');
  const nAct      = _nBy(e => ['activity', 'sensorial', 'playground', 'handwash', 'toothbrush'].includes(e.type));
  const nHyg      = _nBy(e => e.type === 'diaper' || e.type === 'bath' || e.type === 'diaper_change');
  const nHealth   = _nBy(e => e.type === 'temp' || e.type === 'med' || e.type === 'health');
  const nIncident = _nBy(e => e.type === 'incident');
  const nBehavior = _nBy(e => e.type === 'behavior');
  const foodCount = ['breakfast', 'lunch', 'snack'].filter(k => currentFood[k]).length;

  // —–—– Helper: sección colapsable con badge de estado —–—–
  // badge: { text, ok } — ok pinta el badge en verde (registrado/completo)
  // defOpen: estado por defecto la PRIMERA vez (después manda localStorage)
  const section = (id, title, content, badge, defOpen = false) => {
    const open = _srIsOpen(id, defOpen);
    const badgeHTML = badge ? `<span class="sr-sec-badge${badge.ok ? ' sr-ok' : ''}">${badge.text}</span>` : '';
    return `
      <div class="sr-sec">
        <button type="button" class="sr-sec-head${open ? '' : ' sr-collapsed'}" data-sr-head="${id}"
          onclick="App._srToggleSec('${id}')" aria-expanded="${open}">
          <svg class="sr-sec-chev" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
          <span class="sr-sec-title">${title}</span>
          ${badgeHTML}
        </button>
        <div class="sr-sec-body" data-sr-body="${id}" style="${open ? '' : 'display:none'}">${content}</div>
      </div>
    `;
  };

  // —–—– Helper: button with registered detection —–—–
  const chipBtn = (onclick, emoji, label, isRegistered, regColor = '#28B54D', count = 0) => `
    <button onclick="${onclick}"
      class="p-2 rounded-xl border-2 ${isRegistered ? 'border-green-400 bg-green-50' : 'border-slate-100 bg-white'} flex flex-col items-center gap-0.5 active:scale-95 transition-all"
      style="${isRegistered ? 'box-shadow:0 0 0 2px rgba(34,197,94,0.15)' : ''}">
      <span class="text-lg">${emoji}</span>
      <span class="text-[7px] font-black ${isRegistered ? 'text-green-700' : 'text-slate-500'} text-center leading-tight">${label}</span>
      ${count > 0 ? `<span class="text-[6px] font-black text-blue-500">✓</span>` : isRegistered ? '<span class="text-[6px] font-black text-green-500">✓</span>' : ''}
    </button>
  `;

  const chipBtnNS = (onclick, emoji, label, isRegistered, note) => `
    <button onclick="${onclick}"
      class="flex-1 p-2.5 rounded-xl border-2 ${isRegistered ? 'border-green-400 bg-green-50' : 'border-slate-100 bg-white'} text-left active:scale-95 transition-all"
      style="${isRegistered ? 'box-shadow:0 0 0 2px rgba(34,197,94,0.15)' : ''}">
      <div class="flex items-center gap-2">
        <span class="text-base">${emoji}</span>
        <span class="text-[10px] font-black ${isRegistered ? 'text-green-700' : 'text-slate-600'}">${label}</span>
        ${isRegistered ? '<span class="ml-auto text-[8px] font-black text-green-500">✓</span>' : ''}
      </div>
      ${note ? `<div class="text-[8px] text-slate-400 mt-0.5 ml-7">${note}</div>` : ''}
    </button>
  `;

  const modalContent = `
    <div class="bg-white overflow-hidden" style="border-radius:32px">
      <!-- STUDENT HEADER -->
      <div class="p-5" style="background:linear-gradient(135deg,#28B54D,#239943)">
        <div class="flex items-center gap-4">
          <div class="sr-avatar">
            ${student.avatar_url ? `<img src="${safeUrl(student.avatar_url)}" alt="">` : `<span>${safeEscapeHTML((student.name || '?').charAt(0))}</span>`}
          </div>
          <div class="flex-1">
            <h3 class="text-lg font-black text-white">${safeEscapeHTML(student.name)}</h3>
            <p class="text-xs font-bold text-white/80">${safeEscapeHTML(student.p1_name || '—')}</p>
          </div>
          <button onclick="UI.Modal.close('studentRoutineModal')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

      <div class="p-4 sm:p-5 space-y-4 overflow-y-auto" id="sr-scroll" style="max-height:min(80vh,760px)">

        <!-- TOOLBAR: expandir/contraer todas las secciones -->
        <div class="sr-toolbar">
          <button type="button" id="srExpandAllBtn" onclick="App._srToggleAll(true)" class="sr-tool-btn">⤢ Expandir todo</button>
          <button type="button" id="srCollapseAllBtn" onclick="App._srToggleAll(false)" class="sr-tool-btn">⤡ Contraer todo</button>
          <span class="sr-tool-hint">Toca cada sección para abrir o cerrar</span>
        </div>

        ${isExited ? `
        <div class="rounded-2xl p-4 flex items-start gap-3" style="background:#FEE2E2;border:2px solid #FCA5A5">
          <span class="text-2xl">⚠️</span>
          <div>
            <p class="text-sm font-black text-red-700">Este estudiante ya fue retirado hoy</p>
            <p class="text-xs font-bold text-red-500 mt-0.5">No se puede registrar ni modificar rutina después de la salida. Los datos mostrados son solo de lectura.</p>
          </div>
        </div>` : ''}

        <!-- ───────── LÍNEA DE TIEMPO DE EVENTOS REGISTRADOS ───────── -->
        ${(() => {
          const allEvents = _buildStudentTimeline(log, events, currentFood);
          const nTimeline = allEvents.length;
          const nAula = allEvents.filter(e => e.origin === 'aula').length;
          const nIndiv = allEvents.filter(e => e.origin === 'individual').length;

          const body = (() => {
            if (!allEvents.length) return `
              <div class="sr-tl-empty">
                <span class="sr-tl-empty-ico">📭</span>
                <p>Sin eventos registrados hoy</p>
                <small>Marca rutinas del aula o eventos individuales y aparecerán aquí ordenados por hora.</small>
              </div>`;

            return `
              ${(() => {
                const lastRepeat = events.filter(e => e.type && e.type !== 'note').slice().sort((a, b) =>
                  new Date(a.created_at || a.start_time || 0) - new Date(b.created_at || b.start_time || 0)
                ).pop();
                if (!lastRepeat) return '';
                return `<button type="button" class="sr-repeat-btn" onclick="App._openRepeatEventModal('${studentId}','${encodeURIComponent(JSON.stringify({type:lastRepeat.type,subtype:lastRepeat.subtype||'',label:lastRepeat.label||lastRepeat.type,emoji:(_timelineEmoji(lastRepeat)||'')}))}')">
                  🔁 Repetir último: ${_timelineEmoji(lastRepeat)} ${safeEscapeHTML(lastRepeat.label || lastRepeat.type)}
                </button>`;
              })()}
              <div class="sr-tl-filters" id="srTlFilters">
                <button type="button" class="sr-tl-chip sr-tl-chip--on" data-tl-filter="all" onclick="App._srTimelineFilter('all')">Todo <b>${allEvents.length}</b></button>
                <button type="button" class="sr-tl-chip" data-tl-filter="aula" onclick="App._srTimelineFilter('aula')">🏫 Del aula <b>${nAula}</b></button>
                <button type="button" class="sr-tl-chip" data-tl-filter="individual" onclick="App._srTimelineFilter('individual')">👤 Individual <b>${nIndiv}</b></button>
              </div>
              <div class="sr-tl" id="srTimelineList">
                ${allEvents.map((ev, i) => `
                  <div class="sr-tl-item" data-tl-origin="${ev.origin}" style="--tl-color:${ev.color}">
                    <div class="sr-tl-rail">
                      <span class="sr-tl-dot">${ev.emoji}</span>
                      ${i < allEvents.length - 1 ? '<span class="sr-tl-line"></span>' : ''}
                    </div>
                    <div class="sr-tl-card">
                      <div class="sr-tl-card-top">
                        <span class="sr-tl-label">${safeEscapeHTML(ev.label)}</span>
                        <span class="sr-tl-origin ${ev.origin === 'aula' ? 'sr-tl-origin--aula' : 'sr-tl-origin--indiv'}">
                          ${ev.origin === 'aula' ? '🏫 Aula' : '👤 Individual'}
                        </span>
                      </div>
                      <div class="sr-tl-card-bot">
                        <span class="sr-tl-time">${ev.time ? '🕒 ' + _fmtTime(ev.time) : 'Sin hora'}${ev.duration ? ' · ⏱ ' + ev.duration : ''}</span>
                        ${ev.editable && ev.id ? `
                          <span class="sr-tl-actions">
                            <button class="sr-act-repeat" onclick="App._openRepeatEventModal('${studentId}','${encodeURIComponent(JSON.stringify({type:ev.type,subtype:ev.subtype||'',label:ev.label||ev.type,emoji:ev.emoji||''}))}')" title="Repetir este evento">🔁</button>
                            <button class="sr-act-edit" onclick="App._editEventTime('${studentId}','${ev.id}')" title="Editar hora">✏️</button>
                            <button class="sr-act-delete" onclick="App.deleteInfantEvent('${studentId}','${ev.id}')" title="Eliminar evento">🗑️</button>
                          </span>` : ''}
                      </div>
                    </div>
                  </div>
                `).join('')}
              </div>`;
          })();

          return section('timeline', '🕒 Línea del Tiempo', body,
            { text: `${nTimeline} reg.`, ok: nTimeline > 0 }, true);
        })()}

        <!-- ───────── ELEGIR EVENTO DEL AULA PARA ESTE ESTUDIANTE ───────── -->
        ${(() => {
          const schedule = _getSchedule();
          const routines = _getWholeClassRoutines();
          const norm = (s) => String(s || '').trim().toLowerCase();
          const hasLabel = (lbl) => events.some(e => norm(e.label) === norm(lbl));

          const chip = (onclick, emoji, label, time, isReg) => `
            <button data-evname="${safeEscapeHTML(norm(label))}" onclick="${onclick}"
              class="sr-evchip p-2 rounded-xl border-2 ${isReg ? 'border-green-400 bg-green-50' : 'border-slate-100 bg-white'} flex flex-col items-center gap-0.5 active:scale-95 transition-all">
              <span class="text-lg">${emoji || '📋'}</span>
              <span class="text-[7px] font-black ${isReg ? 'text-green-700' : 'text-slate-500'} text-center leading-tight">${safeEscapeHTML((label || '').substring(0, 16))}</span>
              ${time ? `<span class="text-[6px] font-bold text-slate-400">${_fmtTimeShort(time)}</span>` : ''}
              ${isReg ? '<span class="text-[6px] font-black text-green-500">✓</span>' : ''}
            </button>`;

          const schedChips = schedule.map(ev => chip(
            `App._addScheduleEventToStudent('${studentId}','${safeEscapeHTML(ev.id || ev.label)}')`,
            ev.emoji, ev.label, ev.startTime, hasLabel(ev.label)
          )).join('');

          const routineBlocks = [...new Set(routines.map(r => r.cat))].map(cat => `
            <div class="mt-2 sr-aula-cat">
              <p class="text-[9px] font-black text-slate-400 uppercase tracking-wide mb-1.5">${safeEscapeHTML(cat)}</p>
              <div class="grid grid-cols-4 gap-1.5">
                ${routines.filter(r => r.cat === cat).map(r => chip(
                  `App._addClassRoutineToStudent('${studentId}','${r.id}')`,
                  r.emoji, r.label, null, hasLabel(r.label)
                )).join('')}
              </div>
            </div>`).join('');

          const totalAula = schedule.length + routines.length;
          const marcadosAula = schedule.filter(ev => hasLabel(ev.label)).length
            + routines.filter(r => hasLabel(r.label)).length;

          const body = `
            <div class="sr-aula-bar">
              <input id="srEvSearch" placeholder="🔍 Buscar evento del aula..." oninput="App._filterStudentEvents(this.value)"
                class="sr-aula-search">
              <button type="button" id="srAulaShowAllBtn" class="sr-aula-toggle" onclick="App._srToggleAulaAll()">Ver todo</button>
            </div>
            <div class="sr-aula-count">
              <span class="sr-aula-count-chip sr-ok">✓ ${marcadosAula} marcados</span>
              <span class="sr-aula-count-chip">${totalAula} disponibles</span>
            </div>
            <div class="sr-aula-block">
              <p class="text-[9px] font-black text-slate-400 uppercase tracking-wide mb-1.5">⏰ Horario del Aula</p>
              <div class="grid grid-cols-4 gap-1.5">${schedChips || '<p class="col-span-4 text-[10px] text-slate-300 italic">Sin bloques configurados</p>'}</div>
            </div>
            <div class="sr-aula-block">
              <p class="text-[9px] font-black text-slate-400 uppercase tracking-wide mb-1.5">🎨 Rutinas del Aula</p>
              <div class="sr-aula-routines sr-aula-collapsed" id="srAulaRoutines">${routineBlocks || '<p class="text-[10px] text-slate-300 italic">Sin rutinas para este nivel</p>'}</div>
            </div>`;
          return section('aula', '🏫 Eventos del Aula', body,
            { text: `${marcadosAula}/${totalAula}`, ok: marcadosAula > 0 }, true);
        })()}

        <!-- ───────── ESTADO EMOCIONAL ───────── -->
        ${section('mood', '😊 Estado Emocional', `
          <div class="grid grid-cols-4 gap-1.5">
            ${MOOD_OPTIONS.map(m => `
              <button onclick="App.setStudentMood('${studentId}','${m.val}')"
                class="p-2 rounded-xl border-2 ${log?.mood === m.val ? 'border-green-400 bg-green-50' : 'border-slate-100 bg-white'} text-center active:scale-95 transition-all"
                style="${log?.mood === m.val ? 'box-shadow:0 0 0 2px rgba(34,197,94,0.15)' : ''}">
                <span class="text-xl block">${m.emoji}</span>
                <span class="text-[7px] font-black ${log?.mood === m.val ? 'text-green-700' : 'text-slate-500'} block">${m.label}</span>
                ${log?.mood === m.val ? '<span class="text-[6px] font-black text-green-500">✓</span>' : ''}
              </button>
            `).join('')}
          </div>
        `, log?.mood ? { text: MOOD_OPTIONS.find(m => m.val === log.mood)?.emoji + ' ✓', ok: true } : { text: 'Pendiente', ok: false }, true)}

        <!-- ───────── ALIMENTACIÓN ───────── -->
        ${section('food', '🍽️ Alimentación', `
          <div class="space-y-2">
            ${['breakfast', 'lunch', 'snack'].map(mealKey => {
              const currentVal = currentFood[mealKey] || '';
              return `
                <div class="rounded-xl border ${currentVal ? 'border-green-200 bg-green-50/30' : 'border-slate-100'} p-3">
                  <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-black text-slate-700">${mealLabels[mealKey]}</span>
                    ${currentVal ? `<span class="text-[9px] font-bold px-2 py-0.5 rounded-full ${currentVal === 'todo' ? 'bg-green-100 text-green-700' : currentVal === 'poco' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'}">${foodOptions.find(f => f.val === currentVal)?.label || currentVal}</span>` : '<span class="text-[9px] font-bold text-slate-300">Pendiente</span>'}
                  </div>
                  <div class="grid grid-cols-4 gap-1.5">
                    ${foodOptions.map(fo => `
                      <button onclick="App.setStudentFood('${studentId}','${fo.val}','${mealKey}')"
                        class="py-2 rounded-xl border-2 ${currentVal === fo.val ? 'border-green-400 bg-green-50' : 'border-slate-100 bg-white'} text-center active:scale-95 transition-all">
                        <span class="text-base">${fo.icon}</span>
                        <span class="text-[7px] font-black ${currentVal === fo.val ? 'text-green-700' : 'text-slate-500'} block">${fo.label}</span>
                      </button>
                    `).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `, { text: `${foodCount}/3 comidas`, ok: foodCount === 3 }, true)}

        <!-- ───────── CICLO DE SUEÑO ───────── -->
        ${section('nap', '😴 Ciclo de Sueño', `
          <div class="grid grid-cols-4 gap-1.5">
            ${[
              { val: 'si', label: 'Dormido', icon: '😴' }, { val: 'no', label: 'No durmió', icon: '🌅' },
              { val: 'poco', label: 'Se despertó', icon: '⏰' }, { val: 'excelente', label: 'Excelente', icon: '⭐' }
            ].map(n => `
              <button onclick="App.setStudentNap('${studentId}','${n.val}')"
                class="p-2 rounded-xl border-2 ${log?.nap === n.val ? 'border-green-400 bg-green-50' : 'border-slate-100 bg-white'} text-center active:scale-95 transition-all"
                style="${log?.nap === n.val ? 'box-shadow:0 0 0 2px rgba(34,197,94,0.15)' : ''}">
                <span class="text-base">${n.icon}</span>
                <span class="text-[8px] font-black ${log?.nap === n.val ? 'text-green-700' : 'text-slate-600'} block">${n.label}</span>
                ${log?.nap === n.val ? '<span class="text-[6px] font-black text-green-500">✓</span>' : ''}
              </button>
            `).join('')}
          </div>
          ${_sleepMap[studentId] ? `
          <button onclick="App.routineWakeStudent('${studentId}')"
            class="mt-2 w-full p-2.5 rounded-xl text-white font-black text-[10px] uppercase flex items-center justify-center gap-2" style="background:#7c3aed">
            <span>☀️</span> Despertar
          </button>` : ''}
          ${sleepIvs.length ? `
          <div class="mt-2 rounded-xl border border-purple-100 bg-purple-50 p-2.5 space-y-1">
            <div class="flex items-center justify-between">
              <span class="text-[10px] font-black text-purple-700">😴 Sueño del día</span>
              <span class="text-[10px] font-black text-purple-700">${_fmtDuration(sleepIvs.reduce((a, iv) => a + iv.minutes, 0))}</span>
            </div>
            ${sleepIvs.map(iv => `
              <div class="flex items-center justify-between text-[9px] font-bold text-purple-600">
                <span>${_fmtTime(iv.start)} → ${iv.open ? 'en curso' : _fmtTime(iv.end)}</span>
                <span>${_fmtDuration(iv.minutes)}</span>
              </div>`).join('')}
          </div>` : ''}
        `, log?.nap ? { text: '✓', ok: true } : { text: 'Pendiente', ok: false })}

        <!-- ───────── BIBERÓN ───────── -->
        ${section('milk', '🍼 Biberón', `
          <button onclick="App._openMilkModal('${studentId}')"
            class="w-full p-3 rounded-xl border-2 ${hasEvent('milk') ? 'border-green-300 bg-green-50' : 'border-slate-100 bg-white'} flex items-center gap-3 text-left hover:border-blue-200 transition-all">
            <span class="text-xl">🍼</span>
            <div class="flex-1">
              <div class="text-xs font-black ${hasEvent('milk') ? 'text-green-700' : 'text-slate-700'}">${hasEvent('milk') ? 'Registrar otro Biberón' : 'Registrar Biberón'}</div>
              <div class="text-[10px] text-slate-400">Onzas, temperatura y hora</div>
            </div>
            ${hasEvent('milk') ? '<span class="text-[10px] font-black text-green-600 mr-1">✓</span>' : ''}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
          </button>
          ${nMilk > 0 ? `
          <div class="mt-2 space-y-1">
            ${events.filter(e => e.type === 'milk').map(evt => `
              <div class="flex items-center gap-2 p-2 rounded-lg bg-blue-50 text-[10px]">
                <span>🍼</span>
                <span class="font-bold text-blue-700">${evt.oz ? evt.oz + ' oz' : ''}</span>
                ${evt.temp ? `<span class="text-blue-500">· ${TEMP_OPTIONS.find(t => t.val === evt.temp)?.label || evt.temp}</span>` : ''}
                <span class="ml-auto text-blue-400">${evt.created_at ? _fmtTime(evt.created_at) : ''}</span>
              </div>
            `).join('')}
          </div>` : ''}
        `, nMilk > 0 ? { text: `${nMilk} reg.`, ok: true } : { text: 'Pendiente', ok: false })}

        <!-- ───────── ACTIVIDADES — nivel-aware ───────── -->
        ${(() => {
          const lc = _getLevelCategory();
          const noHandwash = lc === 'primary';
          return section('activities', '🎨 Actividades', `
            <div class="grid grid-cols-3 gap-1.5">
              ${chipBtn("App.addStudentEvent('" + studentId + "','activity')", '🎨', 'Actividad', hasEvent('activity'))}
              ${chipBtn("App.addStudentEvent('" + studentId + "','sensorial')", '🔬', 'Sensorial', hasEvent('sensorial'))}
              ${chipBtn("App.addStudentEvent('" + studentId + "','playground')", '🌳', 'Patio', hasEvent('playground'))}
              ${!noHandwash ? chipBtn("App.addStudentEvent('" + studentId + "','handwash')", '🧼', 'Lavado manos', hasEvent('handwash')) : ''}
              ${!noHandwash ? chipBtn("App.addStudentEvent('" + studentId + "','toothbrush')", '🪥', 'Cepillado', hasEvent('toothbrush')) : ''}
            </div>
          `, nAct > 0 ? { text: `${nAct} reg.`, ok: true } : { text: 'Pendiente', ok: false });
        })()}

        <!-- ───────── HIGIENE — filtrado por nivel ───────── -->
        ${(() => {
          const lc = _getLevelCategory();
          const allowed = new Set(LEVEL_INDIV_IDS[lc] || []);
          const cnt = (fn) => events.filter(fn).length;
          const nPoop = cnt(e => e.type === 'diaper' && e.subtype === 'soiled');
          const nPee = cnt(e => e.type === 'diaper' && e.subtype === 'wet');
          const nToilet = cnt(e => e.type === 'bath');
          const nDiaper = cnt(e => e.type === 'diaper_change');
          const nBottle = cnt(e => e.type === 'milk');
          const chips = [];
          if (allowed.has('poop'))   chips.push(chipBtn("App.addStudentEvent('" + studentId + "','poop')", '💩', 'Popó', nPoop > 0, '#28B54D', nPoop));
          if (allowed.has('pee'))    chips.push(chipBtn("App.addStudentEvent('" + studentId + "','pee')", '💧', 'Pipí', nPee > 0, '#28B54D', nPee));
          if (allowed.has('toilet')) chips.push(chipBtn("App.addStudentEvent('" + studentId + "','toilet')", '🚽', 'Baño', nToilet > 0, '#28B54D', nToilet));
          if (allowed.has('diaper')) chips.push(chipBtn("App.addStudentEvent('" + studentId + "','diaper')", '🧼', 'Cambio pañal', nDiaper > 0, '#28B54D', nDiaper));
          if (allowed.has('milk'))   chips.push(chipBtn("App.addStudentEvent('" + studentId + "','milk')", '🍼', 'Biberón', nBottle > 0, '#28B54D', nBottle));
          const noteSpan = chips.length % 3 === 2 ? 'col-span-2' : '';
          chips.push(`<button onclick="App.addStudentEvent('${studentId}','note')" class="p-2 rounded-xl border-2 ${log?.notes ? 'border-green-400 bg-green-50' : 'border-slate-100 bg-white'} flex flex-col items-center gap-0.5 active:scale-95 transition-all ${noteSpan}"><span class="text-lg">📝</span><span class="text-[7px] font-black ${log?.notes ? 'text-green-700' : 'text-slate-500'}">Nota rápida</span>${log?.notes ? '<span class="text-[6px] font-black text-green-500">✓</span>' : ''}</button>`);
          const title = (lc === 'infants' || lc === 'toddlers') ? '🧼 Higiene y Pañales' : '🧼 Higiene y Esfínteres';
          return section('hygiene', title, `<div class="grid grid-cols-3 gap-1.5">${chips.join('')}</div>
            <p class="text-[9px] text-slate-400 font-bold mt-2">Puedes tocar varias veces al día: cada toque suma un registro nuevo con su hora.</p>`,
            nHyg > 0 ? { text: `${nHyg} reg.`, ok: true } : { text: 'Pendiente', ok: false });
        })()}

        <!-- ───────── SALUD ───────── -->
        ${section('health', '🩺 Salud y Alertas', `
          <div class="grid grid-cols-3 gap-1.5">
            ${chipBtn("App.addStudentEvent('" + studentId + "','temp')", '🌡️', 'Temperatura', hasEvent('temp'))}
            ${chipBtnNS("App._openMedModal('" + studentId + "')", '💊', 'Medicamento', hasEvent('med'))}
            ${chipBtn("App.addStudentEvent('" + studentId + "','hit')", '🤕', 'Golpe/Caída', hasEvent('incident', 'hit'))}
            ${chipBtn("App.addStudentEvent('" + studentId + "','vomit')", '🤮', 'Vómito', hasEvent('health', 'vomit'))}
            ${chipBtn("App.addStudentEvent('" + studentId + "','cough')", '😷', 'Tos/Congestión', hasEvent('health', 'cough'))}
          </div>
        `, nHealth > 0 ? { text: `${nHealth} reg.`, ok: true } : { text: 'Sin alertas', ok: false })}

        <!-- ───────── EVENTOS EXTRA ───────── -->
        ${section('extra', '⚽️ Eventos Extra', `
          <button onclick="App._openExtraEventModal('${studentId}')"
            class="w-full p-3 rounded-xl border-2 border-dashed border-slate-200 bg-white flex items-center gap-3 text-left hover:border-red-300 transition-all">
            <span class="text-xl">➕</span>
            <div class="flex-1">
              <div class="text-xs font-black text-slate-700">Agregar Evento</div>
              <div class="text-[10px] text-slate-400">Fiebre, accidente, golpe, llamada a padres</div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
          </button>
        `, nIncident > 0 ? { text: `${nIncident} reg.`, ok: true } : { text: 'Pendiente', ok: false })}

        <!-- ───────── CONDUCTA ───────── -->
        ${section('behavior', '🌟 Conducta', `
          <div class="space-y-3">
            <div>
              <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wide mb-1.5">Social</p>
              <div class="grid grid-cols-2 gap-1.5">
                ${[
                  { val: 'shared', icon: '🤝', label: 'Compartió' }, { val: 'alone', icon: '🧍', label: 'Jugó solo' },
                  { val: 'group', icon: '👫', label: 'Grupo' }, { val: 'emotional_support', icon: '💝', label: 'Apoyo emocional' }
                ].map(b => `
                  <button onclick="App.setStudentBehavior('${studentId}','social','${b.val}')"
                    class="p-2 rounded-xl border-2 border-slate-100 bg-white flex items-center gap-2 text-left active:scale-95 transition-all">
                    <span class="text-base">${b.icon}</span>
                    <span class="text-[9px] font-black text-slate-600">${b.label}</span>
                  </button>
                `).join('')}
              </div>
            </div>
            <div>
              <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wide mb-1.5">Clase</p>
              <div class="grid grid-cols-2 gap-1.5">
                ${[
                  { val: 'attention', icon: '👁️', label: 'Atención' }, { val: 'participation', icon: '🙋', label: 'Participó' },
                  { val: 'curiosity', icon: '🔍', label: 'Curiosidad' }, { val: 'completed', icon: '✅', label: 'Terminó' },
                  { val: 'needed_help', icon: '🆘', label: 'Necesitó ayuda' }
                ].map(b => `
                  <button onclick="App.setStudentBehavior('${studentId}','classroom','${b.val}')"
                    class="p-2 rounded-xl border-2 border-slate-100 bg-white flex items-center gap-2 text-left active:scale-95 transition-all">
                    <span class="text-base">${b.icon}</span>
                    <span class="text-[9px] font-black text-slate-600">${b.label}</span>
                  </button>
                `).join('')}
              </div>
            </div>
            <div>
              <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wide mb-1.5">Emocional</p>
              <div class="grid grid-cols-2 gap-1.5">
                ${[
                  { val: 'controlled', icon: '✋', label: 'Controló' }, { val: 'frustrated', icon: '😤', label: 'Se frustró' },
                  { val: 'crying', icon: '😭', label: 'Lloró' }, { val: 'anxious', icon: '😰', label: 'Ansiedad' },
                  { val: 'calmed', icon: '😌', label: 'Se calmó' }
                ].map(b => `
                  <button onclick="App.setStudentBehavior('${studentId}','emotional','${b.val}')"
                    class="p-2 rounded-xl border-2 border-slate-100 bg-white flex items-center gap-2 text-left active:scale-95 transition-all">
                    <span class="text-base">${b.icon}</span>
                    <span class="text-[9px] font-black text-slate-600">${b.label}</span>
                  </button>
                `).join('')}
              </div>
            </div>
            <div>
              <p class="text-[9px] font-bold text-slate-400 uppercase tracking-wide mb-1.5">Montessori</p>
              <div class="grid grid-cols-3 gap-1.5">
                ${[
                  { val: 'manipulation', icon: '🖐️', label: 'Manipulación' }, { val: 'fine_motor', icon: '✌️', label: 'Fina' },
                  { val: 'gross_motor', icon: '💪', label: 'Gruesa' }, { val: 'language', icon: '💬', label: 'Lenguaje' },
                  { val: 'concentration', icon: '🎯', label: 'Concentración' }, { val: 'autonomy', icon: '🌟', label: 'Autonomía' }
                ].map(b => `
                  <button onclick="App.setStudentBehavior('${studentId}','montessori','${b.val}')"
                    class="p-2 rounded-xl border-2 border-slate-100 bg-white flex flex-col items-center gap-0.5 active:scale-95 transition-all">
                    <span class="text-base">${b.icon}</span>
                    <span class="text-[8px] font-black text-slate-600">${b.label}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>
        `, nBehavior > 0 ? { text: `${nBehavior} reg.`, ok: true } : { text: 'Pendiente', ok: false })}

        <!-- ───────── NOTA ───────── -->
        ${section('note', '📝 Nota Individual', `
          <textarea id="studentNote-${studentId}" placeholder="Escribe una nota sobre el día..."
            class="w-full p-3 border-2 border-slate-100 rounded-xl text-xs focus:border-blue-400 outline-none" rows="3">${safeEscapeHTML(log?.notes || '')}</textarea>
          <button onclick="App.saveStudentNote('${studentId}')"
            class="mt-2 w-full p-3 rounded-xl text-white font-black text-xs uppercase" style="background:#28B54D">Guardar Nota</button>
        `, log?.notes ? { text: '✓', ok: true } : { text: 'Vacía', ok: false })}

      </div>
    </div>
  `;
  UI.Modal.open('studentRoutineModal', modalContent);
  _srSyncExpandBtn();
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// HELPER FUNCTIONS
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function deleteInfantEvent(studentId, eventId) {
  if (!studentId || !eventId) return;
  const classroom = AppState.get('classroom');
  try {
    const log = _logsMap[studentId];
    if (!log?.infant_data) return;
    const filtered = log.infant_data.filter(e => e.id !== eventId);
    if (filtered.length === log.infant_data.length) return;
    await supabase.from('daily_logs').update({ infant_data: filtered }).eq('id', log.id);
    invalidateCache('getDailyRoutine');
    safeToast('Evento eliminado', 'success');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch { safeToast('Error al eliminar', 'error'); }
}

function _isModalOpen() {
  return !!document.getElementById('studentRoutineModal')?.querySelector('#sr-scroll');
}

/** Edit the timestamp of an already-recorded infant_data event */
export async function _editEventTime(studentId, eventId) {
  const log = _logsMap[studentId];
  if (!log?.infant_data) return;
  const ev = log.infant_data.find(e => e.id === eventId);
  if (!ev) return;

  const currentTime = ev.created_at ? _nowHHMM(new Date(ev.created_at)) : _nowHHMM();
  const modalId = 'editEventTimeModal';
  const content = `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:340px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#475569,#334155)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">${ev.emoji || '📋'}</span>
            <div>
              <h3 class="text-base font-black text-white">Modificar Hora</h3>
              <p class="text-xs font-bold text-white/80">${safeEscapeHTML(ev.label || ev.type)}</p>
            </div>
          </div>
          <button onclick="UI.Modal.close('${modalId}')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4">
        <p class="text-xs text-slate-500 font-medium">Ajusta la hora para que el padre vea el evento en el momento correcto.</p>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2">Nueva hora del evento</label>
          <input type="time" id="editEventTimeInput" value="${currentTime}"
            class="w-full p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-slate-400">
        </div>
        <button onclick="App._confirmEditEventTime('${studentId}','${eventId}')"
          class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#475569">
          Guardar Hora
        </button>
      </div>
    </div>`;
  UI.Modal.open(modalId, content);
}

export async function _confirmEditEventTime(studentId, eventId) {
  const newTime = document.getElementById('editEventTimeInput')?.value;
  if (!newTime) return;
  const log = _logsMap[studentId];
  if (!log?.infant_data) return;

  // Build new ISO timestamp from today's date + chosen HH:MM
  const [hh, mm] = newTime.split(':');
  const dt = new Date();
  dt.setHours(Number(hh), Number(mm), 0, 0);
  const newISO = dt.toISOString();

  const updated = log.infant_data.map(e => {
    if (e.id !== eventId) return e;
    return { ...e, created_at: newISO, start_time: newISO };
  });

  try {
    await supabase.from('daily_logs').update({ infant_data: updated }).eq('id', log.id);
    invalidateCache('getDailyRoutine');
    safeToast('Hora actualizada ✓', 'success');
    UI.Modal.close('editEventTimeModal');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch {
    safeToast('Error al actualizar hora', 'error');
  }
}

/** Agrega un bloque del HORARIO del aula a un estudiante, con hora elegible */
export async function _addScheduleEventToStudent(studentId, scheduleId) {
  const classroom = AppState.get('classroom');
  if (!classroom?.id) return;
  const ev = _getSchedule().find(e => String(e.id) === String(scheduleId))
          || _getLevelDefaultSchedule().find(e => String(e.id) === String(scheduleId));
  const label = ev?.label || 'Evento';
  const emoji = ev?.emoji || '📋';
  const meta = ev?.groupEventId === 'diaper_change'
    ? { type: 'diaper_change' }
    : _routineMetaFromLabel(label);

  // Cada evento permite ajustar su hora (por si se marca tarde).
  const timeRes = await _promptEventTime(emoji, label, ev?.startTime || _nowHHMM());
  if (!timeRes) return; // cancelado
  const { time: event_time, subtype: pickedSubtype } = timeRes;
  const eventSubtype = meta.type === 'diaper_change'
    ? pickedSubtype
    : (meta.subtype || scheduleId);
  const eventLabel = meta.type === 'diaper_change'
    ? _diaperLabelWithSubtype(label, eventSubtype)
    : label;

  try {
    await MaestraApi.upsertDailyLog({
      student_id:   studentId,
      classroom_id: classroom.id,
      date:         _today(),
      infant_event: {
        type: meta.type,
        subtype: eventSubtype,
        label: eventLabel,
        emoji,
        event_time,
        origin: 'individual'
      }
    });
    safeToast(`${emoji} ${label} registrado`, 'success');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch {
    safeToast('Error al registrar evento', 'error');
  }
}

/** Agrega una Rutina del Aula (catálogo amplio) a un estudiante, con hora elegible */
export async function _addClassRoutineToStudent(studentId, routineId) {
  const classroom = AppState.get('classroom');
  if (!classroom?.id) return;
  const routine = _getWholeClassRoutines().find(r => String(r.id) === String(routineId));
  if (!routine) return;

  const timeRes = await _promptEventTime(routine.emoji, routine.label, _nowHHMM());
  if (!timeRes) return; // cancelado
  const { time: event_time, subtype: pickedSubtype } = timeRes;

  const meta = _routineMetaFromLabel(routine.label);
  const eventSubtype = meta.type === 'diaper_change' ? pickedSubtype : meta.subtype;
  const eventLabel = meta.type === 'diaper_change'
    ? _diaperLabelWithSubtype(routine.label, eventSubtype)
    : routine.label;
  try {
    await MaestraApi.upsertDailyLog({
      student_id:   studentId,
      classroom_id: classroom.id,
      date:         _today(),
      infant_event: {
        type: meta.type,
        ...(eventSubtype ? { subtype: eventSubtype } : {}),
        label: eventLabel,
        emoji: routine.emoji,
        category: routine.cat,
        event_time,
        origin: 'individual'
      }
    });
    safeToast(`${routine.emoji} ${routine.label} registrado`, 'success');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch {
    safeToast('Error al registrar rutina', 'error');
  }
}

/** Filtra en vivo los chips de "Eventos del Aula" dentro del modal individual */
export function _filterStudentEvents(query) {
  const q = String(query || '').trim().toLowerCase();
  const box = document.getElementById('srAulaRoutines');
  const toggleBtn = document.getElementById('srAulaShowAllBtn');
  if (q && box && box.classList.contains('sr-aula-collapsed')) {
    box.classList.remove('sr-aula-collapsed');
    if (toggleBtn) toggleBtn.textContent = 'Ver menos';
  }
  document.querySelectorAll('#studentRoutineModal .sr-evchip').forEach(btn => {
    const name = btn.getAttribute('data-evname') || '';
    btn.style.display = (!q || name.includes(q)) ? '' : 'none';
  });
}

export async function setStudentMood(studentId, mood) {
  const classroom = AppState.get('classroom');
  try {
    await MaestraApi.upsertDailyLog({ student_id: studentId, classroom_id: classroom.id, date: _today(), mood });
    safeToast('Estado emocional guardado', 'success');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

export async function setStudentFood(studentId, food, mealKey) {
  const classroom = AppState.get('classroom');
  try {
    let currentFood = {};
    try { currentFood = JSON.parse(_logsMap[studentId]?.food || '{}'); } catch {}
    let key = mealKey;
    if (!key) {
      const hour = new Date().getHours();
      key = hour < 10 ? 'breakfast' : hour < 14 ? 'lunch' : 'snack';
    }
    const mealMeta = {
      breakfast: { emoji: '🍞', label: 'Desayuno' },
      lunch: { emoji: '🍽️', label: 'Almuerzo' },
      snack: { emoji: '🍎', label: 'Merienda' }
    }[key] || { emoji: '🍽️', label: 'Comida' };
    const timeRes = await _promptEventTime(mealMeta.emoji, mealMeta.label, _nowHHMM());
    if (!timeRes) return;
    const event_time = timeRes.time;
    currentFood[key] = food;
    currentFood._times = { ...(currentFood._times || {}), [key]: _isoFromHHMM(event_time) };
    await MaestraApi.upsertDailyLog({ student_id: studentId, classroom_id: classroom.id, date: _today(), food: JSON.stringify(currentFood) });
    safeToast('Alimentación guardada', 'success');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

export async function setStudentNap(studentId, nap) {
  const classroom = AppState.get('classroom');
  try {
    await MaestraApi.upsertDailyLog({ student_id: studentId, classroom_id: classroom.id, date: _today(), nap });
    safeToast('Siesta guardada', 'success');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

export async function setStudentBehavior(studentId, category, value) {
  const classroom = AppState.get('classroom');
  try {
    await MaestraApi.upsertDailyLog({
      student_id: studentId, classroom_id: classroom.id, date: _today(),
      infant_event: { type: 'behavior', label: `Comportamiento: ${category}`, category, data: { [category]: value } }
    });
    safeToast('Comportamiento registrado', 'success');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

export async function repeatLastEvent(studentId) {
  // Compatibilidad: delega al nuevo modal con confirmación de hora
  const log = _logsMap[studentId];
  const last = (log?.infant_data || []).filter(e => e.type && e.type !== 'note').slice().sort((a, b) =>
    new Date(a.created_at || a.start_time || 0) - new Date(b.created_at || b.start_time || 0)
  ).pop();
  if (!last) { safeToast('Aún no hay eventos para repetir', 'warning'); return; }
  const evData = { type: last.type, subtype: last.subtype || '', label: last.label || last.type, emoji: _timelineEmoji(last) || '' };
  _openRepeatEventModal(studentId, encodeURIComponent(JSON.stringify(evData)));
}

/** Abre el modal de confirmación de hora para repetir un evento específico de la línea de tiempo */
export function _openRepeatEventModal(studentId, evDataEncoded) {
  let evData;
  try { evData = JSON.parse(decodeURIComponent(evDataEncoded)); } catch { safeToast('Error al abrir modal', 'error'); return; }
  const modalId = 'repeatEventModal';
  const emoji = evData.emoji || '🔁';
  const label = evData.label || evData.type || 'Evento';
  const content = `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:340px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#7C3AED,#8B5CF6)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">${emoji}</span>
            <div>
              <h3 class="text-base font-black text-white">Repetir: ${safeEscapeHTML(label)}</h3>
              <p class="text-xs font-bold text-white/80">Confirmar hora del nuevo registro</p>
            </div>
          </div>
          <button onclick="UI.Modal.close('${modalId}')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4">
        <p class="text-xs text-slate-500 font-medium">Si el evento ocurrió antes, ajusta la hora para que el padre lo vea en el momento correcto.</p>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Hora del evento</label>
          <input type="time" id="repeatEventTime" value="${_nowHHMM()}"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-purple-400">
        </div>
        <button onclick="App._saveRepeatEvent('${safeEscapeHTML(studentId)}','${safeEscapeHTML(evDataEncoded)}')"
          class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#7C3AED">
          🔁 Registrar de nuevo
        </button>
      </div>
    </div>
  `;
  UI.Modal.open(modalId, content);
}

/** Guarda el evento repetido con la hora confirmada */
export async function _saveRepeatEvent(studentId, evDataEncoded) {
  let evData;
  try { evData = JSON.parse(decodeURIComponent(evDataEncoded)); } catch { safeToast('Error al guardar', 'error'); return; }
  const event_time = document.getElementById('repeatEventTime')?.value || _nowHHMM();
  const classroom = AppState.get('classroom');
  try {
    await MaestraApi.upsertDailyLog({
      student_id: studentId, classroom_id: classroom.id, date: _today(),
      infant_event: {
        type: evData.type,
        subtype: evData.subtype || undefined,
        label: evData.label || evData.type,
        event_time,
      }
    });
    safeToast(`${evData.label || 'Evento'} registrado de nuevo`, 'success');
    UI.Modal.close('repeatEventModal');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

export async function addStudentEvent(studentId, eventId, customLabel) {
  const classroom = AppState.get('classroom');
  const ev = _getIndivEvents().find(e => e.id === eventId);
  if (!ev) return;
  if (_isDuplicate(studentId, eventId)) { safeToast('Evento registrado hace poco', 'warning'); return; }
  const label = customLabel || ev.label;
  try {
    if (ev.type === 'milk') {
      _openMilkModal(studentId);
      return;
    } else if (ev.type === 'temp') {
      _openTempModal(studentId);
      return;
    } else if (ev.type === 'med') {
      _openMedModal(studentId);
      return;
    } else {
      // Para eventos directos (sin modal propio), mostrar selector de hora
      _openQuickEventTimeModal(studentId, ev, label);
      return;
    }
    safeToast(`${label} registrado`, 'success');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

/** Modal rápido de confirmación de hora para eventos individuales directos */
function _openQuickEventTimeModal(studentId, ev, label) {
  const modalId = 'quickEventTimeModal';
  const askDiaper = ev.type === 'diaper_change' || _isDiaperLabel(label);
  const content = `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:340px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#475569,#64748B)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">${ev.icon}</span>
            <div><h3 class="text-base font-black text-white">${safeEscapeHTML(label)}</h3><p class="text-xs font-bold text-white/80">Confirmar hora del evento</p></div>
          </div>
          <button onclick="UI.Modal.close('${modalId}')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4">
        <p class="text-xs text-slate-500 font-medium">Si el evento ocurrió antes, ajusta la hora para que el padre lo vea en el momento correcto.</p>
        ${askDiaper ? _diaperPickerHTML('quickDiaperSubtype') : ''}
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Hora del evento</label>
          <input type="time" id="quickEventTime" value="${_nowHHMM()}"
            class="w-full mt-2 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-slate-400">
        </div>
        <button onclick="App._saveQuickEvent('${studentId}','${ev.id}',${JSON.stringify(label)},'${ev.type}','${ev.subtype || ''}')"
          class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#475569">
          Registrar ${safeEscapeHTML(label)}
        </button>
      </div>
    </div>
  `;
  UI.Modal.open(modalId, content);
}

export async function _saveQuickEvent(studentId, eventId, label, type, subtype) {
  const classroom = AppState.get('classroom');
  const event_time = document.getElementById('quickEventTime')?.value || _nowHHMM();
  const askDiaper = type === 'diaper_change' || _isDiaperLabel(label);
  const pickedSubtype = askDiaper ? _readDiaperSubtype('quickDiaperSubtype') : null;
  if (askDiaper && !pickedSubtype) { safeToast('Selecciona si fue por Pipí o Popó', 'warning'); return; }
  const finalSubtype = pickedSubtype || subtype || undefined;
  const finalLabel = askDiaper ? _diaperLabelWithSubtype(label, pickedSubtype) : label;
  try {
    await MaestraApi.upsertDailyLog({
      student_id: studentId, classroom_id: classroom.id, date: _today(),
      infant_event: { type, subtype: finalSubtype, label: finalLabel, event_time }
    });
    safeToast(`${finalLabel} registrado`, 'success');
    UI.Modal.close('quickEventTimeModal');
    await initRoutine();
    if (_isModalOpen()) openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

export async function saveStudentNote(studentId) {
  const classroom = AppState.get('classroom');
  const noteEl = document.getElementById(`studentNote-${studentId}`);
  try {
    await MaestraApi.upsertDailyLog({ student_id: studentId, classroom_id: classroom.id, date: _today(), notes: noteEl?.value || '' });
    safeToast('Nota guardada', 'success');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); }
}

export async function routineWakeAll() {
  const classroom = AppState.get('classroom');
  const studentsToWake = Object.keys(_sleepMap);
  if (studentsToWake.length === 0) return;
  if (!confirm(`¿Despertar a ${studentsToWake.length} estudiante(s)?`)) return;
  try {
    for (const studentId of studentsToWake) {
      await MaestraApi.upsertDailyLog({ student_id: studentId, classroom_id: classroom.id, date: _today(), infant_event: { type: 'sleep', end_time: new Date().toISOString() } });
    }
    safeToast('Todas las siestas terminadas!', 'success');
    await initRoutine();
  } catch { safeToast('Error al actualizar siestas', 'error'); }
}

export async function routineWakeStudent(studentId) {
  const classroom = AppState.get('classroom');
  try {
    await MaestraApi.upsertDailyLog({ student_id: studentId, classroom_id: classroom.id, date: _today(), infant_event: { type: 'sleep', end_time: new Date().toISOString() } });
    safeToast('Estudiante despertado', 'success');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch { safeToast('Error al despertar', 'error'); }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// BIBERÓN, MEDICAMENTO, EVENTOS EXTRA — MODALS
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function _openMilkModal(studentId) {
  UI.Modal.open('milkModal', _renderMilkModal(studentId));
}

export function _openMedModal(studentId) {
  UI.Modal.open('medModal', _renderMedModal(studentId));
}

export function _openExtraEventModal(studentId) {
  UI.Modal.open('extraEventModal', _renderExtraEventModal(studentId));
}

export async function _confirmMilk(studentId) {
  const btn = document.querySelector('#milkModal button:last-of-type');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  const classroom = AppState.get('classroom');
  const oz = parseFloat(document.getElementById('milkOz')?.value) || null;
  const temp = document.getElementById('milkTemp')?.value || null;
  const time = document.getElementById('milkTime')?.value || null;
  const notes = document.getElementById('milkNotes')?.value || '';
  try {
    await MaestraApi.upsertDailyLog({
      student_id: studentId, classroom_id: classroom.id, date: _today(),
      infant_event: { type: 'milk', label: 'Biberón', oz, temp, time, notes, event_time: time }
    });
    safeToast('Biberón registrado', 'success');
    UI.Modal.close('milkModal');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); if (btn) { btn.disabled = false; btn.textContent = 'Guardar Biberón'; } }
}

export async function _confirmMed(studentId) {
  const btn = document.querySelector('#medModal button:last-of-type');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  const classroom = AppState.get('classroom');
  const name = document.getElementById('medName')?.value || '';
  const dose = document.getElementById('medDose')?.value || '';
  const time = document.getElementById('medTime')?.value || null;
  const authorized = document.getElementById('medAuth')?.checked || false;
  const notes = document.getElementById('medNotes')?.value || '';
  if (!name) { safeToast('Ingresa el nombre del medicamento', 'warning'); if (btn) { btn.disabled = false; btn.textContent = 'Guardar Medicamento'; } return; }
  try {
    await MaestraApi.upsertDailyLog({
      student_id: studentId, classroom_id: classroom.id, date: _today(),
      infant_event: { type: 'med', label: 'Medicamento', name, dose, time, authorized, notes, event_time: time }
    });
    safeToast('Medicamento registrado', 'success');
    UI.Modal.close('medModal');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); if (btn) { btn.disabled = false; btn.textContent = 'Guardar Medicamento'; } }
}

export async function _confirmExtraEvent(studentId) {
  const btn = document.querySelector('#extraEventModal button:last-of-type');
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  const classroom = AppState.get('classroom');
  const type = document.getElementById('extraType')?.value;
  const desc = document.getElementById('extraDesc')?.value || '';
  const notify = document.getElementById('extraNotify')?.checked || false;
  const event_time = document.getElementById('extraTime')?.value || _nowHHMM();
  if (!type) { safeToast('Selecciona un tipo de evento', 'warning'); if (btn) { btn.disabled = false; btn.textContent = 'Guardar Evento'; } return; }
  const evDef = EXTRA_EVENTS.find(e => e.id === type);
  try {
    await MaestraApi.upsertDailyLog({
      student_id: studentId, classroom_id: classroom.id, date: _today(),
      infant_event: { type: 'incident', subtype: evDef?.subtype || type, label: evDef?.label || type, description: desc, notifyParents: notify, event_time }
    });
    safeToast(`${evDef?.label || 'Evento'} registrado`, 'success');
    UI.Modal.close('extraEventModal');
    await initRoutine();
    openStudentRoutine(studentId);
  } catch { safeToast('Error al guardar', 'error'); if (btn) { btn.disabled = false; btn.textContent = 'Guardar Evento'; } }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// QUICK ADD EVENT
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const QUICK_EVENTS = [
  { id: 'poop',     icon: '💩', label: 'Popó' },
  { id: 'pee',      icon: '💧', label: 'Pipí' },
  { id: 'toilet',   icon: '🚽', label: 'Baño' },
  { id: 'diaper',   icon: '🧷', label: 'Cambio pañal' },
  { id: 'milk',     icon: '🍼', label: 'Biberón' },
  { id: 'temp',     icon: '🌡️', label: 'Temperatura' },
  { id: 'activity', icon: '🎨', label: 'Actividad' },
  { id: 'sensorial',icon: '🔬', label: 'Sensorial' },
  { id: 'playground',icon: '🌳', label: 'Patio' },
  { id: 'handwash', icon: '🧼', label: 'Lavado manos' },
  { id: 'toothbrush',icon: '🪥', label: 'Cepillado' },
  { id: 'med',      icon: '💊', label: 'Medicamento' },
  { id: 'hit',      icon: '🤕', label: 'Golpe/Caída' },
  { id: 'vomit',    icon: '🤮', label: 'Vómito' },
  { id: 'cough',    icon: '😷', label: 'Tos/Congestión' },
];

export function openQuickAddModal() {
  const classroom = AppState.get('classroom');
  const allStudents = AppState.get('students') || [];
  const today = _today();
  const presentStudents = allStudents.filter(s => {
    if (!_logsMap) return true;
    const log = _logsMap[s.id];
    return !log || log.date !== today || log.status === 'present' || log.status === 'late';
  });
  const studentOptions = presentStudents.length > 0 ? presentStudents : allStudents;

  UI.Modal.open('quickAddModal', `
    <div class="bg-white overflow-hidden" style="border-radius:24px;max-width:420px;margin:0 auto">
      <div class="p-5" style="background:linear-gradient(135deg,#0B63C7,#28B54D)">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-2xl">➕</span>
            <div><h3 class="text-lg font-black text-white">Agregar Evento</h3><p class="text-xs font-bold text-white/80">Selecciona tipo y alumno</p></div>
          </div>
          <button onclick="UI.Modal.close('quickAddModal')" class="p-2 rounded-xl bg-white/20 text-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
      <div class="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Alumno</label>
          <select id="qaStudent" class="w-full mt-1 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400 bg-white">
            <option value="">Seleccionar alumno...</option>
            ${studentOptions.map(s => `<option value="${s.id}">${safeEscapeHTML(s.name || s.full_name || '')}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Tipo de evento</label>
          <div class="grid grid-cols-3 gap-1.5 mt-2">
            ${QUICK_EVENTS.map(ev => `
              <button type="button"
                onclick="document.getElementById('qaType').value='${ev.id}';document.getElementById('qaCustomLabel').value='${ev.label}';this.parentElement.querySelectorAll('button').forEach(b=>b.classList.remove('border-blue-500','bg-blue-50'));this.classList.add('border-blue-500','bg-blue-50')"
                class="p-2 rounded-xl border-2 border-slate-100 text-center flex flex-col items-center gap-0.5 active:scale-95 transition-all">
                <span class="text-lg">${ev.icon}</span>
                <span class="text-[7px] font-black text-slate-600">${ev.label}</span>
              </button>
            `).join('')}
          </div>
          <input type="hidden" id="qaType" value="">
        </div>
        <div>
          <label class="text-[10px] font-black text-slate-400 uppercase tracking-widest">Nombre personalizado</label>
          <input id="qaCustomLabel" type="text" placeholder="Ej: Baño con agua tibia"
            class="w-full mt-1 p-3 border-2 border-slate-100 rounded-xl text-sm font-bold text-slate-700 outline-none focus:border-blue-400">
        </div>
        <button onclick="App._submitQuickAdd()" class="w-full py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#28B54D">Registrar Evento</button>
      </div>
    </div>
  `);
}

export async function _submitQuickAdd() {
  const studentId = document.getElementById('qaStudent')?.value;
  const eventId = document.getElementById('qaType')?.value;
  const customLabel = document.getElementById('qaCustomLabel')?.value?.trim();
  if (!studentId) { safeToast('Selecciona un alumno', 'warning'); return; }
  if (!eventId) { safeToast('Selecciona un tipo de evento', 'warning'); return; }
  UI.Modal.close('quickAddModal');
  await addStudentEvent(studentId, eventId, customLabel || undefined);
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// BULK REPORT
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function openBulkRoutineModal() {
  const students = AppState.get('students') || [];
  let missingBreakfast = 0, missingLunch = 0, missingSnack = 0;
  students.forEach(s => {
    const log = _logsMap[s.id];
    if (!log?.food) { missingBreakfast++; missingLunch++; missingSnack++; return; }
    try {
      const foodObj = JSON.parse(log.food);
      if (!foodObj.breakfast) missingBreakfast++;
      if (!foodObj.lunch) missingLunch++;
      if (!foodObj.snack) missingSnack++;
    } catch { missingBreakfast++; missingLunch++; missingSnack++; }
  });
  UI.Modal.open('bulkRoutineModal', `
    <div class="bg-white overflow-hidden" style="border-radius:32px">
      <div class="p-5" style="background:linear-gradient(135deg,#28B54D,#239943)">
        <h3 class="text-lg font-black text-white">Resumen de Reportes</h3>
        <p class="text-sm font-bold text-white/80">Revisa antes de publicar</p>
      </div>
      <div class="p-5 space-y-3">
        <div class="grid grid-cols-3 gap-3">
          <div class="p-3 rounded-2xl text-center bg-green-50"><div class="text-2xl font-black text-green-600">${students.filter(s => _calcProgress(_logsMap[s.id]) >= 80).length}</div><div class="text-[10px] font-bold text-green-700">Completos</div></div>
          <div class="p-3 rounded-2xl text-center bg-orange-50"><div class="text-2xl font-black text-orange-600">${missingBreakfast + missingLunch + missingSnack}</div><div class="text-[10px] font-bold text-orange-700">Pendientes</div></div>
          <div class="p-3 rounded-2xl text-center bg-purple-50"><div class="text-2xl font-black text-purple-600">${Object.keys(_sleepMap).length}</div><div class="text-[10px] font-bold text-purple-700">Durmiendo</div></div>
        </div>
        <div class="flex gap-3">
          <button onclick="UI.Modal.close('bulkRoutineModal')" class="flex-1 py-3 rounded-xl border-2 border-slate-200 font-black text-xs uppercase text-slate-600">Cerrar</button>
          <button onclick="App.publishDailyLogs()" class="flex-1 py-3 rounded-xl font-black text-xs uppercase text-white" style="background:#28B54D">Publicar Reportes</button>
        </div>
      </div>
    </div>
  `);
}

export async function publishDailyLogs() {
  const students = AppState.get('students') || [];
  const logIds = students.filter(s => _logsMap[s.id]).map(s => _logsMap[s.id].id);
  if (logIds.length === 0) { safeToast('No hay reportes para publicar', 'warning'); return; }
  try {
    await MaestraApi.publishDailyLogs(logIds);
    safeToast('Reportes publicados!', 'success');
    UI.Modal.close('bulkRoutineModal');
  } catch { safeToast('Error al publicar', 'error'); }
}

export function setRoutineViewMode(mode) {
  _routineViewMode = 'weekly';
  try { localStorage.setItem('sonrisas_routine_view', 'weekly'); } catch (_) {}
  initRoutine();
}

export function markScheduleBlock(blockId) {
  return WeeklySchedule.markBlock(blockId);
}

export function showScheduleBlock(blockId) {
  return WeeklySchedule.showBlock(blockId);
}

