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
    detailDraft: null,
    activeSlotTarget: null, // { dayKey, slotIndex }
    activeSlotLabelIndex: null,
    activeModalTab: 'sync',
    syncStatus: 'idle', // 'idle' | 'syncing' | 'synced' | 'error'
    gistPushTimer: null,
    lastSyncPullAt: 0,
    isApplyingRemoteSync: false,
    dnd: null,
  };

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

  function buildProjectMetaHtml(project) {
    const pills = [];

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

  function renderProjects(state) {
    const projects = state.projects;
    dom.projectsCount.textContent = String(projects.length);

    if (projects.length === 0) {
      dom.projectsList.innerHTML =
        '<div class="empty-projects-state">No projects yet.<br>Add one above or use <strong>+ Bulk</strong>.</div>';
      return;
    }

    const html = projects
      .map((project, index) => {
        const hex = colorHex(project.color);
        const days = appState.store.getProjectScheduleDays(appState.activeWeekKey, project.id);
        const badgesHtml = days.length
          ? `<div class="project-day-badges">${days
              .map((d) => `<span class="day-mini-badge" title="Scheduled ${escapeHtml(d.label)}">${escapeHtml(d.badge)}</span>`)
              .join('')}</div>`
          : '';
        const metaHtml = buildProjectMetaHtml(project);

        return `
          <div
            class="project-chip"
            data-drag-source="project"
            data-project-chip="true"
            data-project-id="${escapeHtml(project.id)}"
            data-project-index="${index}"
            style="--chip-accent: ${hex};"
            title="Double-click to open Scope, Process &amp; Deadline"
          >
            <span class="drag-grip" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></span>
            <div class="project-main">
              <span class="project-name" title="${escapeHtml(project.name)}">${escapeHtml(project.name)}</span>
              ${metaHtml}
            </div>
            ${badgesHtml}
            <div class="chip-actions" data-no-drag>
              <button class="chip-icon-btn" type="button" data-action="edit-project" data-project-id="${escapeHtml(project.id)}" title="Open Scope, Process &amp; Deadline" aria-label="Edit ${escapeHtml(project.name)}">
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 2.5l2 2-8 8H3.5v-2l8-8z"/></svg>
              </button>
              <button class="chip-icon-btn" type="button" data-action="delete-project" data-project-id="${escapeHtml(project.id)}" title="Delete project" aria-label="Delete ${escapeHtml(project.name)}">
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    dom.projectsList.innerHTML = html;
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
          const noteHtml = entry.note
            ? `<div class="slot-chip-note" title="${escapeHtml(entry.note)}">${escapeHtml(entry.note)}</div>`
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
                  class="slot-chip"
                  data-drag-source="slot"
                  data-slot-chip="true"
                  data-project-id="${escapeHtml(project.id)}"
                  data-day-key="${day.key}"
                  data-slot-index="${slotIndex}"
                  style="--chip-accent: ${hex};"
                >
                  <div class="slot-chip-header">
                    <span class="slot-chip-title" title="${escapeHtml(project.name)}">${escapeHtml(project.name)}</span>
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
    appState.detailDraft = {
      name: project.name,
      color: project.color,
      scope: typeof project.scope === 'string' ? project.scope : '',
      process: Array.isArray(project.process)
        ? project.process.map((t) => ({ id: t.id || makeTaskId(), text: t.text, done: Boolean(t.done) }))
        : [],
      deadline: project.deadline || '',
    };

    dom.pdName.value = appState.detailDraft.name;
    dom.pdScope.value = appState.detailDraft.scope;
    dom.pdDeadline.value = appState.detailDraft.deadline;
    dom.pdTaskInput.value = '';

    renderProjectDetailColors();
    renderProjectDetailProcess();
    updateProjectDetailDeadlineBadge();

    dom.projectDetailModal.classList.remove('hidden');
    dom.pdScope.focus();
  }

  function closeProjectDetailModal() {
    dom.projectDetailModal.classList.add('hidden');
    appState.detailProjectId = null;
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

  function saveProjectDetailModal() {
    if (!appState.detailProjectId || !appState.detailDraft) {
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

    const cleanName = dom.pdName.value.trim() || appState.detailDraft.name;
    appState.store.updateProject(appState.detailProjectId, {
      name: cleanName,
      color: appState.detailDraft.color,
      scope: dom.pdScope.value,
      process: appState.detailDraft.process,
      deadline: dom.pdDeadline.value,
    });

    closeProjectDetailModal();
  }

  // Popover Positioning Helpers
  function closeAllPopovers() {
    dom.slotPopover.classList.add('hidden');
    dom.slotLabelPopover.classList.add('hidden');
    appState.activeSlotTarget = null;
    appState.activeSlotLabelIndex = null;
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
      const created = appState.store.addProject(name, color);
      if (created) {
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
        return;
      }
      const action = btn.dataset.action;
      const projectId = btn.dataset.projectId;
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

    // Project Details Modal (SCOPE, PROCESS, DEADLINE)
    dom.pdCloseBtn.addEventListener('click', closeProjectDetailModal);
    dom.pdCancelBtn.addEventListener('click', closeProjectDetailModal);
    dom.projectDetailModal.addEventListener('click', (e) => {
      if (e.target === dom.projectDetailModal) {
        closeProjectDetailModal();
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
        openSlotNotePopover(slotChip.dataset.dayKey, Number(slotChip.dataset.slotIndex), slotChip);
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
      const res = appState.store.bulkAddProjects(names);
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
        dom.slotLabelPopover.contains(e.target);
      if (!inPopover && !e.target.closest('[data-action="edit-slot-label"], [data-slot-chip]')) {
        closeAllPopovers();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllPopovers();
        closeProjectDetailModal();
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
          onDragStart() {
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
