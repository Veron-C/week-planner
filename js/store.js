(function (globalScope) {
  'use strict';

  const PALETTE = [
    { id: 'cobalt', label: 'Cobalt', hex: '#2F6FED' },
    { id: 'coral', label: 'Coral', hex: '#E5534B' },
    { id: 'emerald', label: 'Emerald', hex: '#2A9D6F' },
    { id: 'amber', label: 'Amber', hex: '#D98218' },
    { id: 'plum', label: 'Plum', hex: '#7C5CFA' },
    { id: 'teal', label: 'Teal', hex: '#0E9AA7' },
    { id: 'rose', label: 'Rose', hex: '#D9468F' },
    { id: 'slate', label: 'Slate', hex: '#57606F' },
  ];

  const ALL_DAY_META = [
    { key: 'mon', label: 'Monday', shortLabel: 'Mon', badge: 'M' },
    { key: 'tue', label: 'Tuesday', shortLabel: 'Tue', badge: 'T' },
    { key: 'wed', label: 'Wednesday', shortLabel: 'Wed', badge: 'W' },
    { key: 'thu', label: 'Thursday', shortLabel: 'Thu', badge: 'Th' },
    { key: 'fri', label: 'Friday', shortLabel: 'Fri', badge: 'F' },
    { key: 'sat', label: 'Saturday', shortLabel: 'Sat', badge: 'Sa' },
    { key: 'sun', label: 'Sunday', shortLabel: 'Sun', badge: 'Su' },
  ];

  const ALL_DAY_KEYS = ALL_DAY_META.map((d) => d.key);
  const DEFAULT_SLOT_COUNT = 5;
  const MAX_SLOTS = 12;
  const MAX_HISTORY = 40;
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function makeId(prefix) {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function toLocalDate(date) {
    const d = date instanceof Date ? date : new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function formatISODate(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function formatShortDate(date) {
    return `${MONTH_NAMES[date.getMonth()]} ${date.getDate()}`;
  }

  function getMondayOfDate(date) {
    const d = toLocalDate(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d;
  }

  function getISOWeekKey(date) {
    const d = toLocalDate(date);
    const dayNum = d.getDay() || 7;
    d.setDate(d.getDate() + 4 - dayNum);
    const yearStart = new Date(d.getFullYear(), 0, 1);
    const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
    return `${d.getFullYear()}-W${pad2(weekNo)}`;
  }

  function getMondayFromWeekKey(weekKey) {
    const match = /^(\d{4})-W(\d{2})$/.exec(String(weekKey || ''));
    if (!match) {
      return getMondayOfDate(new Date());
    }
    const year = Number(match[1]);
    const week = Number(match[2]);
    const jan4 = new Date(year, 0, 4);
    const jan4Monday = getMondayOfDate(jan4);
    return new Date(jan4Monday.getFullYear(), jan4Monday.getMonth(), jan4Monday.getDate() + (week - 1) * 7);
  }

  function shiftWeekKey(weekKey, deltaWeeks) {
    const monday = getMondayFromWeekKey(weekKey);
    const shifted = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + deltaWeeks * 7);
    return getISOWeekKey(shifted);
  }

  function getWeekDays(weekKey, showWeekends = true, todayDate = new Date()) {
    const monday = getMondayFromWeekKey(weekKey);
    const todayIso = formatISODate(toLocalDate(todayDate));
    const count = showWeekends ? 7 : 5;
    const days = [];

    for (let i = 0; i < count; i += 1) {
      const meta = ALL_DAY_META[i];
      const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const isoDate = formatISODate(dt);
      days.push({
        key: meta.key,
        label: meta.label,
        shortLabel: meta.shortLabel,
        badge: meta.badge,
        dateStr: formatShortDate(dt),
        isoDate,
        year: dt.getFullYear(),
        month: dt.getMonth(),
        day: dt.getDate(),
        isToday: isoDate === todayIso,
      });
    }

    return days;
  }

  function formatWeekRange(weekDays) {
    if (!weekDays || weekDays.length === 0) {
      return '';
    }
    const first = weekDays[0];
    const last = weekDays[weekDays.length - 1];

    if (first.year !== last.year) {
      return `${first.dateStr}, ${first.year} – ${last.dateStr}, ${last.year}`;
    }
    if (first.month === last.month) {
      return `${MONTH_NAMES[first.month]} ${first.day} – ${last.day}, ${last.year}`;
    }
    return `${first.dateStr} – ${last.dateStr}, ${last.year}`;
  }

  function createEmptyWeekSlots(slotCount) {
    const slots = {};
    for (const key of ALL_DAY_KEYS) {
      slots[key] = Array.from({ length: slotCount }, () => null);
    }
    return slots;
  }

  function defaultSlotLabels(count) {
    return Array.from({ length: count }, (_, idx) => `Slot ${idx + 1}`);
  }

  function createStarterState(referenceDate = new Date()) {
    const activeWeekKey = getISOWeekKey(referenceDate);
    const nowIso = new Date().toISOString();

    const projects = [
      { id: 'proj_motion_pkg', name: 'Brand Motion Package', color: 'cobalt', scope: '', process: [], deadline: '', source: 'local', externalId: null, externalUrl: null, createdAt: nowIso },
      { id: 'proj_podcast_edit', name: 'Podcast Trailer Edit', color: 'coral', scope: '', process: [], deadline: '', source: 'local', externalId: null, externalUrl: null, createdAt: nowIso },
      { id: 'proj_explainer', name: 'Product Explainer', color: 'emerald', scope: '', process: [], deadline: '', source: 'local', externalId: null, externalUrl: null, createdAt: nowIso },
      { id: 'proj_linkedin', name: 'LinkedIn Deep Dive', color: 'amber', scope: '', process: [], deadline: '', source: 'local', externalId: null, externalUrl: null, createdAt: nowIso },
      { id: 'proj_pitch_deck', name: 'Client Pitch Deck', color: 'plum', scope: '', process: [], deadline: '', source: 'local', externalId: null, externalUrl: null, createdAt: nowIso },
    ];

    const weekSlots = createEmptyWeekSlots(DEFAULT_SLOT_COUNT);
    weekSlots.mon[0] = { id: makeId('slot'), projectId: 'proj_motion_pkg', note: '', calendarEventId: null };
    weekSlots.wed[0] = { id: makeId('slot'), projectId: 'proj_podcast_edit', note: '', calendarEventId: null };

    return {
      version: 1,
      updatedAt: nowIso,
      settings: {
        slotCount: DEFAULT_SLOT_COUNT,
        slotLabels: defaultSlotLabels(DEFAULT_SLOT_COUNT),
        showWeekends: true,
        theme: 'light',
        uncategorizedSort: 'manual',
      },
      categories: [],
      projects: projects.map((p) => ({ ...p, categoryId: null, done: false, status: 'active' })),
      weeks: {
        [activeWeekKey]: {
          slots: weekSlots,
        },
      },
      integrations: {
        notion: {
          connected: false,
          databaseId: '',
          titleProperty: 'Name',
          statusFilter: '',
          lastSyncedAt: null,
        },
        googleCalendar: {
          connected: false,
          calendarId: 'primary',
          syncMode: 'all-day',
          lastSyncedAt: null,
        },
      },
    };
  }

  function validColorId(color) {
    return PALETTE.some((c) => c.id === color) ? color : PALETTE[0].id;
  }

  function normalizeDeadline(value) {
    if (typeof value !== 'string') {
      return '';
    }
    const trimmed = value.trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
  }

  function normalizeProcessList(rawList) {
    if (!Array.isArray(rawList)) {
      return [];
    }
    const out = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object' || typeof item.text !== 'string') {
        continue;
      }
      const text = item.text.trim();
      if (!text) {
        continue;
      }
      out.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : makeId('task'),
        text,
        done: Boolean(item.done),
      });
    }
    return out;
  }

  const SORT_MODES = ['manual', 'name', 'deadline', 'recent'];

  const PROJECT_STATUSES = [
    { id: 'urgent', label: 'Urgent', tier: 'top' },
    { id: 'active', label: 'Active', tier: 'normal' },
    { id: 'waiting', label: 'Waiting', tier: 'deferred' },
    { id: 'delayed', label: 'Delayed', tier: 'deferred' },
    { id: 'postponed', label: 'Postponed', tier: 'deferred' },
    { id: 'on_hold', label: 'On Hold', tier: 'deferred' },
  ];

  const DEFERRED_STATUSES = new Set(['waiting', 'delayed', 'postponed', 'on_hold']);

  function validStatus(status) {
    return PROJECT_STATUSES.some((s) => s.id === status) ? status : 'active';
  }

  function isDeferredStatus(status) {
    return DEFERRED_STATUSES.has(status);
  }

  function validSortMode(mode) {
    return SORT_MODES.includes(mode) ? mode : 'manual';
  }

  function compareWithinTier(a, b, mode) {
    if (mode === 'name') {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (mode === 'deadline') {
      if (!a.deadline && !b.deadline) return 0;
      if (!a.deadline) return 1;
      if (!b.deadline) return -1;
      return a.deadline.localeCompare(b.deadline);
    }
    if (mode === 'recent') {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    }
    return 0;
  }

  function statusTierRank(p) {
    if (p.done) return 3;
    if (isDeferredStatus(p.status)) return 2;
    if (p.status === 'urgent') return 0;
    return 1;
  }

  function getSortedGroupProjects(projects, categoryId, sortMode) {
    const target = categoryId || null;
    const list = (projects || []).filter((p) => (p.categoryId || null) === target);
    const mode = validSortMode(sortMode);
    const indexed = list.map((item, idx) => ({ item, idx }));
    indexed.sort((a, b) => {
      const rankDiff = statusTierRank(a.item) - statusTierRank(b.item);
      if (rankDiff !== 0) return rankDiff;
      const cmp = compareWithinTier(a.item, b.item, mode);
      return cmp !== 0 ? cmp : a.idx - b.idx;
    });
    return indexed.map((entry) => entry.item);
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') {
      return createStarterState();
    }

    const categories = [];
    const categoryIds = new Set();
    if (Array.isArray(raw.categories)) {
      for (const c of raw.categories) {
        if (!c || typeof c !== 'object' || typeof c.name !== 'string' || !c.name.trim()) {
          continue;
        }
        const cid = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : makeId('cat');
        if (categoryIds.has(cid) || cid === '__none') {
          continue;
        }
        categoryIds.add(cid);
        categories.push({
          id: cid,
          name: c.name.trim(),
          color: validColorId(c.color),
          sort: validSortMode(c.sort),
          createdAt: c.createdAt || new Date().toISOString(),
        });
      }
    }

    const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const slotCount = Math.max(1, Math.min(MAX_SLOTS, Number(rawSettings.slotCount) || DEFAULT_SLOT_COUNT));
    const slotLabels = Array.from({ length: slotCount }, (_, idx) => {
      const candidate = Array.isArray(rawSettings.slotLabels) ? rawSettings.slotLabels[idx] : '';
      return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : `Slot ${idx + 1}`;
    });

    const projects = [];
    const projectIds = new Set();
    if (Array.isArray(raw.projects)) {
      for (const p of raw.projects) {
        if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !p.name.trim()) {
          continue;
        }
        const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : makeId('proj');
        if (projectIds.has(id)) {
          continue;
        }
        projectIds.add(id);
        projects.push({
          id,
          name: p.name.trim(),
          color: validColorId(p.color),
          scope: typeof p.scope === 'string' ? p.scope : '',
          process: normalizeProcessList(p.process),
          deadline: normalizeDeadline(p.deadline),
          categoryId: typeof p.categoryId === 'string' && categoryIds.has(p.categoryId) ? p.categoryId : null,
          done: Boolean(p.done),
          status: validStatus(p.status),
          source: p.source === 'notion' ? 'notion' : 'local',
          externalId: p.externalId || null,
          externalUrl: p.externalUrl || null,
          createdAt: p.createdAt || new Date().toISOString(),
        });
      }
    }

    const weeks = {};
    if (raw.weeks && typeof raw.weeks === 'object') {
      for (const [weekKey, weekObj] of Object.entries(raw.weeks)) {
        if (!weekObj || typeof weekObj !== 'object' || !weekObj.slots) {
          continue;
        }
        const normalizedSlots = createEmptyWeekSlots(slotCount);
        for (const dayKey of ALL_DAY_KEYS) {
          const dayArr = Array.isArray(weekObj.slots[dayKey]) ? weekObj.slots[dayKey] : [];
          for (let i = 0; i < slotCount; i += 1) {
            const cell = dayArr[i];
            if (cell && typeof cell === 'object' && cell.projectId && projectIds.has(cell.projectId)) {
              normalizedSlots[dayKey][i] = {
                id: typeof cell.id === 'string' && cell.id ? cell.id : makeId('slot'),
                projectId: cell.projectId,
                note: typeof cell.note === 'string' ? cell.note : '',
                calendarEventId: cell.calendarEventId || null,
              };
            }
          }
        }
        weeks[weekKey] = { slots: normalizedSlots };
      }
    }

    const rawIntegrations = raw.integrations && typeof raw.integrations === 'object' ? raw.integrations : {};
    const rawNotion = rawIntegrations.notion && typeof rawIntegrations.notion === 'object' ? rawIntegrations.notion : {};
    const rawGcal =
      rawIntegrations.googleCalendar && typeof rawIntegrations.googleCalendar === 'object'
        ? rawIntegrations.googleCalendar
        : {};

    return {
      version: 1,
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
      settings: {
        slotCount,
        slotLabels,
        showWeekends: rawSettings.showWeekends === false ? false : true,
        theme: rawSettings.theme === 'dark' ? 'dark' : 'light',
        uncategorizedSort: validSortMode(rawSettings.uncategorizedSort),
      },
      categories,
      projects,
      weeks,
      integrations: {
        notion: {
          connected: Boolean(rawNotion.connected),
          databaseId: typeof rawNotion.databaseId === 'string' ? rawNotion.databaseId : '',
          titleProperty: typeof rawNotion.titleProperty === 'string' && rawNotion.titleProperty ? rawNotion.titleProperty : 'Name',
          statusFilter: typeof rawNotion.statusFilter === 'string' ? rawNotion.statusFilter : '',
          lastSyncedAt: rawNotion.lastSyncedAt || null,
        },
        googleCalendar: {
          connected: Boolean(rawGcal.connected),
          calendarId: typeof rawGcal.calendarId === 'string' && rawGcal.calendarId ? rawGcal.calendarId : 'primary',
          syncMode: rawGcal.syncMode === 'time-blocks' ? 'time-blocks' : 'all-day',
          lastSyncedAt: rawGcal.lastSyncedAt || null,
        },
      },
    };
  }

  function createStore(initialState, options = {}) {
    let state = normalizeState(initialState);
    let undoStack = [];
    let redoStack = [];
    const listeners = new Set();
    const onPersist = typeof options.onPersist === 'function' ? options.onPersist : null;
    let saveTimer = null;

    function notify(meta = {}) {
      for (const listener of listeners) {
        listener(state, meta);
      }
    }

    function schedulePersist() {
      if (!onPersist) {
        return;
      }
      if (saveTimer) {
        clearTimeout(saveTimer);
      }
      saveTimer = setTimeout(() => {
        saveTimer = null;
        onPersist(deepClone(state));
      }, 150);
    }

    function commit(mutator, meta = {}) {
      const snapshot = deepClone(state);
      const changed = mutator(state);
      if (changed === false) {
        return false;
      }
      state.updatedAt = new Date().toISOString();
      undoStack.push(snapshot);
      if (undoStack.length > MAX_HISTORY) {
        undoStack.shift();
      }
      redoStack = [];
      schedulePersist();
      notify(meta);
      return true;
    }

    function ensureWeekMutable(draftState, weekKey) {
      const count = draftState.settings.slotCount;
      if (!draftState.weeks[weekKey]) {
        draftState.weeks[weekKey] = { slots: createEmptyWeekSlots(count) };
      } else {
        for (const dayKey of ALL_DAY_KEYS) {
          if (!Array.isArray(draftState.weeks[weekKey].slots[dayKey])) {
            draftState.weeks[weekKey].slots[dayKey] = Array.from({ length: count }, () => null);
          } else {
            while (draftState.weeks[weekKey].slots[dayKey].length < count) {
              draftState.weeks[weekKey].slots[dayKey].push(null);
            }
          }
        }
      }
      return draftState.weeks[weekKey].slots;
    }

    function getState() {
      return state;
    }

    function getWeekSlots(weekKey) {
      const count = state.settings.slotCount;
      const existing = state.weeks[weekKey] && state.weeks[weekKey].slots;
      const out = {};
      for (const dayKey of ALL_DAY_KEYS) {
        const arr = existing && Array.isArray(existing[dayKey]) ? existing[dayKey] : [];
        out[dayKey] = Array.from({ length: count }, (_, idx) => arr[idx] || null);
      }
      return out;
    }

    function getProjectsMap() {
      const map = Object.create(null);
      for (const p of state.projects) {
        map[p.id] = p;
      }
      return map;
    }

    function getProjectScheduleDays(weekKey, projectId) {
      const weekSlots = getWeekSlots(weekKey);
      const days = getWeekDays(weekKey, state.settings.showWeekends);
      return days.filter((d) =>
        weekSlots[d.key].some((entry) => entry && entry.projectId === projectId)
      );
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    function replaceState(nextState, clearHistory = false) {
      state = normalizeState(nextState);
      if (clearHistory) {
        undoStack = [];
        redoStack = [];
      }
      notify({ action: 'replaceState' });
    }

    function nextAutoColor() {
      return PALETTE[state.projects.length % PALETTE.length].id;
    }

    function validCategoryId(categoryId) {
      return typeof categoryId === 'string' && state.categories.some((c) => c.id === categoryId) ? categoryId : null;
    }

    function addProject(name, color, categoryId = null) {
      const trimmed = String(name || '').trim();
      if (!trimmed) {
        return null;
      }
      const chosenColor = color && PALETTE.some((c) => c.id === color) ? color : nextAutoColor();
      const project = {
        id: makeId('proj'),
        name: trimmed,
        color: chosenColor,
        scope: '',
        process: [],
        deadline: '',
        categoryId: validCategoryId(categoryId),
        done: false,
        status: 'active',
        source: 'local',
        externalId: null,
        externalUrl: null,
        createdAt: new Date().toISOString(),
      };
      commit((draft) => {
        draft.projects.push(project);
      }, { action: 'addProject', projectId: project.id });
      return project;
    }

    function createProjectInSlot(weekKey, dayKey, slotIndex, projectData = {}) {
      if (!ALL_DAY_KEYS.includes(dayKey)) {
        return null;
      }
      const trimmed = String(projectData.name || '').trim();
      if (!trimmed) {
        return null;
      }
      const chosenColor =
        projectData.color && PALETTE.some((c) => c.id === projectData.color)
          ? projectData.color
          : nextAutoColor();
      const project = {
        id: makeId('proj'),
        name: trimmed,
        color: chosenColor,
        scope: typeof projectData.scope === 'string' ? projectData.scope : '',
        process: normalizeProcessList(projectData.process),
        deadline: normalizeDeadline(projectData.deadline),
        categoryId: validCategoryId(projectData.categoryId),
        done: Boolean(projectData.done),
        status: validStatus(projectData.status),
        source: 'local',
        externalId: null,
        externalUrl: null,
        createdAt: new Date().toISOString(),
      };
      const ok = commit((draft) => {
        if (slotIndex < 0 || slotIndex >= draft.settings.slotCount) {
          return false;
        }
        draft.projects.push(project);
        const slots = ensureWeekMutable(draft, weekKey);
        slots[dayKey][slotIndex] = {
          id: makeId('slot'),
          projectId: project.id,
          note: '',
          calendarEventId: null,
        };
        return true;
      }, { action: 'createProjectInSlot', projectId: project.id, weekKey, dayKey, slotIndex });
      return ok ? project : null;
    }

    function bulkAddProjects(names, categoryId = null) {
      if (!Array.isArray(names) || names.length === 0) {
        return { added: 0, skipped: 0 };
      }
      const targetCategory = validCategoryId(categoryId);
      let added = 0;
      let skipped = 0;
      commit((draft) => {
        const existingLower = new Set(draft.projects.map((p) => p.name.trim().toLowerCase()));
        const nowIso = new Date().toISOString();
        for (const rawName of names) {
          const clean = String(rawName || '').trim();
          if (!clean) {
            continue;
          }
          if (existingLower.has(clean.toLowerCase())) {
            skipped += 1;
            continue;
          }
          existingLower.add(clean.toLowerCase());
          const color = PALETTE[draft.projects.length % PALETTE.length].id;
          draft.projects.push({
            id: makeId('proj'),
            name: clean,
            color,
            scope: '',
            process: [],
            deadline: '',
            categoryId: targetCategory,
            done: false,
            status: 'active',
            source: 'local',
            externalId: null,
            externalUrl: null,
            createdAt: nowIso,
          });
          added += 1;
        }
        return added > 0;
      }, { action: 'bulkAddProjects', added });
      return { added, skipped };
    }

    function updateProject(id, patch) {
      if (!patch || typeof patch !== 'object') {
        return false;
      }
      return commit((draft) => {
        const target = draft.projects.find((p) => p.id === id);
        if (!target) {
          return false;
        }
        let changed = false;
        if (typeof patch.name === 'string') {
          const trimmed = patch.name.trim();
          if (trimmed && trimmed !== target.name) {
            target.name = trimmed;
            changed = true;
          }
        }
        if (typeof patch.color === 'string' && PALETTE.some((c) => c.id === patch.color) && patch.color !== target.color) {
          target.color = patch.color;
          changed = true;
        }
        if (typeof patch.scope === 'string' && patch.scope !== target.scope) {
          target.scope = patch.scope;
          changed = true;
        }
        if ('deadline' in patch) {
          const nextDeadline = normalizeDeadline(patch.deadline);
          if (nextDeadline !== target.deadline) {
            target.deadline = nextDeadline;
            changed = true;
          }
        }
        if (Array.isArray(patch.process)) {
          const nextProcess = normalizeProcessList(patch.process);
          if (JSON.stringify(nextProcess) !== JSON.stringify(target.process)) {
            target.process = nextProcess;
            changed = true;
          }
        }
        if ('categoryId' in patch) {
          const nextCat =
            typeof patch.categoryId === 'string' && draft.categories.some((c) => c.id === patch.categoryId)
              ? patch.categoryId
              : null;
          if (nextCat !== (target.categoryId || null)) {
            target.categoryId = nextCat;
            changed = true;
          }
        }
        if ('done' in patch) {
          const nextDone = Boolean(patch.done);
          if (nextDone !== Boolean(target.done)) {
            target.done = nextDone;
            changed = true;
          }
        }
        if ('status' in patch) {
          const nextStatus = validStatus(patch.status);
          if (nextStatus !== (target.status || 'active')) {
            target.status = nextStatus;
            changed = true;
          }
        }
        return changed;
      }, { action: 'updateProject', projectId: id });
    }

    function setProjectStatus(id, status) {
      const nextStatus = validStatus(status);
      return commit((draft) => {
        const target = draft.projects.find((p) => p.id === id);
        if (!target) {
          return false;
        }
        let changed = false;
        if ((target.status || 'active') !== nextStatus) {
          target.status = nextStatus;
          changed = true;
        }
        if (target.done) {
          target.done = false;
          changed = true;
        }
        return changed;
      }, { action: 'setProjectStatus', projectId: id });
    }

    function toggleProjectDone(id) {
      return commit((draft) => {
        const target = draft.projects.find((p) => p.id === id);
        if (!target) {
          return false;
        }
        target.done = !Boolean(target.done);
        return true;
      }, { action: 'toggleProjectDone', projectId: id });
    }

    function deleteProject(id) {
      let deletedProject = null;
      const ok = commit((draft) => {
        const idx = draft.projects.findIndex((p) => p.id === id);
        if (idx === -1) {
          return false;
        }
        deletedProject = deepClone(draft.projects[idx]);
        draft.projects.splice(idx, 1);

        for (const weekObj of Object.values(draft.weeks)) {
          if (!weekObj || !weekObj.slots) {
            continue;
          }
          for (const dayKey of ALL_DAY_KEYS) {
            const arr = weekObj.slots[dayKey];
            if (!Array.isArray(arr)) {
              continue;
            }
            for (let i = 0; i < arr.length; i += 1) {
              if (arr[i] && arr[i].projectId === id) {
                arr[i] = null;
              }
            }
          }
        }
        return true;
      }, { action: 'deleteProject', projectId: id });
      return ok ? deletedProject : null;
    }

    function reorderProject(fromIndex, toIndex) {
      return commit((draft) => {
        const len = draft.projects.length;
        if (fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex > len) {
          return false;
        }
        let targetIdx = toIndex;
        if (fromIndex < targetIdx) {
          targetIdx -= 1;
        }
        if (fromIndex === targetIdx || targetIdx < 0 || targetIdx >= len) {
          return false;
        }
        const [moved] = draft.projects.splice(fromIndex, 1);
        draft.projects.splice(targetIdx, 0, moved);
        return true;
      }, { action: 'reorderProject' });
    }

    function moveProject(projectId, targetCategoryId, beforeProjectId = null) {
      return commit((draft) => {
        const fromIdx = draft.projects.findIndex((p) => p.id === projectId);
        if (fromIdx === -1) {
          return false;
        }
        const targetCat =
          typeof targetCategoryId === 'string' && draft.categories.some((c) => c.id === targetCategoryId)
            ? targetCategoryId
            : null;
        const before = draft.projects.map((p) => `${p.id}:${p.categoryId || ''}`).join('|');

        const [moved] = draft.projects.splice(fromIdx, 1);
        moved.categoryId = targetCat;

        let insertAt = -1;
        if (beforeProjectId && beforeProjectId !== projectId) {
          insertAt = draft.projects.findIndex((p) => p.id === beforeProjectId);
        }
        if (insertAt === -1) {
          let lastInGroup = -1;
          draft.projects.forEach((p, idx) => {
            if ((p.categoryId || null) === targetCat) {
              lastInGroup = idx;
            }
          });
          insertAt = lastInGroup === -1 ? draft.projects.length : lastInGroup + 1;
        }
        draft.projects.splice(insertAt, 0, moved);

        const after = draft.projects.map((p) => `${p.id}:${p.categoryId || ''}`).join('|');
        return before !== after;
      }, { action: 'moveProject', projectId });
    }

    function addCategory(name, color) {
      const trimmed = String(name || '').trim();
      if (!trimmed) {
        return null;
      }
      const category = {
        id: makeId('cat'),
        name: trimmed,
        color: color && PALETTE.some((c) => c.id === color) ? color : PALETTE[state.categories.length % PALETTE.length].id,
        sort: 'manual',
        createdAt: new Date().toISOString(),
      };
      commit((draft) => {
        draft.categories.push(category);
      }, { action: 'addCategory', categoryId: category.id });
      return category;
    }

    function updateCategory(id, patch) {
      if (!patch || typeof patch !== 'object') {
        return false;
      }
      return commit((draft) => {
        const target = draft.categories.find((c) => c.id === id);
        if (!target) {
          return false;
        }
        let changed = false;
        if (typeof patch.name === 'string' && patch.name.trim() && patch.name.trim() !== target.name) {
          target.name = patch.name.trim();
          changed = true;
        }
        if (typeof patch.color === 'string' && PALETTE.some((c) => c.id === patch.color) && patch.color !== target.color) {
          target.color = patch.color;
          changed = true;
        }
        if (typeof patch.sort === 'string' && validSortMode(patch.sort) !== target.sort) {
          target.sort = validSortMode(patch.sort);
          changed = true;
        }
        return changed;
      }, { action: 'updateCategory', categoryId: id });
    }

    function deleteCategory(id) {
      let deleted = null;
      const ok = commit((draft) => {
        const idx = draft.categories.findIndex((c) => c.id === id);
        if (idx === -1) {
          return false;
        }
        deleted = deepClone(draft.categories[idx]);
        draft.categories.splice(idx, 1);
        for (const p of draft.projects) {
          if (p.categoryId === id) {
            p.categoryId = null;
          }
        }
        return true;
      }, { action: 'deleteCategory', categoryId: id });
      return ok ? deleted : null;
    }

    function reorderCategory(fromIndex, toIndex) {
      return commit((draft) => {
        const len = draft.categories.length;
        if (fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex > len) {
          return false;
        }
        let targetIdx = toIndex;
        if (fromIndex < targetIdx) {
          targetIdx -= 1;
        }
        if (fromIndex === targetIdx || targetIdx < 0 || targetIdx >= len) {
          return false;
        }
        const [moved] = draft.categories.splice(fromIndex, 1);
        draft.categories.splice(targetIdx, 0, moved);
        return true;
      }, { action: 'reorderCategory' });
    }

    function setGroupSort(groupId, sort) {
      const mode = validSortMode(sort);
      if (groupId === '__none' || !groupId) {
        return commit((draft) => {
          if (draft.settings.uncategorizedSort === mode) {
            return false;
          }
          draft.settings.uncategorizedSort = mode;
          return true;
        }, { action: 'setGroupSort' });
      }
      return updateCategory(groupId, { sort: mode });
    }

    function assignProjectToSlot(weekKey, dayKey, slotIndex, projectId) {
      if (!ALL_DAY_KEYS.includes(dayKey)) {
        return false;
      }
      return commit((draft) => {
        if (!draft.projects.some((p) => p.id === projectId)) {
          return false;
        }
        if (slotIndex < 0 || slotIndex >= draft.settings.slotCount) {
          return false;
        }
        const slots = ensureWeekMutable(draft, weekKey);
        slots[dayKey][slotIndex] = {
          id: makeId('slot'),
          projectId,
          note: '',
          calendarEventId: null,
        };
        return true;
      }, { action: 'assignProjectToSlot', weekKey, dayKey, slotIndex, projectId });
    }

    function moveOrSwapSlot(weekKey, fromDay, fromIndex, toDay, toIndex, duplicate = false) {
      if (!ALL_DAY_KEYS.includes(fromDay) || !ALL_DAY_KEYS.includes(toDay)) {
        return false;
      }
      if (fromDay === toDay && fromIndex === toIndex) {
        return false;
      }
      return commit((draft) => {
        const max = draft.settings.slotCount;
        if (fromIndex < 0 || fromIndex >= max || toIndex < 0 || toIndex >= max) {
          return false;
        }
        const slots = ensureWeekMutable(draft, weekKey);
        const sourceEntry = slots[fromDay][fromIndex];
        if (!sourceEntry) {
          return false;
        }

        if (duplicate) {
          slots[toDay][toIndex] = {
            id: makeId('slot'),
            projectId: sourceEntry.projectId,
            note: sourceEntry.note || '',
            calendarEventId: null,
          };
          return true;
        }

        const targetEntry = slots[toDay][toIndex];
        slots[toDay][toIndex] = sourceEntry;
        slots[fromDay][fromIndex] = targetEntry || null;
        return true;
      }, { action: duplicate ? 'duplicateSlot' : 'moveOrSwapSlot', weekKey, toDay, toIndex });
    }

    function removeSlotAssignment(weekKey, dayKey, slotIndex) {
      if (!ALL_DAY_KEYS.includes(dayKey)) {
        return false;
      }
      return commit((draft) => {
        const weekObj = draft.weeks[weekKey];
        if (!weekObj || !weekObj.slots || !Array.isArray(weekObj.slots[dayKey])) {
          return false;
        }
        if (!weekObj.slots[dayKey][slotIndex]) {
          return false;
        }
        weekObj.slots[dayKey][slotIndex] = null;
        return true;
      }, { action: 'removeSlotAssignment', weekKey, dayKey, slotIndex });
    }

    function updateSlotNote(weekKey, dayKey, slotIndex, note) {
      if (!ALL_DAY_KEYS.includes(dayKey)) {
        return false;
      }
      return commit((draft) => {
        const weekObj = draft.weeks[weekKey];
        const entry = weekObj && weekObj.slots && weekObj.slots[dayKey] && weekObj.slots[dayKey][slotIndex];
        if (!entry) {
          return false;
        }
        const cleanNote = String(note || '').trim();
        if (entry.note === cleanNote) {
          return false;
        }
        entry.note = cleanNote;
        return true;
      }, { action: 'updateSlotNote', weekKey, dayKey, slotIndex });
    }

    function addSlotRow() {
      return commit((draft) => {
        if (draft.settings.slotCount >= MAX_SLOTS) {
          return false;
        }
        draft.settings.slotCount += 1;
        draft.settings.slotLabels.push(`Slot ${draft.settings.slotCount}`);
        for (const weekObj of Object.values(draft.weeks)) {
          if (!weekObj || !weekObj.slots) {
            continue;
          }
          for (const dayKey of ALL_DAY_KEYS) {
            if (!Array.isArray(weekObj.slots[dayKey])) {
              weekObj.slots[dayKey] = Array.from({ length: draft.settings.slotCount }, () => null);
            } else {
              while (weekObj.slots[dayKey].length < draft.settings.slotCount) {
                weekObj.slots[dayKey].push(null);
              }
            }
          }
        }
        return true;
      }, { action: 'addSlotRow' });
    }

    function removeLastSlotRow() {
      let blocked = false;
      const ok = commit((draft) => {
        if (draft.settings.slotCount <= 1) {
          return false;
        }
        const lastIdx = draft.settings.slotCount - 1;
        for (const weekObj of Object.values(draft.weeks)) {
          if (!weekObj || !weekObj.slots) {
            continue;
          }
          for (const dayKey of ALL_DAY_KEYS) {
            const arr = weekObj.slots[dayKey];
            if (Array.isArray(arr) && arr[lastIdx]) {
              blocked = true;
              return false;
            }
          }
        }
        draft.settings.slotCount -= 1;
        draft.settings.slotLabels.pop();
        for (const weekObj of Object.values(draft.weeks)) {
          if (!weekObj || !weekObj.slots) {
            continue;
          }
          for (const dayKey of ALL_DAY_KEYS) {
            if (Array.isArray(weekObj.slots[dayKey])) {
              weekObj.slots[dayKey].length = draft.settings.slotCount;
            }
          }
        }
        return true;
      }, { action: 'removeLastSlotRow' });
      return { ok, blocked };
    }

    function updateSlotLabel(index, label) {
      return commit((draft) => {
        if (index < 0 || index >= draft.settings.slotCount) {
          return false;
        }
        const clean = String(label || '').trim() || `Slot ${index + 1}`;
        if (draft.settings.slotLabels[index] === clean) {
          return false;
        }
        draft.settings.slotLabels[index] = clean;
        return true;
      }, { action: 'updateSlotLabel' });
    }

    function clearWeek(weekKey) {
      return commit((draft) => {
        const weekObj = draft.weeks[weekKey];
        if (!weekObj || !weekObj.slots) {
          return false;
        }
        let hadAny = false;
        for (const dayKey of ALL_DAY_KEYS) {
          if (Array.isArray(weekObj.slots[dayKey]) && weekObj.slots[dayKey].some(Boolean)) {
            hadAny = true;
            break;
          }
        }
        if (!hadAny) {
          return false;
        }
        draft.weeks[weekKey] = { slots: createEmptyWeekSlots(draft.settings.slotCount) };
        return true;
      }, { action: 'clearWeek', weekKey });
    }

    function copyPreviousWeek(weekKey) {
      const prevKey = shiftWeekKey(weekKey, -1);
      let copiedCount = 0;
      const ok = commit((draft) => {
        const prevObj = draft.weeks[prevKey];
        if (!prevObj || !prevObj.slots) {
          return false;
        }
        const nextSlots = createEmptyWeekSlots(draft.settings.slotCount);
        const validIds = new Set(draft.projects.map((p) => p.id));

        for (const dayKey of ALL_DAY_KEYS) {
          const prevArr = Array.isArray(prevObj.slots[dayKey]) ? prevObj.slots[dayKey] : [];
          for (let i = 0; i < draft.settings.slotCount; i += 1) {
            const entry = prevArr[i];
            if (entry && validIds.has(entry.projectId)) {
              nextSlots[dayKey][i] = {
                id: makeId('slot'),
                projectId: entry.projectId,
                note: entry.note || '',
                calendarEventId: null,
              };
              copiedCount += 1;
            }
          }
        }

        if (copiedCount === 0) {
          return false;
        }
        draft.weeks[weekKey] = { slots: nextSlots };
        return true;
      }, { action: 'copyPreviousWeek', weekKey });

      return { ok, copiedCount, prevKey };
    }

    function toggleWeekends() {
      return commit((draft) => {
        draft.settings.showWeekends = !draft.settings.showWeekends;
        return true;
      }, { action: 'toggleWeekends' });
    }

    function toggleTheme() {
      return commit((draft) => {
        draft.settings.theme = draft.settings.theme === 'dark' ? 'light' : 'dark';
        return true;
      }, { action: 'toggleTheme' });
    }

    function updateIntegrationConfig(kind, patch) {
      if (kind !== 'notion' && kind !== 'googleCalendar') {
        return false;
      }
      return commit((draft) => {
        Object.assign(draft.integrations[kind], patch || {});
        return true;
      }, { action: 'updateIntegrationConfig', kind });
    }

    function resetToStarter() {
      return commit(() => {
        state = createStarterState();
        return true;
      }, { action: 'resetToStarter' });
    }

    function undo() {
      if (undoStack.length === 0) {
        return false;
      }
      redoStack.push(deepClone(state));
      state = undoStack.pop();
      state.updatedAt = new Date().toISOString();
      schedulePersist();
      notify({ action: 'undo' });
      return true;
    }

    function redo() {
      if (redoStack.length === 0) {
        return false;
      }
      undoStack.push(deepClone(state));
      state = redoStack.pop();
      state.updatedAt = new Date().toISOString();
      schedulePersist();
      notify({ action: 'redo' });
      return true;
    }

    function canUndo() {
      return undoStack.length > 0;
    }

    function canRedo() {
      return redoStack.length > 0;
    }

    function exportJSON() {
      return JSON.stringify(state, null, 2);
    }

    function importJSON(rawString) {
      const parsed = JSON.parse(rawString);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.projects)) {
        throw new Error('Invalid backup JSON: missing projects list.');
      }
      return commit(() => {
        state = normalizeState(parsed);
        return true;
      }, { action: 'importJSON' });
    }

    return {
      getState,
      getWeekSlots,
      getProjectsMap,
      getProjectScheduleDays,
      subscribe,
      replaceState,
      addProject,
      createProjectInSlot,
      bulkAddProjects,
      updateProject,
      toggleProjectDone,
      setProjectStatus,
      deleteProject,
      reorderProject,
      moveProject,
      addCategory,
      updateCategory,
      deleteCategory,
      reorderCategory,
      setGroupSort,
      assignProjectToSlot,
      moveOrSwapSlot,
      removeSlotAssignment,
      updateSlotNote,
      addSlotRow,
      removeLastSlotRow,
      updateSlotLabel,
      clearWeek,
      copyPreviousWeek,
      toggleWeekends,
      toggleTheme,
      updateIntegrationConfig,
      resetToStarter,
      undo,
      redo,
      canUndo,
      canRedo,
      exportJSON,
      importJSON,
    };
  }

  const StoreModule = {
    PALETTE,
    ALL_DAY_META,
    ALL_DAY_KEYS,
    DEFAULT_SLOT_COUNT,
    MAX_SLOTS,
    SORT_MODES,
    PROJECT_STATUSES,
    isDeferredStatus,
    getSortedGroupProjects,
    getMondayOfDate,
    getISOWeekKey,
    getMondayFromWeekKey,
    shiftWeekKey,
    getWeekDays,
    formatWeekRange,
    formatISODate,
    createStarterState,
    normalizeState,
    createStore,
  };

  globalScope.WeekPlanner = globalScope.WeekPlanner || {};
  globalScope.WeekPlanner.Store = StoreModule;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StoreModule;
  }
})(typeof window !== 'undefined' ? window : globalThis);
