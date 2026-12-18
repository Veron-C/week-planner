(function () {
  'use strict';

  const { Store, DnD, Adapters } = window.WeekPlanner;
  const { StorageAdapter, GistSyncAdapter, NotionAdapter, CalendarAdapter } = Adapters;

  const COLOR_HEX_MAP = Object.fromEntries(Store.PALETTE.map((c) => [c.id, c.hex]));
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const appState = {
    store: null,
    activeWeekKey: Store.getISOWeekKey(new Date()),
    quickColorIndex: 0,
    persistenceMode: 'localStorage',
    serverIntegrations: { notion: false, googleCalendar: false },
    hoveredProjectId: null,
    detailProjectId: null,
    detailCreateSlot: null, // { dayKey, slotIndex } when creating from an empty calendar slot
    detailDraft: null,
    activeSlotTarget: null, // { dayKey, slotIndex }
    slotClickTimer: null,
    activeSlotLabelIndex: null,
    activeModalTab: 'sync',
    syncStatus: 'idle', // 'idle' | 'syncing' | 'synced' | 'error'
    gistPushTimer: null,
    lastSyncPullAt: 0,
    isApplyingRemoteSync: false,
    dnd: null,
    uiPrefs: { collapsed: {}, filter: [] },
    editingCategoryId: null, // null = creating
    categoryDraftColor: Store.PALETTE[0].id,
    sortGroupId: null,
    statusPopoverProjectId: null,
  };

  const UI_PREFS_KEY = 'week_planner_ui_v1';
  const NONE_GROUP = '__none';
  const DEFERRED_GROUP = '__deferred';
  const DONE_GROUP = '__done';
  const STATUS_LABELS = Object.fromEntries(Store.PROJECT_STATUSES.map((s) => [s.id, s.label]));

  function loadUiPrefs() {
    try {
      const raw = window.localStorage.getItem(UI_PREFS_KEY);
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw);
      appState.uiPrefs = {
        collapsed: parsed && typeof parsed.collapsed === 'object' && parsed.collapsed ? parsed.collapsed : {},
        filter: parsed && Array.isArray(parsed.filter) ? parsed.filter.filter((x) => typeof x === 'string') : [],
      };
    } catch {
      // ignore
    }
  }

  function saveUiPrefs() {
    try {
      window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(appState.uiPrefs));
    } catch {
      // ignore
    }
  }

  function groupIdOf(project) {
    return project && project.categoryId ? project.categoryId : NONE_GROUP;
  }

  function activeFilter() {
    // Drop filter entries for categories that no longer exist
    const state = appState.store.getState();
    const valid = new Set([NONE_GROUP, ...state.categories.map((c) => c.id)]);
    return appState.uiPrefs.filter.filter((id) => valid.has(id));
  }

  function passesFilter(groupId) {
    const f = activeFilter();
    return f.length === 0 || f.includes(groupId);
  }

  const dom = {};

  function cacheDom() {
    dom.app = document.getElementById('app');
    dom.saveStatus = document.getElementById('save-status');
    dom.saveStatusText = dom.saveStatus.querySelector('.status-text');
    dom.btnTopbarSync = document.getElementById('btn-topbar-sync');
    dom.weekRangeLabel = document.getElementById('week-range-label');
    dom.weekCodeBadge = document.getElementById('week-code-badge');
    dom.btnPrevWeek = document.getElementById('btn-prev-week');
    dom.btnNextWeek = document.getElementById('btn-next-week');
    dom.btnToday = document.getElementById('btn-today');
    dom.btnUndo = document.getElementById('btn-undo');
    dom.btnRedo = document.getElementById('btn-redo');
    dom.btnToggleWeekends = document.getElementById('btn-toggle-weekends');
    dom.btnCopyPrev = document.getElementById('btn-copy-prev');
    dom.btnClearWeek = document.getElementById('btn-clear-week');
    dom.btnIntegrations = document.getElementById('btn-integrations');
    dom.btnTheme = document.getElementById('btn-theme');
    dom.themeIconSun = document.getElementById('theme-icon-sun');
    dom.themeIconMoon = document.getElementById('theme-icon-moon');

    dom.projectsCount = document.getElementById('projects-count');
    dom.btnBulkOpen = document.getElementById('btn-bulk-open');
    dom.btnAddCategory = document.getElementById('btn-add-category');
    dom.categoryFilterBar = document.getElementById('category-filter-bar');
    dom.quickAddCategory = document.getElementById('quick-add-category');
    dom.pdCategory = document.getElementById('pd-category');
    dom.pdStatus = document.getElementById('pd-status');
    dom.pdDone = document.getElementById('pd-done');
    dom.projectStatusPopover = document.getElementById('project-status-popover');
    dom.categorySortPopover = document.getElementById('category-sort-popover');
    dom.categoryModal = document.getElementById('category-modal');
    dom.categoryForm = document.getElementById('category-form');
    dom.categoryModalTitle = document.getElementById('category-modal-title');
    dom.catAccentBar = document.getElementById('cat-accent-bar');
    dom.catName = document.getElementById('cat-name');
    dom.catColors = document.getElementById('cat-colors');
    dom.catDeleteBtn = document.getElementById('cat-delete-btn');
    dom.catCancelBtn = document.getElementById('cat-cancel-btn');
    dom.quickAddForm = document.getElementById('quick-add-form');
    dom.quickColorBtn = document.getElementById('quick-color-btn');
    dom.quickColorDot = document.getElementById('quick-color-dot');
    dom.quickAddInput = document.getElementById('quick-add-input');
    dom.projectsList = document.getElementById('projects-list');

    dom.calendarThead = document.getElementById('calendar-thead');
    dom.calendarTbody = document.getElementById('calendar-tbody');
    dom.btnAddSlot = document.getElementById('btn-add-slot');
    dom.btnRemoveSlot = document.getElementById('btn-remove-slot');

    // Project Details Modal
    dom.projectDetailModal = document.getElementById('project-detail-modal');
    dom.pdAccentBar = document.getElementById('pd-accent-bar');
    dom.pdSlotContext = document.getElementById('pd-slot-context');
    dom.pdName = document.getElementById('pd-name');
    dom.pdColors = document.getElementById('pd-colors');
    dom.pdCloseBtn = document.getElementById('pd-close-btn');
    dom.pdScope = document.getElementById('pd-scope');
    dom.pdProcessCount = document.getElementById('pd-process-count');
    dom.pdProcessProgress = document.getElementById('pd-process-progress');
    dom.pdTaskInput = document.getElementById('pd-task-input');
    dom.pdTaskAddBtn = document.getElementById('pd-task-add-btn');
    dom.pdProcessList = document.getElementById('pd-process-list');
    dom.pdDeadlineBadge = document.getElementById('pd-deadline-badge');
    dom.pdDeadline = document.getElementById('pd-deadline');
    dom.pdDeadlineClear = document.getElementById('pd-deadline-clear');
    dom.pdDeleteBtn = document.getElementById('pd-delete-btn');
    dom.pdCancelBtn = document.getElementById('pd-cancel-btn');
    dom.pdSaveBtn = document.getElementById('pd-save-btn');

    // Slot Popovers
    dom.slotPopover = document.getElementById('slot-popover');
    dom.slotNoteForm = document.getElementById('slot-note-form');
    dom.slotPopoverProject = document.getElementById('slot-popover-project');
    dom.slotPopoverDay = document.getElementById('slot-popover-day');
    dom.slotNoteInput = document.getElementById('slot-note-input');
    dom.slotPopoverUnschedule = document.getElementById('slot-popover-unschedule');
    dom.slotPopoverClear = document.getElementById('slot-popover-clear');

    dom.slotLabelPopover = document.getElementById('slot-label-popover');
    dom.slotLabelForm = document.getElementById('slot-label-form');
    dom.slotLabelInput = document.getElementById('slot-label-input');
    dom.slotLabelCancel = document.getElementById('slot-label-cancel');

    // Integrations Modal
    dom.integrationsModal = document.getElementById('integrations-modal');
    dom.modalCloseBtn = document.getElementById('modal-close-btn');
    dom.modalTabs = Array.from(document.querySelectorAll('.modal-tab'));
    dom.tabPanels = {
      sync: document.getElementById('tab-panel-sync'),
      notion: document.getElementById('tab-panel-notion'),
      calendar: document.getElementById('tab-panel-calendar'),
      backup: document.getElementById('tab-panel-backup'),
    };

    dom.gistStatusMeta = document.getElementById('gist-status-meta');
    dom.gistStatusPill = document.getElementById('gist-status-pill');
    dom.gistToken = document.getElementById('gist-token');
    dom.gistId = document.getElementById('gist-id');
    dom.btnGistCreate = document.getElementById('btn-gist-create');
    dom.btnGistConnect = document.getElementById('btn-gist-connect');
    dom.btnGistSyncNow = document.getElementById('btn-gist-sync-now');
    dom.btnGistCopyLink = document.getElementById('btn-gist-copy-link');
    dom.btnGistDisconnect = document.getElementById('btn-gist-disconnect');
    dom.gistSyncFeedback = document.getElementById('gist-sync-feedback');

    dom.notionStatusPill = document.getElementById('notion-status-pill');
    dom.notionConfigForm = document.getElementById('notion-config-form');
    dom.notionDbId = document.getElementById('notion-db-id');
    dom.notionTitleProp = document.getElementById('notion-title-prop');
    dom.notionStatusFilter = document.getElementById('notion-status-filter');
    dom.btnNotionSync = document.getElementById('btn-notion-sync');
    dom.notionSyncFeedback = document.getElementById('notion-sync-feedback');
    dom.bulkProjectsInput = document.getElementById('bulk-projects-input');
    dom.btnBulkAdd = document.getElementById('btn-bulk-add');

    dom.calendarStatusPill = document.getElementById('calendar-status-pill');
    dom.calendarConfigForm = document.getElementById('calendar-config-form');
    dom.gcalId = document.getElementById('gcal-id');
    dom.gcalMode = document.getElementById('gcal-mode');
    dom.btnGcalPush = document.getElementById('btn-gcal-push');
    dom.calendarSyncFeedback = document.getElementById('calendar-sync-feedback');
    dom.btnDownloadIcs = document.getElementById('btn-download-ics');

    dom.btnExportJson = document.getElementById('btn-export-json');
    dom.btnImportJson = document.getElementById('btn-import-json');
    dom.importJsonFile = document.getElementById('import-json-file');
    dom.btnResetStarter = document.getElementById('btn-reset-starter');

    dom.toastContainer = document.getElementById('toast-container');
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function colorHex(colorId) {
    return COLOR_HEX_MAP[colorId] || Store.PALETTE[0].hex;
  }

  function makeTaskId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `task_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `task_${Math.random().toString(36).slice(2, 10)}`;
  }

  function formatDeadlineMeta(isoDateStr) {
    if (!isoDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoDateStr)) {
      return { text: 'No deadline', shortText: '', statusClass: '' };
    }
    const [y, m, d] = isoDateStr.split('-').map(Number);
    const due = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((due - today) / 86400000);
    const shortDate = `${MONTH_SHORT[m - 1]} ${d}`;

    if (diffDays < 0) {
      const overdue = Math.abs(diffDays);
      return {
        text: `Overdue by ${overdue} day${overdue === 1 ? '' : 's'}`,
        shortText: `Due ${shortDate}`,
        statusClass: 'is-overdue',
      };
    }
    if (diffDays === 0) {
      return { text: 'Due today', shortText: 'Due today', statusClass: 'is-due-soon' };
    }
    if (diffDays === 1) {
      return { text: 'Due tomorrow', shortText: 'Due tomorrow', statusClass: 'is-due-soon' };
    }
    return {
      text: `Due in ${diffDays} days`,
      shortText: `Due ${shortDate}`,
      statusClass: '',
    };
  }

  function setStatusPill(mode, isSaving = false) {
    appState.persistenceMode = mode;
    const isCloud = GistSyncAdapter.isConfigured();

    dom.btnTopbarSync.classList.toggle('hidden', !isCloud);
    dom.btnTopbarSync.classList.toggle('is-syncing', appState.syncStatus === 'syncing');

    const spinningOrSaving = isSaving || appState.syncStatus === 'syncing';
    dom.saveStatus.classList.toggle('is-saving', spinningOrSaving);

    if (isCloud) {
      if (appState.syncStatus === 'syncing') {
        dom.saveStatusText.textContent = 'Syncing...';
      } else if (appState.syncStatus === 'error') {
        dom.saveStatusText.textContent = 'Sync Error';
      } else {
        dom.saveStatusText.textContent = 'Cloud Synced';
      }
      return;
    }

    if (isSaving) {
      dom.saveStatusText.textContent = 'Saving...';
      return;
    }
    dom.saveStatusText.textContent = mode === 'file' ? 'Local Saved' : 'Browser Saved';
  }

  function showToast(message, options = {}) {
    const toast = document.createElement('div');
    toast.className = 'toast';

    const span = document.createElement('span');
    span.textContent = message;
    toast.appendChild(span);

    if (options.showUndo && appState.store && appState.store.canUndo()) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'toast-undo-btn';
      undoBtn.textContent = 'Undo';
      undoBtn.addEventListener('click', () => {
        appState.store.undo();
        toast.remove();
      });
      toast.appendChild(undoBtn);
    }

    dom.toastContainer.appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) {
        toast.remove();
      }
    }, options.durationMs || 3800);
  }

  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    dom.themeIconSun.classList.toggle('hidden', mode === 'dark');
    dom.themeIconMoon.classList.toggle('hidden', mode !== 'dark');
  }

  function updateQuickColorSwatch() {
    const color = Store.PALETTE[appState.quickColorIndex % Store.PALETTE.length];
    dom.quickColorDot.style.background = color.hex;
    dom.quickColorBtn.title = `Color: ${color.label} (click to cycle)`;
  }

  function applyProjectHighlight() {
    const targetId = appState.hoveredProjectId;
    const chips = dom.calendarTbody.querySelectorAll('[data-slot-chip]');
    chips.forEach((chip) => {
      chip.classList.toggle('is-project-highlighted', Boolean(targetId && chip.dataset.projectId === targetId));
    });
  }

  function renderToolbar(state, weekDays) {
    dom.weekRangeLabel.textContent = Store.formatWeekRange(weekDays);
    dom.weekCodeBadge.textContent = appState.activeWeekKey;

    dom.btnUndo.disabled = !appState.store.canUndo();
    dom.btnRedo.disabled = !appState.store.canRedo();

    const showWeekends = state.settings.showWeekends;
    dom.btnToggleWeekends.textContent = showWeekends ? 'Mon–Sun' : 'Mon–Fri';
    dom.btnToggleWeekends.classList.toggle('is-active', showWeekends);

    const currentWeekKey = Store.getISOWeekKey(new Date());
    dom.btnToday.disabled = appState.activeWeekKey === currentWeekKey;

    dom.btnRemoveSlot.disabled = state.settings.slotCount <= 1;
    dom.btnAddSlot.disabled = state.settings.slotCount >= Store.MAX_SLOTS;

    applyTheme(state.settings.theme);
  }

  function buildProjectMetaHtml(project, opts = {}) {
    const pills = [];

    if (!project.done && project.status && project.status !== 'active') {
      const label = STATUS_LABELS[project.status] || project.status;
      pills.push(
        `<button type="button" class="meta-pill status-pill-tag is-status-${escapeHtml(project.status)}" data-no-drag data-action="project-status" data-project-id="${escapeHtml(project.id)}" title="Click to change status">${escapeHtml(label)}</button>`
      );
    }

    if (opts.showCategoryTag && project.categoryId && opts.categoryMap && opts.categoryMap[project.categoryId]) {
      const cat = opts.categoryMap[project.categoryId];
      pills.push(
        `<span class="meta-pill meta-cat-tag" style="--cat-accent:${colorHex(cat.color)}" title="Category: ${escapeHtml(cat.name)}"><span class="category-dot"></span>${escapeHtml(cat.name)}</span>`
      );
    }

    if (project.deadline) {
      const dm = formatDeadlineMeta(project.deadline);
      pills.push(`<span class="meta-pill ${dm.statusClass}" title="${escapeHtml(dm.text)}">${escapeHtml(dm.shortText)}</span>`);
    }

    if (Array.isArray(project.process) && project.process.length > 0) {
      const done = project.process.filter((t) => t.done).length;
      const total = project.process.length;
      const doneClass = done === total ? 'is-done' : '';
      pills.push(`<span class="meta-pill ${doneClass}" title="Process tasks: ${done} of ${total} completed">${done}/${total}</span>`);
    }

    if (typeof project.scope === 'string' && project.scope.trim()) {
      pills.push('<span class="meta-pill" title="Has Scope description">Scope</span>');
    }

    if (pills.length === 0) {
      return '';
    }
    return `<div class="project-meta-row">${pills.join('')}</div>`;
  }

  const SORT_LABELS = { manual: 'Manual', name: 'A–Z', deadline: 'Deadline', recent: 'Recent' };

  function renderProjectChip(project, globalIndex, chipOpts = {}) {
    const hex = colorHex(project.color);
    const isDone = Boolean(project.done);
    const isUrgent = !isDone && project.status === 'urgent';
    const isDeferred = !isDone && Store.isDeferredStatus(project.status);
    const days = appState.store.getProjectScheduleDays(appState.activeWeekKey, project.id);
    const badgesHtml = days.length
      ? `<div class="project-day-badges">${days
          .map((d) => `<span class="day-mini-badge" title="Scheduled ${escapeHtml(d.label)}">${escapeHtml(d.badge)}</span>`)
          .join('')}</div>`
      : '';
    const metaHtml = buildProjectMetaHtml(project, chipOpts);

    return `
      <div
        class="project-chip${isDone ? ' is-done' : ''}${isUrgent ? ' is-urgent' : ''}${isDeferred ? ' is-deferred' : ''}"
        data-drag-source="project"
        data-project-chip="true"
        data-project-id="${escapeHtml(project.id)}"
        data-project-index="${globalIndex}"
        style="--chip-accent: ${hex};"
        title="Double-click to open Scope, Process &amp; Deadline"
      >
        <span class="drag-grip" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></span>
        <button
          class="project-done-btn${isDone ? ' is-checked' : ''}"
          type="button"
          data-no-drag
          data-action="toggle-project-done"
          data-project-id="${escapeHtml(project.id)}"
          aria-pressed="${isDone ? 'true' : 'false'}"
          aria-label="Mark ${escapeHtml(project.name)} as ${isDone ? 'not done' : 'done'}"
          title="${isDone ? 'Mark as not done' : 'Mark as done'}"
        >
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.5l3.2 3.2L13 4.8"/></svg>
        </button>
        <div class="project-main">
          <span class="project-name" title="${escapeHtml(project.name)}">${escapeHtml(project.name)}</span>
          ${metaHtml}
        </div>
        ${badgesHtml}
        <div class="chip-actions" data-no-drag>
          <button class="chip-icon-btn" type="button" data-action="project-status" data-project-id="${escapeHtml(project.id)}" title="Set status (Urgent, Postponed, Delayed, On Hold)" aria-label="Set status for ${escapeHtml(project.name)}">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2.5v11"/><path d="M3.5 3h8.2l-1.5 2.8 1.5 2.7H3.5"/></svg>
          </button>
          <button class="chip-icon-btn" type="button" data-action="edit-project" data-project-id="${escapeHtml(project.id)}" title="Open Scope, Process &amp; Deadline" aria-label="Edit ${escapeHtml(project.name)}">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 2.5l2 2-8 8H3.5v-2l8-8z"/></svg>
          </button>
          <button class="chip-icon-btn" type="button" data-action="delete-project" data-project-id="${escapeHtml(project.id)}" title="Delete project" aria-label="Delete ${escapeHtml(project.name)}">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function renderGroup({ id, name, hex, sort, index, projects, indexMap, showHeader, isEmptyNone, isPinnedBottom, emptyHintText, chipOpts }) {
    const collapsed = showHeader && Boolean(appState.uiPrefs.collapsed[id]);
    const chipsHtml = projects.map((p) => renderProjectChip(p, indexMap.get(p.id), chipOpts)).join('');
    const emptyText =
      emptyHintText ||
      (id === NONE_GROUP ? 'Drag projects here to remove them from a category' : 'Drag projects here');
    const bodyHtml = chipsHtml || `<div class="category-empty">${emptyText}</div>`;
    const isRealCategory = id !== NONE_GROUP && id !== DEFERRED_GROUP && id !== DONE_GROUP;
    const canSort = !isPinnedBottom;
    const sortBadge =
      canSort && sort !== 'manual'
        ? `<span class="category-sort-badge" title="Sorted by ${escapeHtml(SORT_LABELS[sort])}">${escapeHtml(SORT_LABELS[sort])}</span>`
        : '';

    const actionsHtml = isPinnedBottom
      ? ''
      : `
          <div class="category-actions" data-no-drag>
            <button class="chip-icon-btn" type="button" data-action="category-add-project" data-category-id="${escapeHtml(id)}" title="Add a project to ${escapeHtml(name)}" aria-label="Add project to ${escapeHtml(name)}">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 3.5v9M3.5 8h9"/></svg>
            </button>
            <button class="chip-icon-btn" type="button" data-action="category-sort" data-category-id="${escapeHtml(id)}" title="Sort projects" aria-label="Sort ${escapeHtml(name)}">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3v10M2.8 10.8L5 13l2.2-2.2M11 13V3M8.8 5.2L11 3l2.2 2.2"/></svg>
            </button>
            ${
              isRealCategory
                ? `<button class="chip-icon-btn" type="button" data-action="category-edit" data-category-id="${escapeHtml(id)}" title="Rename, recolor or delete" aria-label="Edit ${escapeHtml(name)}">
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 2.5l2 2-8 8H3.5v-2l8-8z"/></svg>
                  </button>`
                : ''
            }
          </div>
      `;

    const headerHtml = showHeader
      ? `
        <div
          class="category-header"
          ${isRealCategory ? `data-drag-source="category" data-category-id="${escapeHtml(id)}" data-category-index="${index}"` : `data-category-id="${escapeHtml(id)}"`}
          data-category-toggle="${escapeHtml(id)}"
          title="${isRealCategory ? 'Click to open or close · drag to reorder' : 'Click to open or close'}"
        >
          <span class="category-caret" aria-hidden="true">
            <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5L10.5 8L6 12.5"/></svg>
          </span>
          <span class="category-dot" aria-hidden="true"></span>
          <span class="category-name">${escapeHtml(name)}</span>
          <span class="count-badge">${projects.length}</span>
          ${sortBadge}
          ${actionsHtml}
        </div>
      `
      : '';

    const classes = ['category-group'];
    if (!showHeader) classes.push('is-headless');
    if (isEmptyNone) classes.push('is-empty-none');
    if (isPinnedBottom) classes.push('is-pinned-bottom');

    return `
      <div
        class="${classes.join(' ')}"
        data-category-group
        data-category-id="${escapeHtml(id)}"
        ${isRealCategory ? `data-category-index="${index}"` : ''}
        data-collapsed="${collapsed ? 'true' : 'false'}"
        data-sort="${escapeHtml(sort || 'manual')}"
        data-has-header="${showHeader ? 'true' : 'false'}"
        style="--cat-accent: ${hex};"
      >
        ${headerHtml}
        <div class="category-body" data-category-body>${bodyHtml}</div>
      </div>
    `;
  }

  function renderProjects(state) {
    const projects = state.projects;
    const categories = state.categories || [];
    dom.projectsCount.textContent = String(projects.length);

    if (projects.length === 0 && categories.length === 0) {
      dom.projectsList.innerHTML =
        '<div class="empty-projects-state">No projects yet.<br>Add one above or use <strong>+ Bulk</strong>.</div>';
      return;
    }

    const indexMap = new Map(projects.map((p, idx) => [p.id, idx]));
    const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const activeProjects = projects.filter((p) => !p.done && !Store.isDeferredStatus(p.status));
    const deferredProjects = projects.filter(
      (p) => !p.done && Store.isDeferredStatus(p.status) && passesFilter(groupIdOf(p))
    );
    const doneProjects = projects.filter((p) => Boolean(p.done) && passesFilter(groupIdOf(p)));
    const parts = [];

    if (categories.length === 0) {
      parts.push(
        renderGroup({
          id: NONE_GROUP,
          name: 'Projects',
          hex: 'transparent',
          sort: state.settings.uncategorizedSort || 'manual',
          index: -1,
          projects: Store.getSortedGroupProjects(activeProjects, null, state.settings.uncategorizedSort),
          indexMap,
          showHeader: false,
          isEmptyNone: false,
        })
      );
    } else {
      categories.forEach((cat, idx) => {
        if (!passesFilter(cat.id)) {
          return;
        }
        parts.push(
          renderGroup({
            id: cat.id,
            name: cat.name,
            hex: colorHex(cat.color),
            sort: cat.sort || 'manual',
            index: idx,
            projects: Store.getSortedGroupProjects(activeProjects, cat.id, cat.sort),
            indexMap,
            showHeader: true,
            isEmptyNone: false,
          })
        );
      });

      if (passesFilter(NONE_GROUP)) {
        const noneProjects = Store.getSortedGroupProjects(activeProjects, null, state.settings.uncategorizedSort);
        parts.push(
          renderGroup({
            id: NONE_GROUP,
            name: 'Uncategorized',
            hex: '#8C8C96',
            sort: state.settings.uncategorizedSort || 'manual',
            index: -1,
            projects: noneProjects,
            indexMap,
            showHeader: true,
            isEmptyNone: noneProjects.length === 0,
          })
        );
      }

      if (parts.length === 0 && deferredProjects.length === 0 && doneProjects.length === 0) {
        parts.push('<div class="empty-projects-state">No categories match this filter.</div>');
      }
    }

    // Pinned-to-bottom folders: Postponed & Delayed (always rendered; hidden when empty unless dragging) + Completed
    parts.push(
      renderGroup({
        id: DEFERRED_GROUP,
        name: 'Postponed & Delayed',
        hex: '#D98218',
        sort: 'manual',
        index: -1,
        projects: deferredProjects,
        indexMap,
        showHeader: true,
        isEmptyNone: deferredProjects.length === 0,
        isPinnedBottom: true,
        emptyHintText: 'Drop here to postpone',
        chipOpts: { showCategoryTag: categories.length > 0, categoryMap },
      })
    );

    if (doneProjects.length > 0) {
      parts.push(
        renderGroup({
          id: DONE_GROUP,
          name: 'Completed',
          hex: '#2A9D6F',
          sort: 'manual',
          index: -1,
          projects: doneProjects,
          indexMap,
          showHeader: true,
          isEmptyNone: false,
          isPinnedBottom: true,
          chipOpts: { showCategoryTag: categories.length > 0, categoryMap },
        })
      );
    }

    dom.projectsList.innerHTML = parts.join('');
  }

  function renderCategoryFilterBar(state) {
    const categories = state.categories || [];
    if (categories.length === 0) {
      dom.categoryFilterBar.classList.add('hidden');
      dom.categoryFilterBar.innerHTML = '';
      return;
    }
    const filter = activeFilter();
    const counts = new Map();
    for (const p of state.projects) {
      const gid = groupIdOf(p);
      counts.set(gid, (counts.get(gid) || 0) + 1);
    }

    const pills = [
      `<button type="button" class="filter-pill ${filter.length === 0 ? 'is-active' : ''}" data-filter-id="__all">All</button>`,
      ...categories.map(
        (c) =>
          `<button type="button" class="filter-pill ${filter.includes(c.id) ? 'is-active' : ''}" data-filter-id="${escapeHtml(c.id)}" style="--cat-accent:${colorHex(c.color)}"><span class="category-dot"></span>${escapeHtml(c.name)}<span class="filter-count">${counts.get(c.id) || 0}</span></button>`
      ),
    ];
    if ((counts.get(NONE_GROUP) || 0) > 0 || filter.includes(NONE_GROUP)) {
      pills.push(
        `<button type="button" class="filter-pill ${filter.includes(NONE_GROUP) ? 'is-active' : ''}" data-filter-id="${NONE_GROUP}" style="--cat-accent:#8C8C96"><span class="category-dot"></span>Uncategorized<span class="filter-count">${counts.get(NONE_GROUP) || 0}</span></button>`
      );
    }
    dom.categoryFilterBar.innerHTML = pills.join('');
    dom.categoryFilterBar.classList.remove('hidden');
  }

  function fillCategorySelect(selectEl, selectedId) {
    const state = appState.store.getState();
    const categories = state.categories || [];
    const options = ['<option value="">No category</option>']
      .concat(categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`))
      .join('');
    selectEl.innerHTML = options;
    const exists = categories.some((c) => c.id === selectedId);
    selectEl.value = exists ? selectedId : '';
  }

  function renderQuickAddCategory(state) {
    const categories = state.categories || [];
    if (categories.length === 0) {
      dom.quickAddCategory.classList.add('hidden');
      dom.quickAddCategory.innerHTML = '<option value="">No category</option>';
      return;
    }
    let current = dom.quickAddCategory.value;
    // If exactly one real category is filtered, default new projects into it
    const filter = activeFilter().filter((id) => id !== NONE_GROUP);
    if (!current && filter.length === 1 && activeFilter().length === 1) {
      current = filter[0];
    }
    fillCategorySelect(dom.quickAddCategory, current);
    dom.quickAddCategory.classList.remove('hidden');
  }

  function renderCalendarTable(state, weekDays) {
    const slotCount = state.settings.slotCount;
    const slotLabels = state.settings.slotLabels;
    const weekSlots = appState.store.getWeekSlots(appState.activeWeekKey);
    const projectsMap = appState.store.getProjectsMap();

    const headCells = weekDays
      .map((day) => {
        const filled = weekSlots[day.key].filter(Boolean).length;
        return `
          <th class="day-th ${day.isToday ? 'is-today' : ''}" data-day-col="${day.key}">
            <div class="day-header-top">
              <span class="day-name">${escapeHtml(day.label)}</span>
              <span class="day-fill-count">${filled}/${slotCount}</span>
            </div>
            <div class="day-date-sub">
              <span>${escapeHtml(day.dateStr)}</span>
              ${day.isToday ? '<span class="today-tag">Today</span>' : ''}
            </div>
          </th>
        `;
      })
      .join('');

    dom.calendarThead.innerHTML = `<tr><th class="slot-gutter-th">Slots</th>${headCells}</tr>`;

    const rowsHtml = [];
    for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
      const slotLabel = slotLabels[slotIndex] || `Slot ${slotIndex + 1}`;
      const dayCells = weekDays
        .map((day) => {
          const entry = weekSlots[day.key][slotIndex];
          const project = entry ? projectsMap[entry.projectId] : null;

          if (!project) {
            return `
              <td
                class="slot-td"
                data-drop-type="slot"
                data-day-key="${day.key}"
                data-slot-index="${slotIndex}"
                data-occupied="false"
              >
                <div class="slot-box">
                  <div class="slot-empty" data-slot-empty="true"></div>
                </div>
              </td>
            `;
          }

          const hex = colorHex(project.color);
          const dimmed = !passesFilter(groupIdOf(project));
          const isDone = Boolean(project.done);
          const hasStatusTag = !isDone && project.status && project.status !== 'active';
          const statusBadgeHtml = hasStatusTag
            ? `<span class="slot-status-pill is-status-${escapeHtml(project.status)}">${escapeHtml(STATUS_LABELS[project.status] || project.status)}</span>`
            : '';
          const noteHtml =
            entry.note || statusBadgeHtml
              ? `<div class="slot-chip-sub">${statusBadgeHtml}${entry.note ? `<span class="slot-chip-note" title="${escapeHtml(entry.note)}">${escapeHtml(entry.note)}</span>` : ''}</div>`
              : '';
          const doneBadgeHtml = isDone
            ? '<span class="slot-done-badge" title="Completed" aria-label="Completed"><svg width="9" height="9" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8.5l3.2 3.2L13 4.8"/></svg></span>'
            : '';

          return `
            <td
              class="slot-td"
              data-drop-type="slot"
              data-day-key="${day.key}"
              data-slot-index="${slotIndex}"
              data-occupied="true"
            >
              <div class="slot-box">
                <div
                  class="slot-chip${dimmed ? ' is-filtered-out' : ''}${isDone ? ' is-done' : ''}"
                  data-drag-source="slot"
                  data-slot-chip="true"
                  data-project-id="${escapeHtml(project.id)}"
                  data-day-key="${day.key}"
                  data-slot-index="${slotIndex}"
                  style="--chip-accent: ${hex};"
                >
                  <div class="slot-chip-header">
                    <span class="slot-chip-title-wrap">${doneBadgeHtml}<span class="slot-chip-title" title="${escapeHtml(project.name)}">${escapeHtml(project.name)}</span></span>
                    <button
                      class="slot-remove-btn"
                      type="button"
                      data-no-drag
                      data-action="remove-slot"
                      data-day-key="${day.key}"
                      data-slot-index="${slotIndex}"
                      title="Remove from slot"
                      aria-label="Remove ${escapeHtml(project.name)} from ${escapeHtml(day.label)}"
                    >
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>
                    </button>
                  </div>
                  ${noteHtml}
                </div>
              </div>
            </td>
          `;
        })
        .join('');

      rowsHtml.push(`
        <tr>
          <td class="slot-label-td">
            <button
              class="slot-label-btn"
              type="button"
              data-action="edit-slot-label"
              data-slot-index="${slotIndex}"
              title="Click to rename ${escapeHtml(slotLabel)}"
            >${escapeHtml(slotLabel)}</button>
          </td>
          ${dayCells}
        </tr>
      `);
    }

    dom.calendarTbody.innerHTML = rowsHtml.join('');
    applyProjectHighlight();
  }

  function renderAll() {
    const state = appState.store.getState();
    const weekDays = Store.getWeekDays(appState.activeWeekKey, state.settings.showWeekends);
    renderToolbar(state, weekDays);
    renderCategoryFilterBar(state);
    renderQuickAddCategory(state);
    renderProjects(state);
    renderCalendarTable(state, weekDays);
    syncModalFields(state);
    setStatusPill(appState.persistenceMode, false);
  }

  function syncModalFields(state) {
    const gistCfg = GistSyncAdapter.getConfig();
    const isConnected = GistSyncAdapter.isConfigured(gistCfg);

    if (document.activeElement !== dom.gistToken && gistCfg.token) {
      dom.gistToken.value = gistCfg.token;
    }
    if (document.activeElement !== dom.gistId && gistCfg.gistId) {
      dom.gistId.value = gistCfg.gistId;
    }

    dom.gistStatusPill.textContent = isConnected ? 'Connected' : 'Not Connected';
    dom.gistStatusPill.classList.toggle('is-connected', isConnected);
    if (isConnected) {
      const syncedStr = gistCfg.lastSyncedAt
        ? `Last synced ${new Date(gistCfg.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : 'Connected to private GitHub Gist';
      dom.gistStatusMeta.textContent = `${syncedStr} · Gist ID: ${gistCfg.gistId}`;
    } else {
      dom.gistStatusMeta.textContent = 'Sync projects and weekly slots across your PC and phone for free.';
    }

    dom.btnGistSyncNow.classList.toggle('hidden', !isConnected);
    dom.btnGistCopyLink.classList.toggle('hidden', !isConnected);
    dom.btnGistDisconnect.classList.toggle('hidden', !isConnected);

    const notion = state.integrations.notion;
    const gcal = state.integrations.googleCalendar;

    if (document.activeElement !== dom.notionDbId) {
      dom.notionDbId.value = notion.databaseId || '';
    }
    if (document.activeElement !== dom.notionTitleProp) {
      dom.notionTitleProp.value = notion.titleProperty || 'Name';
    }
    if (document.activeElement !== dom.notionStatusFilter) {
      dom.notionStatusFilter.value = notion.statusFilter || '';
    }

    if (document.activeElement !== dom.gcalId) {
      dom.gcalId.value = gcal.calendarId || 'primary';
    }
    dom.gcalMode.value = gcal.syncMode || 'all-day';

    dom.notionStatusPill.textContent = appState.serverIntegrations.notion ? 'Connected' : 'Not Connected';
    dom.notionStatusPill.classList.toggle('is-connected', appState.serverIntegrations.notion);

    dom.calendarStatusPill.textContent = appState.serverIntegrations.googleCalendar ? 'Connected' : 'Export Ready';
    dom.calendarStatusPill.classList.toggle('is-connected', appState.serverIntegrations.googleCalendar);
  }

  // Project Details Modal (SCOPE, PROCESS, DEADLINE)
  function renderProjectDetailColors() {
    const selectedColor = appState.detailDraft ? appState.detailDraft.color : Store.PALETTE[0].id;
    dom.pdAccentBar.style.background = colorHex(selectedColor);
    dom.pdColors.innerHTML = Store.PALETTE.map(
      (c) =>
        `<button type="button" class="swatch-btn ${c.id === selectedColor ? 'is-selected' : ''}" data-color-id="${c.id}" style="background:${c.hex}" title="${c.label}" aria-label="${c.label}"></button>`
    ).join('');
  }

  function renderProjectDetailProcess() {
    const list = appState.detailDraft ? appState.detailDraft.process : [];
    const total = list.length;
    const doneCount = list.filter((item) => item.done).length;
    const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

    dom.pdProcessCount.textContent = `${doneCount} / ${total} done`;
    dom.pdProcessProgress.style.width = `${pct}%`;

    if (total === 0) {
      dom.pdProcessList.innerHTML = '<div class="pd-process-empty">No tasks yet. Add the steps for this project above.</div>';
      return;
    }

    dom.pdProcessList.innerHTML = list
      .map(
        (task, idx) => `
          <div class="pd-task-row ${task.done ? 'is-done' : ''}" data-task-index="${idx}">
            <input class="pd-task-checkbox" type="checkbox" data-task-toggle="${idx}" ${task.done ? 'checked' : ''} aria-label="Mark task done" />
            <input class="pd-task-text" type="text" data-task-edit="${idx}" value="${escapeHtml(task.text)}" maxlength="120" />
            <button class="pd-task-delete-btn" type="button" data-task-delete="${idx}" title="Delete task" aria-label="Delete task">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>
            </button>
          </div>
        `
      )
      .join('');
  }

  function updateProjectDetailDeadlineBadge() {
    const val = dom.pdDeadline.value;
    const dm = formatDeadlineMeta(val);
    dom.pdDeadlineBadge.textContent = dm.text;
    dom.pdDeadlineBadge.className = `pd-deadline-badge ${dm.statusClass}`.trim();
  }

  function openProjectDetailModal(projectId) {
    const project = appState.store.getProjectsMap()[projectId];
    if (!project) {
      return;
    }
    closeAllPopovers();
    closeIntegrationsModal();

    appState.detailProjectId = projectId;
    appState.detailCreateSlot = null;
    appState.detailDraft = {
      name: project.name,
      color: project.color,
      scope: typeof project.scope === 'string' ? project.scope : '',
      process: Array.isArray(project.process)
        ? project.process.map((t) => ({ id: t.id || makeTaskId(), text: t.text, done: Boolean(t.done) }))
        : [],
      deadline: project.deadline || '',
    };

    dom.pdSlotContext.classList.add('hidden');
    dom.pdSlotContext.textContent = '';
    dom.pdDeleteBtn.classList.remove('hidden');
    dom.pdSaveBtn.textContent = 'Done';
    dom.pdName.placeholder = 'Project name';
    dom.pdName.value = appState.detailDraft.name;
    dom.pdDone.checked = Boolean(project.done);
    dom.pdStatus.value = project.status || 'active';
    fillCategorySelect(dom.pdCategory, project.categoryId || '');
    dom.pdCategory.closest('.pd-category-row').classList.toggle('hidden', (appState.store.getState().categories || []).length === 0);
    dom.pdScope.value = appState.detailDraft.scope;
    dom.pdDeadline.value = appState.detailDraft.deadline;
    dom.pdTaskInput.value = '';

    renderProjectDetailColors();
    renderProjectDetailProcess();
    updateProjectDetailDeadlineBadge();

    dom.projectDetailModal.classList.remove('hidden');
    dom.pdScope.focus();
  }

  function openCreateProjectForSlotModal(dayKey, slotIndex) {
    closeAllPopovers();
    closeIntegrationsModal();

    const state = appState.store.getState();
    const dayMeta = Store.ALL_DAY_META.find((d) => d.key === dayKey);
    const slotLabel = state.settings.slotLabels[slotIndex] || `Slot ${slotIndex + 1}`;
    const nextColor = Store.PALETTE[state.projects.length % Store.PALETTE.length].id;

    appState.detailProjectId = null;
    appState.detailCreateSlot = { dayKey, slotIndex };
    appState.detailDraft = {
      name: '',
      color: nextColor,
      scope: '',
      process: [],
      deadline: '',
    };

    dom.pdSlotContext.textContent = `New project · ${dayMeta ? dayMeta.label : dayKey} · ${slotLabel}`;
    dom.pdSlotContext.classList.remove('hidden');
    dom.pdDeleteBtn.classList.add('hidden');
    dom.pdSaveBtn.textContent = 'Create & Place';
    dom.pdName.placeholder = 'New project name...';
    dom.pdName.value = '';
    dom.pdDone.checked = false;
    dom.pdStatus.value = 'active';

    const activeSingleCat = activeFilter().filter((id) => id !== NONE_GROUP);
    const defaultCat = activeSingleCat.length === 1 && activeFilter().length === 1 ? activeSingleCat[0] : '';
    fillCategorySelect(dom.pdCategory, defaultCat);
    dom.pdCategory.closest('.pd-category-row').classList.toggle('hidden', (state.categories || []).length === 0);
    dom.pdScope.value = '';
    dom.pdDeadline.value = '';
    dom.pdTaskInput.value = '';

    renderProjectDetailColors();
    renderProjectDetailProcess();
    updateProjectDetailDeadlineBadge();

    dom.projectDetailModal.classList.remove('hidden');
    dom.pdName.focus();
  }

  function closeProjectDetailModal() {
    dom.projectDetailModal.classList.add('hidden');
    appState.detailProjectId = null;
    appState.detailCreateSlot = null;
    appState.detailDraft = null;
  }

  function addDraftTaskFromInput() {
    if (!appState.detailDraft) {
      return;
    }
    const text = dom.pdTaskInput.value.trim();
    if (!text) {
      dom.pdTaskInput.focus();
      return;
    }
    appState.detailDraft.process.push({
      id: makeTaskId(),
      text,
      done: false,
    });
    dom.pdTaskInput.value = '';
    renderProjectDetailProcess();
    dom.pdTaskInput.focus();
  }

  function saveProjectDetailModal(silentOnEmptyCreate = false) {
    if (!appState.detailDraft) {
      closeProjectDetailModal();
      return;
    }
    const pendingTaskText = dom.pdTaskInput.value.trim();
    if (pendingTaskText) {
      appState.detailDraft.process.push({
        id: makeTaskId(),
        text: pendingTaskText,
        done: false,
      });
    }

    if (appState.detailCreateSlot) {
      const cleanName = dom.pdName.value.trim();
      if (!cleanName) {
        if (silentOnEmptyCreate) {
          closeProjectDetailModal();
          return;
        }
        dom.pdName.focus();
        showToast('Enter a project name first');
        return;
      }
      const { dayKey, slotIndex } = appState.detailCreateSlot;
      appState.store.createProjectInSlot(appState.activeWeekKey, dayKey, slotIndex, {
        name: cleanName,
        color: appState.detailDraft.color,
        scope: dom.pdScope.value,
        process: appState.detailDraft.process,
        deadline: dom.pdDeadline.value,
        categoryId: dom.pdCategory.value || null,
        status: dom.pdStatus.value || 'active',
        done: Boolean(dom.pdDone.checked),
      });
      closeProjectDetailModal();
      return;
    }

    if (!appState.detailProjectId) {
      closeProjectDetailModal();
      return;
    }
    const cleanName = dom.pdName.value.trim() || appState.detailDraft.name;
    appState.store.updateProject(appState.detailProjectId, {
      name: cleanName,
      color: appState.detailDraft.color,
      scope: dom.pdScope.value,
      process: appState.detailDraft.process,
      deadline: dom.pdDeadline.value,
      categoryId: dom.pdCategory.value || null,
      status: dom.pdStatus.value || 'active',
      done: Boolean(dom.pdDone.checked),
    });

    closeProjectDetailModal();
  }

  // Popover Positioning Helpers
  function closeAllPopovers(autoSaveSlotNote = false) {
    if (autoSaveSlotNote && appState.activeSlotTarget && !dom.slotPopover.classList.contains('hidden')) {
      appState.store.updateSlotNote(
        appState.activeWeekKey,
        appState.activeSlotTarget.dayKey,
        appState.activeSlotTarget.slotIndex,
        dom.slotNoteInput.value
      );
    }
    dom.slotPopover.classList.add('hidden');
    dom.slotLabelPopover.classList.add('hidden');
    closeSortPopover();
    closeStatusPopover();
    appState.activeSlotTarget = null;
    appState.activeSlotLabelIndex = null;
  }

  function openStatusPopover(projectId, anchorEl) {
    const project = appState.store.getProjectsMap()[projectId];
    if (!project) {
      return;
    }
    dom.slotPopover.classList.add('hidden');
    dom.slotLabelPopover.classList.add('hidden');
    closeSortPopover();
    appState.statusPopoverProjectId = projectId;
    const current = project.status || 'active';
    dom.projectStatusPopover.querySelectorAll('[data-status-value]').forEach((btn) => {
      btn.classList.toggle('is-selected', !project.done && btn.dataset.statusValue === current);
    });
    placePopoverNear(dom.projectStatusPopover, anchorEl.getBoundingClientRect());
  }

  function closeStatusPopover() {
    if (dom.projectStatusPopover) {
      dom.projectStatusPopover.classList.add('hidden');
    }
    appState.statusPopoverProjectId = null;
  }

  function openSortPopover(groupId, anchorEl) {
    const state = appState.store.getState();
    const current =
      groupId === NONE_GROUP
        ? state.settings.uncategorizedSort || 'manual'
        : ((state.categories || []).find((c) => c.id === groupId) || {}).sort || 'manual';
    dom.slotPopover.classList.add('hidden');
    dom.slotLabelPopover.classList.add('hidden');
    appState.sortGroupId = groupId;
    dom.categorySortPopover.querySelectorAll('[data-sort-mode]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.sortMode === current);
    });
    placePopoverNear(dom.categorySortPopover, anchorEl.getBoundingClientRect());
  }

  function closeSortPopover() {
    if (dom.categorySortPopover) {
      dom.categorySortPopover.classList.add('hidden');
    }
    appState.sortGroupId = null;
  }

  function renderCategoryModalColors() {
    dom.catAccentBar.style.background = colorHex(appState.categoryDraftColor);
    dom.catColors.innerHTML = Store.PALETTE.map(
      (c) =>
        `<button type="button" class="swatch-btn ${c.id === appState.categoryDraftColor ? 'is-selected' : ''}" data-color-id="${c.id}" style="background:${c.hex}" title="${c.label}" aria-label="${c.label}"></button>`
    ).join('');
  }

  function openCategoryModal(categoryId) {
    closeAllPopovers();
    const state = appState.store.getState();
    const cat = categoryId ? (state.categories || []).find((c) => c.id === categoryId) : null;
    appState.editingCategoryId = cat ? cat.id : null;
    appState.categoryDraftColor = cat
      ? cat.color
      : Store.PALETTE[(state.categories || []).length % Store.PALETTE.length].id;
    dom.categoryModalTitle.textContent = cat ? 'Edit Category' : 'New Category';
    dom.catName.value = cat ? cat.name : '';
    dom.catDeleteBtn.classList.toggle('hidden', !cat);
    renderCategoryModalColors();
    dom.categoryModal.classList.remove('hidden');
    dom.catName.focus();
    dom.catName.select();
  }

  function closeCategoryModal() {
    if (dom.categoryModal) {
      dom.categoryModal.classList.add('hidden');
    }
    appState.editingCategoryId = null;
  }

  function placePopoverNear(popoverEl, anchorRect) {
    popoverEl.classList.remove('hidden');
    const popRect = popoverEl.getBoundingClientRect();
    const pad = 12;
    let left = anchorRect.left;
    let top = anchorRect.bottom + 6;

    if (left + popRect.width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - popRect.width - pad);
    }
    if (top + popRect.height > window.innerHeight - pad) {
      top = Math.max(pad, anchorRect.top - popRect.height - 6);
    }

    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;
  }

  function openSlotNotePopover(dayKey, slotIndex, anchorEl) {
    const state = appState.store.getState();
    const weekSlots = appState.store.getWeekSlots(appState.activeWeekKey);
    const entry = weekSlots[dayKey] && weekSlots[dayKey][slotIndex];
    if (!entry) {
      return;
    }
    const project = appState.store.getProjectsMap()[entry.projectId];
    if (!project) {
      return;
    }
    const dayMeta = Store.ALL_DAY_META.find((d) => d.key === dayKey);
    const slotLabel = state.settings.slotLabels[slotIndex] || `Slot ${slotIndex + 1}`;

    closeAllPopovers();
    appState.activeSlotTarget = { dayKey, slotIndex };

    dom.slotPopoverProject.textContent = project.name;
    dom.slotPopoverProject.style.setProperty('--chip-accent', colorHex(project.color));
    dom.slotPopoverDay.textContent = `${dayMeta ? dayMeta.shortLabel : dayKey} · ${slotLabel}`;
    dom.slotNoteInput.value = entry.note || '';

    placePopoverNear(dom.slotPopover, anchorEl.getBoundingClientRect());
    dom.slotNoteInput.focus();
  }

  function openSlotLabelPopover(slotIndex, anchorEl) {
    const state = appState.store.getState();
    closeAllPopovers();
    appState.activeSlotLabelIndex = slotIndex;
    dom.slotLabelInput.value = state.settings.slotLabels[slotIndex] || `Slot ${slotIndex + 1}`;
    placePopoverNear(dom.slotLabelPopover, anchorEl.getBoundingClientRect());
    dom.slotLabelInput.focus();
    dom.slotLabelInput.select();
  }

  function openIntegrationsModal(tabName = 'sync') {
    closeAllPopovers();
    closeProjectDetailModal();
    setModalTab(tabName);
    syncModalFields(appState.store.getState());
    dom.integrationsModal.classList.remove('hidden');
  }

  function closeIntegrationsModal() {
    dom.integrationsModal.classList.add('hidden');
  }

  function setModalTab(tabName) {
    appState.activeModalTab = tabName;
    dom.modalTabs.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabName);
    });
    Object.entries(dom.tabPanels).forEach(([key, panel]) => {
      panel.classList.toggle('hidden', key !== tabName);
    });
  }

  // Cloud Sync (GitHub Gist)
  function showGistFeedback(msg) {
    dom.gistSyncFeedback.textContent = msg;
    dom.gistSyncFeedback.classList.remove('hidden');
  }

  async function pushStateToGistNow() {
    if (!GistSyncAdapter.isConfigured()) {
      return;
    }
    appState.syncStatus = 'syncing';
    setStatusPill(appState.persistenceMode, true);

    const res = await GistSyncAdapter.pushState(GistSyncAdapter.getConfig(), appState.store.getState());
    if (res.ok) {
      appState.syncStatus = 'synced';
      setStatusPill(appState.persistenceMode, false);
      syncModalFields(appState.store.getState());
    } else {
      appState.syncStatus = 'error';
      setStatusPill(appState.persistenceMode, false);
      showToast(`Cloud sync failed: ${res.error}`);
    }
  }

  function scheduleGistPush() {
    if (!GistSyncAdapter.isConfigured()) {
      return;
    }
    if (appState.gistPushTimer) {
      clearTimeout(appState.gistPushTimer);
    }
    appState.syncStatus = 'syncing';
    setStatusPill(appState.persistenceMode, true);
    appState.gistPushTimer = setTimeout(() => {
      appState.gistPushTimer = null;
      pushStateToGistNow();
    }, 900);
  }

  async function runGistPullAndReconcile(showFeedbackToast = false) {
    if (!GistSyncAdapter.isConfigured()) {
      return;
    }
    appState.lastSyncPullAt = Date.now();
    appState.syncStatus = 'syncing';
    setStatusPill(appState.persistenceMode, true);

    const cfg = GistSyncAdapter.getConfig();
    const res = await GistSyncAdapter.pullState(cfg);
    if (!res.ok) {
      appState.syncStatus = 'error';
      setStatusPill(appState.persistenceMode, false);
      if (showFeedbackToast) {
        showToast(`Sync failed: ${res.error}`);
        showGistFeedback(`Sync error: ${res.error}`);
      }
      return;
    }

    const localState = appState.store.getState();
    const winner = GistSyncAdapter.pickNewerState(localState, res.state);

    if (winner === 'remote') {
      appState.isApplyingRemoteSync = true;
      appState.store.replaceState(res.state, false);
      await StorageAdapter.save(appState.store.getState());
      appState.isApplyingRemoteSync = false;
      appState.syncStatus = 'synced';
      setStatusPill(appState.persistenceMode, false);
      syncModalFields(appState.store.getState());
      if (showFeedbackToast) {
        showToast('Synced latest updates from GitHub Gist');
      }
      return;
    }

    if (winner === 'local') {
      await pushStateToGistNow();
      if (showFeedbackToast) {
        showToast('Pushed local changes to GitHub Gist');
      }
      return;
    }

    appState.syncStatus = 'synced';
    setStatusPill(appState.persistenceMode, false);
    syncModalFields(appState.store.getState());
    if (showFeedbackToast) {
      showToast('Already up to date');
    }
  }

  function setupEvents() {
    // Week Navigation
    dom.btnPrevWeek.addEventListener('click', () => {
      closeAllPopovers();
      appState.activeWeekKey = Store.shiftWeekKey(appState.activeWeekKey, -1);
      renderAll();
    });

    dom.btnNextWeek.addEventListener('click', () => {
      closeAllPopovers();
      appState.activeWeekKey = Store.shiftWeekKey(appState.activeWeekKey, 1);
      renderAll();
    });

    dom.btnToday.addEventListener('click', () => {
      closeAllPopovers();
      appState.activeWeekKey = Store.getISOWeekKey(new Date());
      renderAll();
    });

    dom.btnTopbarSync.addEventListener('click', () => {
      runGistPullAndReconcile(true);
    });

    // Undo / Redo
    dom.btnUndo.addEventListener('click', () => appState.store.undo());
    dom.btnRedo.addEventListener('click', () => appState.store.redo());

    // Toolbar actions
    dom.btnToggleWeekends.addEventListener('click', () => appState.store.toggleWeekends());

    dom.btnCopyPrev.addEventListener('click', () => {
      const result = appState.store.copyPreviousWeek(appState.activeWeekKey);
      if (result.ok) {
        showToast(`Copied ${result.copiedCount} slot${result.copiedCount === 1 ? '' : 's'} from ${result.prevKey}`, {
          showUndo: true,
        });
      } else {
        showToast(`No scheduled slots found in ${result.prevKey}`);
      }
    });

    dom.btnClearWeek.addEventListener('click', () => {
      if (appState.store.clearWeek(appState.activeWeekKey)) {
        showToast('Cleared scheduled slots for this week', { showUndo: true });
      } else {
        showToast('This week is already clear');
      }
    });

    dom.btnIntegrations.addEventListener('click', () => openIntegrationsModal('sync'));
    dom.btnBulkOpen.addEventListener('click', () => {
      openIntegrationsModal('notion');
      setTimeout(() => dom.bulkProjectsInput.focus(), 40);
    });
    dom.btnTheme.addEventListener('click', () => appState.store.toggleTheme());

    // Quick Add Project
    dom.quickColorBtn.addEventListener('click', () => {
      appState.quickColorIndex = (appState.quickColorIndex + 1) % Store.PALETTE.length;
      updateQuickColorSwatch();
      dom.quickAddInput.focus();
    });

    dom.quickAddForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = dom.quickAddInput.value.trim();
      if (!name) {
        dom.quickAddInput.focus();
        return;
      }
      const color = Store.PALETTE[appState.quickColorIndex % Store.PALETTE.length].id;
      const created = appState.store.addProject(name, color, dom.quickAddCategory.value || null);
      if (created) {
        if (created.categoryId && appState.uiPrefs.collapsed[created.categoryId]) {
          delete appState.uiPrefs.collapsed[created.categoryId];
          saveUiPrefs();
          renderAll();
        }
        dom.quickAddInput.value = '';
        appState.quickColorIndex = (appState.quickColorIndex + 1) % Store.PALETTE.length;
        updateQuickColorSwatch();
        dom.quickAddInput.focus();
      }
    });

    // Projects List interactions
    dom.projectsList.addEventListener('mouseover', (e) => {
      const chip = e.target.closest('[data-project-chip]');
      const nextId = chip ? chip.dataset.projectId : null;
      if (nextId !== appState.hoveredProjectId) {
        appState.hoveredProjectId = nextId;
        applyProjectHighlight();
      }
    });

    dom.projectsList.addEventListener('mouseleave', () => {
      if (appState.hoveredProjectId !== null) {
        appState.hoveredProjectId = null;
        applyProjectHighlight();
      }
    });

    dom.projectsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) {
        const header = e.target.closest('[data-category-toggle]');
        if (header && !(appState.dnd && appState.dnd.wasJustDragged())) {
          const gid = header.dataset.categoryToggle;
          if (appState.uiPrefs.collapsed[gid]) {
            delete appState.uiPrefs.collapsed[gid];
          } else {
            appState.uiPrefs.collapsed[gid] = true;
          }
          saveUiPrefs();
          renderAll();
        }
        return;
      }
      const action = btn.dataset.action;
      const projectId = btn.dataset.projectId;
      const categoryId = btn.dataset.categoryId;
      if (action === 'category-add-project') {
        if (appState.uiPrefs.collapsed[categoryId]) {
          delete appState.uiPrefs.collapsed[categoryId];
          saveUiPrefs();
          renderAll();
        }
        dom.quickAddCategory.value = categoryId === NONE_GROUP ? '' : categoryId;
        dom.quickAddInput.focus();
        return;
      }
      if (action === 'category-sort') {
        openSortPopover(categoryId, btn);
        return;
      }
      if (action === 'category-edit') {
        openCategoryModal(categoryId);
        return;
      }
      if (action === 'toggle-project-done') {
        appState.store.toggleProjectDone(projectId);
        return;
      }
      if (action === 'project-status') {
        openStatusPopover(projectId, btn);
        return;
      }
      if (action === 'edit-project') {
        openProjectDetailModal(projectId);
      } else if (action === 'delete-project') {
        const deleted = appState.store.deleteProject(projectId);
        if (deleted) {
          closeAllPopovers();
          showToast(`Deleted "${deleted.name}"`, { showUndo: true });
        }
      }
    });

    dom.projectsList.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, [data-no-drag]')) {
        return;
      }
      const chip = e.target.closest('[data-project-chip]');
      if (chip) {
        openProjectDetailModal(chip.dataset.projectId);
      }
    });

    // Categories: create, filter, sort, edit
    dom.btnAddCategory.addEventListener('click', () => openCategoryModal(null));

    dom.categoryFilterBar.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-filter-id]');
      if (!pill) {
        return;
      }
      const id = pill.dataset.filterId;
      if (id === '__all') {
        appState.uiPrefs.filter = [];
      } else {
        const current = activeFilter();
        appState.uiPrefs.filter = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      }
      saveUiPrefs();
      renderAll();
    });

    dom.categorySortPopover.addEventListener('click', (e) => {
      const opt = e.target.closest('[data-sort-mode]');
      if (!opt || !appState.sortGroupId) {
        return;
      }
      appState.store.setGroupSort(appState.sortGroupId, opt.dataset.sortMode);
      closeSortPopover();
    });

    dom.projectStatusPopover.addEventListener('click', (e) => {
      const opt = e.target.closest('[data-status-value]');
      if (!opt || !appState.statusPopoverProjectId) {
        return;
      }
      const nextStatus = opt.dataset.statusValue;
      appState.store.setProjectStatus(appState.statusPopoverProjectId, nextStatus);
      closeStatusPopover();
    });

    dom.catColors.addEventListener('click', (e) => {
      const swatch = e.target.closest('[data-color-id]');
      if (!swatch) {
        return;
      }
      appState.categoryDraftColor = swatch.dataset.colorId;
      renderCategoryModalColors();
    });

    dom.categoryForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = dom.catName.value.trim();
      if (!name) {
        dom.catName.focus();
        return;
      }
      if (appState.editingCategoryId) {
        appState.store.updateCategory(appState.editingCategoryId, { name, color: appState.categoryDraftColor });
      } else {
        const created = appState.store.addCategory(name, appState.categoryDraftColor);
        if (created) {
          showToast(`Created category "${created.name}" — drag projects onto it`);
        }
      }
      closeCategoryModal();
    });

    dom.catCancelBtn.addEventListener('click', closeCategoryModal);
    dom.categoryModal.addEventListener('click', (e) => {
      if (e.target === dom.categoryModal) {
        closeCategoryModal();
      }
    });

    dom.catDeleteBtn.addEventListener('click', () => {
      if (!appState.editingCategoryId) {
        return;
      }
      const deleted = appState.store.deleteCategory(appState.editingCategoryId);
      closeCategoryModal();
      if (deleted) {
        showToast(`Deleted category "${deleted.name}" — its projects moved to Uncategorized`, { showUndo: true });
      }
    });

    // Project Details Modal (SCOPE, PROCESS, DEADLINE) — auto-saves on click-out / close / Escape
    dom.pdCloseBtn.addEventListener('click', () => saveProjectDetailModal(true));
    dom.pdCancelBtn.addEventListener('click', closeProjectDetailModal);
    dom.projectDetailModal.addEventListener('click', (e) => {
      if (e.target === dom.projectDetailModal) {
        saveProjectDetailModal(true);
      }
    });

    dom.pdColors.addEventListener('click', (e) => {
      const swatch = e.target.closest('[data-color-id]');
      if (!swatch || !appState.detailDraft) {
        return;
      }
      appState.detailDraft.color = swatch.dataset.colorId;
      renderProjectDetailColors();
    });

    dom.pdTaskAddBtn.addEventListener('click', addDraftTaskFromInput);
    dom.pdTaskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addDraftTaskFromInput();
      }
    });

    dom.pdProcessList.addEventListener('change', (e) => {
      const toggle = e.target.closest('[data-task-toggle]');
      if (!toggle || !appState.detailDraft) {
        return;
      }
      const idx = Number(toggle.dataset.taskToggle);
      if (appState.detailDraft.process[idx]) {
        appState.detailDraft.process[idx].done = toggle.checked;
        renderProjectDetailProcess();
      }
    });

    dom.pdProcessList.addEventListener('input', (e) => {
      const input = e.target.closest('[data-task-edit]');
      if (!input || !appState.detailDraft) {
        return;
      }
      const idx = Number(input.dataset.taskEdit);
      if (appState.detailDraft.process[idx]) {
        appState.detailDraft.process[idx].text = input.value;
      }
    });

    dom.pdProcessList.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-task-delete]');
      if (!delBtn || !appState.detailDraft) {
        return;
      }
      const idx = Number(delBtn.dataset.taskDelete);
      appState.detailDraft.process.splice(idx, 1);
      renderProjectDetailProcess();
    });

    dom.pdDeadline.addEventListener('change', updateProjectDetailDeadlineBadge);
    dom.pdDeadline.addEventListener('input', updateProjectDetailDeadlineBadge);
    dom.pdDeadlineClear.addEventListener('click', () => {
      dom.pdDeadline.value = '';
      updateProjectDetailDeadlineBadge();
    });

    dom.pdSaveBtn.addEventListener('click', saveProjectDetailModal);
    dom.pdName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveProjectDetailModal();
      }
    });
    dom.pdDeleteBtn.addEventListener('click', () => {
      if (!appState.detailProjectId) {
        return;
      }
      const deleted = appState.store.deleteProject(appState.detailProjectId);
      closeProjectDetailModal();
      if (deleted) {
        showToast(`Deleted "${deleted.name}"`, { showUndo: true });
      }
    });

    dom.projectDetailModal.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        saveProjectDetailModal();
      }
    });

    // Calendar Table interactions
    dom.calendarTbody.addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-action="remove-slot"]');
      if (removeBtn) {
        e.stopPropagation();
        if (appState.slotClickTimer) {
          clearTimeout(appState.slotClickTimer);
          appState.slotClickTimer = null;
        }
        appState.store.removeSlotAssignment(
          appState.activeWeekKey,
          removeBtn.dataset.dayKey,
          Number(removeBtn.dataset.slotIndex)
        );
        closeAllPopovers();
        return;
      }

      const labelBtn = e.target.closest('[data-action="edit-slot-label"]');
      if (labelBtn) {
        openSlotLabelPopover(Number(labelBtn.dataset.slotIndex), labelBtn);
        return;
      }

      if (appState.dnd && appState.dnd.wasJustDragged()) {
        return;
      }

      const slotChip = e.target.closest('[data-slot-chip]');
      if (slotChip) {
        const dayKey = slotChip.dataset.dayKey;
        const slotIndex = Number(slotChip.dataset.slotIndex);
        if (appState.slotClickTimer) {
          clearTimeout(appState.slotClickTimer);
        }
        appState.slotClickTimer = setTimeout(() => {
          appState.slotClickTimer = null;
          openSlotNotePopover(dayKey, slotIndex, slotChip);
        }, 210);
      }
    });

    dom.calendarTbody.addEventListener('dblclick', (e) => {
      if (appState.slotClickTimer) {
        clearTimeout(appState.slotClickTimer);
        appState.slotClickTimer = null;
      }
      if (e.target.closest('button, [data-no-drag]')) {
        return;
      }

      const slotChip = e.target.closest('[data-slot-chip]');
      if (slotChip) {
        openProjectDetailModal(slotChip.dataset.projectId);
        return;
      }

      const emptyCell = e.target.closest('td.slot-td[data-occupied="false"]');
      if (emptyCell) {
        openCreateProjectForSlotModal(emptyCell.dataset.dayKey, Number(emptyCell.dataset.slotIndex));
      }
    });

    // Slot Row +/- Controls
    dom.btnAddSlot.addEventListener('click', () => {
      appState.store.addSlotRow();
    });

    dom.btnRemoveSlot.addEventListener('click', () => {
      const res = appState.store.removeLastSlotRow();
      if (res.blocked) {
        showToast('Cannot remove the last slot row because it still contains scheduled projects.');
      }
    });

    // Slot Note Popover
    dom.slotNoteForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!appState.activeSlotTarget) {
        return;
      }
      appState.store.updateSlotNote(
        appState.activeWeekKey,
        appState.activeSlotTarget.dayKey,
        appState.activeSlotTarget.slotIndex,
        dom.slotNoteInput.value
      );
      closeAllPopovers();
    });

    dom.slotPopoverClear.addEventListener('click', () => {
      if (!appState.activeSlotTarget) {
        return;
      }
      appState.store.updateSlotNote(
        appState.activeWeekKey,
        appState.activeSlotTarget.dayKey,
        appState.activeSlotTarget.slotIndex,
        ''
      );
      closeAllPopovers();
    });

    dom.slotPopoverUnschedule.addEventListener('click', () => {
      if (!appState.activeSlotTarget) {
        return;
      }
      appState.store.removeSlotAssignment(
        appState.activeWeekKey,
        appState.activeSlotTarget.dayKey,
        appState.activeSlotTarget.slotIndex
      );
      closeAllPopovers();
    });

    // Slot Label Popover
    dom.slotLabelForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (appState.activeSlotLabelIndex === null) {
        return;
      }
      appState.store.updateSlotLabel(appState.activeSlotLabelIndex, dom.slotLabelInput.value);
      closeAllPopovers();
    });

    dom.slotLabelCancel.addEventListener('click', closeAllPopovers);

    // Integrations Modal
    dom.modalCloseBtn.addEventListener('click', closeIntegrationsModal);
    dom.integrationsModal.addEventListener('click', (e) => {
      if (e.target === dom.integrationsModal) {
        closeIntegrationsModal();
      }
    });

    dom.modalTabs.forEach((btn) => {
      btn.addEventListener('click', () => setModalTab(btn.dataset.tab));
    });

    // Cloud Sync (GitHub Gist) Tab
    dom.btnGistCreate.addEventListener('click', async () => {
      const token = dom.gistToken.value.trim();
      if (!token) {
        showGistFeedback('Enter your GitHub Personal Access Token (gist scope) first.');
        dom.gistToken.focus();
        return;
      }
      showGistFeedback('Creating private GitHub Gist...');
      const res = await GistSyncAdapter.createPrivateGist(token, appState.store.getState());
      if (!res.ok) {
        showGistFeedback(`Error: ${res.error}`);
        return;
      }
      appState.syncStatus = 'synced';
      dom.gistId.value = res.gistId;
      syncModalFields(appState.store.getState());
      setStatusPill(appState.persistenceMode, false);
      showGistFeedback(`Connected! Private Gist created (${res.gistId}).`);
      showToast('Private GitHub Gist created and connected');
    });

    dom.btnGistConnect.addEventListener('click', async () => {
      const token = dom.gistToken.value.trim();
      const gistId = dom.gistId.value.trim();
      if (!token || !gistId) {
        showGistFeedback('Enter both your GitHub token and an existing Private Gist ID.');
        return;
      }
      GistSyncAdapter.saveConfig({ enabled: true, token, gistId });
      showGistFeedback('Connecting and checking Gist...');
      await runGistPullAndReconcile(true);
      if (appState.syncStatus === 'synced') {
        showGistFeedback(`Connected to Gist ${gistId}.`);
      }
    });

    dom.btnGistSyncNow.addEventListener('click', () => {
      runGistPullAndReconcile(true);
    });

    dom.btnGistCopyLink.addEventListener('click', async () => {
      const url = GistSyncAdapter.buildPairingUrl(window.location.href, GistSyncAdapter.getConfig());
      if (!url) {
        showGistFeedback('Connect a Gist first before copying a setup link.');
        return;
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
          showToast('Phone setup link copied to clipboard');
          showGistFeedback('Copied Phone Setup Link. Open it once on your phone to pair sync.');
          return;
        }
      } catch {
        // Fallback below
      }
      window.prompt('Copy this private Phone Setup Link:', url);
    });

    dom.btnGistDisconnect.addEventListener('click', () => {
      GistSyncAdapter.clearConfig();
      appState.syncStatus = 'idle';
      dom.gistToken.value = '';
      dom.gistId.value = '';
      dom.gistSyncFeedback.classList.add('hidden');
      syncModalFields(appState.store.getState());
      setStatusPill(appState.persistenceMode, false);
      showToast('Disconnected GitHub Gist sync from this browser');
    });

    // Notion Tab
    dom.notionConfigForm.addEventListener('submit', (e) => {
      e.preventDefault();
      appState.store.updateIntegrationConfig('notion', {
        databaseId: dom.notionDbId.value.trim(),
        titleProperty: dom.notionTitleProp.value.trim() || 'Name',
        statusFilter: dom.notionStatusFilter.value.trim(),
      });
      showToast('Saved Notion configuration');
    });

    dom.btnNotionSync.addEventListener('click', async () => {
      appState.store.updateIntegrationConfig('notion', {
        databaseId: dom.notionDbId.value.trim(),
        titleProperty: dom.notionTitleProp.value.trim() || 'Name',
        statusFilter: dom.notionStatusFilter.value.trim(),
      });
      const res = await NotionAdapter.pullProjects(appState.store.getState().integrations.notion);
      dom.notionSyncFeedback.textContent = res.message || 'Notion sync checked.';
      dom.notionSyncFeedback.classList.remove('hidden');
    });

    dom.btnBulkAdd.addEventListener('click', () => {
      const names = NotionAdapter.parseBulkProjects(dom.bulkProjectsInput.value);
      if (names.length === 0) {
        showToast('Paste at least one project name first');
        return;
      }
      const res = appState.store.bulkAddProjects(names, dom.quickAddCategory.value || null);
      dom.bulkProjectsInput.value = '';
      showToast(
        `Added ${res.added} project${res.added === 1 ? '' : 's'}${res.skipped ? ` (${res.skipped} duplicate skipped)` : ''}`,
        { showUndo: res.added > 0 }
      );
    });

    // Calendar Tab
    dom.calendarConfigForm.addEventListener('submit', (e) => {
      e.preventDefault();
      appState.store.updateIntegrationConfig('googleCalendar', {
        calendarId: dom.gcalId.value.trim() || 'primary',
        syncMode: dom.gcalMode.value === 'time-blocks' ? 'time-blocks' : 'all-day',
      });
      showToast('Saved Calendar configuration');
    });

    dom.btnGcalPush.addEventListener('click', async () => {
      const state = appState.store.getState();
      const res = await CalendarAdapter.pushWeek({
        weekKey: appState.activeWeekKey,
        config: state.integrations.googleCalendar,
      });
      dom.calendarSyncFeedback.textContent = res.message || 'Google Calendar sync checked.';
      dom.calendarSyncFeedback.classList.remove('hidden');
    });

    dom.btnDownloadIcs.addEventListener('click', () => {
      const state = appState.store.getState();
      const weekDays = Store.getWeekDays(appState.activeWeekKey, state.settings.showWeekends);
      const weekSlots = appState.store.getWeekSlots(appState.activeWeekKey);
      const projectsMap = appState.store.getProjectsMap();
      const syncMode = dom.gcalMode.value || state.integrations.googleCalendar.syncMode;

      const ics = CalendarAdapter.generateWeekICS(
        appState.activeWeekKey,
        weekDays,
        weekSlots,
        projectsMap,
        syncMode
      );
      CalendarAdapter.downloadICS(`week-plan-${appState.activeWeekKey}.ics`, ics);
      showToast(`Downloaded week-plan-${appState.activeWeekKey}.ics`);
    });

    // Backup Tab
    dom.btnExportJson.addEventListener('click', () => {
      const json = appState.store.exportJSON();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `week-planner-backup-${appState.activeWeekKey}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Exported JSON backup');
    });

    dom.btnImportJson.addEventListener('click', () => {
      dom.importJsonFile.click();
    });

    dom.importJsonFile.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      dom.importJsonFile.value = '';
      if (!file) {
        return;
      }
      try {
        const text = await file.text();
        appState.store.importJSON(text);
        closeIntegrationsModal();
        showToast('Imported backup JSON', { showUndo: true });
      } catch (err) {
        showToast(`Import failed: ${err.message}`);
      }
    });

    dom.btnResetStarter.addEventListener('click', () => {
      if (window.confirm('Reset projects and weeks back to the 5 starter studio projects?')) {
        appState.store.resetToStarter();
        closeIntegrationsModal();
        showToast('Reset to starter projects', { showUndo: true });
      }
    });

    // Global click outside popovers + Keyboard Shortcuts
    document.addEventListener('pointerdown', (e) => {
      const inPopover =
        dom.slotPopover.contains(e.target) ||
        dom.slotLabelPopover.contains(e.target) ||
        dom.categorySortPopover.contains(e.target) ||
        dom.projectStatusPopover.contains(e.target);
      if (!inPopover && !e.target.closest('[data-action="edit-slot-label"], [data-slot-chip], [data-action="category-sort"], [data-action="project-status"]')) {
        closeAllPopovers(true);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!dom.projectDetailModal.classList.contains('hidden')) {
          saveProjectDetailModal(true);
        }
        closeAllPopovers(true);
        closeCategoryModal();
        closeIntegrationsModal();
        return;
      }

      const isInputFocused = e.target && e.target.closest('input, textarea, select');
      if (isInputFocused) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          appState.store.redo();
        } else {
          appState.store.undo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        appState.store.redo();
      }
    });

    // Pull latest Gist updates when returning to tab / app on phone or PC
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && GistSyncAdapter.isConfigured()) {
        if (Date.now() - appState.lastSyncPullAt > 5000) {
          runGistPullAndReconcile(false);
        }
      }
    });

    window.addEventListener('focus', () => {
      if (GistSyncAdapter.isConfigured() && Date.now() - appState.lastSyncPullAt > 5000) {
        runGistPullAndReconcile(false);
      }
    });
  }

  function setupDnD() {
    appState.dnd = DnD.initDnD({
      rootEl: dom.app,
      getCallbacks() {
        return {
          getProjectInfo(projectId) {
            const p = appState.store.getProjectsMap()[projectId];
            if (!p) {
              return { name: 'Project', hex: Store.PALETTE[0].hex };
            }
            return { name: p.name, hex: colorHex(p.color) };
          },
          getCategoryInfo(categoryId) {
            const c = (appState.store.getState().categories || []).find((x) => x.id === categoryId);
            return c ? { name: c.name, hex: colorHex(c.color) } : { name: 'Category', hex: Store.PALETTE[0].hex };
          },
          onDropMoveProject({ projectId, targetCategoryId, beforeProjectId }) {
            if (targetCategoryId === DEFERRED_GROUP) {
              appState.store.setProjectStatus(projectId, 'postponed');
              return;
            }
            if (targetCategoryId === DONE_GROUP) {
              appState.store.updateProject(projectId, { done: true });
              return;
            }
            const proj = appState.store.getProjectsMap()[projectId];
            if (proj && (proj.done || Store.isDeferredStatus(proj.status))) {
              appState.store.updateProject(projectId, { done: false, status: 'active' });
            }
            appState.store.moveProject(projectId, targetCategoryId, beforeProjectId);
          },
          onDropReorderCategory({ fromIndex, toIndex }) {
            appState.store.reorderCategory(fromIndex, toIndex);
          },
          onDragStart() {
            if (appState.slotClickTimer) {
              clearTimeout(appState.slotClickTimer);
              appState.slotClickTimer = null;
            }
            closeAllPopovers();
          },
          onDropOnSlot({ sourceType, projectId, fromDay, fromIndex, toDay, toIndex, duplicate }) {
            if (sourceType === 'project') {
              appState.store.assignProjectToSlot(appState.activeWeekKey, toDay, toIndex, projectId);
            } else if (sourceType === 'slot') {
              appState.store.moveOrSwapSlot(appState.activeWeekKey, fromDay, fromIndex, toDay, toIndex, duplicate);
            }
          },
          onDropUnschedule({ fromDay, fromIndex }) {
            appState.store.removeSlotAssignment(appState.activeWeekKey, fromDay, fromIndex);
          },
          onDropReorderProject({ fromIndex, toIndex }) {
            appState.store.reorderProject(fromIndex, toIndex);
          },
          onDragEnd() {
            appState.hoveredProjectId = null;
            applyProjectHighlight();
          },
        };
      },
    });
  }

  async function bootstrap() {
    cacheDom();
    loadUiPrefs();
    updateQuickColorSwatch();

    const pairingResult = GistSyncAdapter.consumePairingHash();
    const [health, loaded] = await Promise.all([StorageAdapter.checkHealth(), StorageAdapter.load()]);
    if (health && health.integrations) {
      appState.serverIntegrations = health.integrations;
    }

    const initialState = loaded.state || Store.createStarterState(new Date());
    setStatusPill(loaded.mode, false);

    appState.store = Store.createStore(initialState, {
      async onPersist(snapshot) {
        setStatusPill(appState.persistenceMode, true);
        const res = await StorageAdapter.save(snapshot);
        setStatusPill(res.mode || appState.persistenceMode, false);
        if (!appState.isApplyingRemoteSync && GistSyncAdapter.isConfigured()) {
          scheduleGistPush();
        }
      },
    });

    appState.store.subscribe(() => {
      renderAll();
    });

    setupEvents();
    setupDnD();
    renderAll();

    if (!loaded.state && loaded.mode === 'file') {
      await StorageAdapter.save(appState.store.getState());
    }

    if (pairingResult.paired) {
      showToast('Paired with GitHub Gist sync!');
    }

    if (GistSyncAdapter.isConfigured()) {
      await runGistPullAndReconcile(false);
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})();
