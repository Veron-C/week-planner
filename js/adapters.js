(function (globalScope) {
  'use strict';

  const STORAGE_KEY = 'week_planner_state_v1';
  const GIST_CONFIG_KEY = 'week_planner_gist_config_v1';
  const DEFAULT_GIST_FILENAME = 'week-planner-data.json';

  let hasServerApi = false;
  let healthCheckPromise = null;

  function isHttpOrigin() {
    return (
      typeof window !== 'undefined' &&
      window.location &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:')
    );
  }

  function isGitHubPages() {
    return (
      typeof window !== 'undefined' &&
      window.location &&
      typeof window.location.hostname === 'string' &&
      window.location.hostname.endsWith('.github.io')
    );
  }

  function readLocalStorageState() {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeLocalStorageState(state) {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  const StorageAdapter = {
    STORAGE_KEY,

    async checkHealth() {
      if (!isHttpOrigin() || isGitHubPages()) {
        hasServerApi = false;
        return {
          ok: false,
          persistence: 'localStorage',
          integrations: { notion: false, googleCalendar: false },
        };
      }
      if (healthCheckPromise) {
        return healthCheckPromise;
      }
      healthCheckPromise = (async () => {
        try {
          const res = await fetch('/api/health', { cache: 'no-store' });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = await res.json();
          hasServerApi = Boolean(data && data.ok && data.persistence === 'file');
          return data;
        } catch {
          hasServerApi = false;
          return {
            ok: false,
            persistence: 'localStorage',
            integrations: { notion: false, googleCalendar: false },
          };
        }
      })();
      return healthCheckPromise;
    },

    async load() {
      if (isHttpOrigin() && !isGitHubPages()) {
        if (!hasServerApi) {
          await this.checkHealth();
        }
        if (hasServerApi) {
          try {
            const res = await fetch('/api/state', { cache: 'no-store' });
            if (res.ok) {
              const data = await res.json();
              const loaded = data && 'state' in data ? data.state : data;
              if (loaded) {
                writeLocalStorageState(loaded);
                return { state: loaded, mode: 'file' };
              }
              return { state: null, mode: 'file' };
            }
            hasServerApi = false;
          } catch {
            hasServerApi = false;
          }
        }
      }

      return {
        state: readLocalStorageState(),
        mode: 'localStorage',
      };
    },

    async save(state) {
      writeLocalStorageState(state);

      if (isHttpOrigin() && hasServerApi) {
        try {
          const res = await fetch('/api/state', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ state }),
          });
          if (res.ok) {
            return { ok: true, mode: 'file' };
          }
          hasServerApi = false;
        } catch {
          hasServerApi = false;
        }
      }

      return { ok: true, mode: 'localStorage' };
    },
  };

  const NotionAdapter = {
    parseBulkProjects(rawText) {
      if (!rawText || typeof rawText !== 'string') {
        return [];
      }

      const lines = rawText.includes('\n') ? rawText.split(/\r?\n/) : rawText.split(',');
      const seen = new Set();
      const result = [];

      for (const line of lines) {
        const cleaned = line
          .trim()
          .replace(/^[-*•]\s+/, '')
          .replace(/^\[[ xX]?\]\s*/, '')
          .replace(/^\d+[.)]\s+/, '')
          .trim();

        if (!cleaned) {
          continue;
        }
        const dedupeKey = cleaned.toLowerCase();
        if (seen.has(dedupeKey)) {
          continue;
        }
        seen.add(dedupeKey);
        result.push(cleaned);
      }

      return result;
    },

    async pullProjects(config) {
      if (!isHttpOrigin()) {
        return {
          ok: false,
          configured: false,
          message:
            'Running in file:// mode. Launch start.bat (or node server.mjs) when ready to connect live Notion API sync.',
        };
      }

      try {
        const res = await fetch('/api/integrations/notion/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config || {}),
        });
        const data = await res.json();
        return { status: res.status, ...data };
      } catch (err) {
        return {
          ok: false,
          configured: false,
          message: `Unable to reach local server: ${err.message}`,
        };
      }
    },
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function nextDayCompact(isoDate) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d + 1);
    return `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}`;
  }

  function escapeICS(value) {
    return String(value || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  function formatLocalDateTimeCompact(isoDate, totalMinutes) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 0, totalMinutes, 0);
    return (
      `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}` +
      `T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`
    );
  }

  const CalendarAdapter = {
    generateWeekICS(weekKey, weekDays, weekSlots, projectsMap, syncMode = 'all-day') {
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
      const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//WeekPlanner//Studio//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:Week Plan (${weekKey})`,
      ];

      for (const day of weekDays) {
        const slots = (weekSlots && weekSlots[day.key]) || [];
        slots.forEach((entry, slotIndex) => {
          if (!entry || !entry.projectId) {
            return;
          }
          const project = projectsMap[entry.projectId];
          if (!project) {
            return;
          }

          const compactDate = day.isoDate.replace(/-/g, '');
          const summary = entry.note ? `${project.name} — ${entry.note}` : project.name;
          const description = [
            `Project: ${project.name}`,
            `Slot: ${slotIndex + 1}`,
            entry.note ? `Note: ${entry.note}` : null,
            `Week: ${weekKey}`,
          ]
            .filter(Boolean)
            .join('\n');

          lines.push('BEGIN:VEVENT');
          lines.push(`UID:weekplanner-${weekKey}-${day.key}-${slotIndex}-${entry.id}@week-planner.local`);
          lines.push(`DTSTAMP:${stamp}`);

          if (syncMode === 'time-blocks') {
            const startMin = 9 * 60 + slotIndex * 90;
            const endMin = startMin + 90;
            lines.push(`DTSTART:${formatLocalDateTimeCompact(day.isoDate, startMin)}`);
            lines.push(`DTEND:${formatLocalDateTimeCompact(day.isoDate, endMin)}`);
          } else {
            lines.push(`DTSTART;VALUE=DATE:${compactDate}`);
            lines.push(`DTEND;VALUE=DATE:${nextDayCompact(day.isoDate)}`);
          }

          lines.push(`SUMMARY:${escapeICS(summary)}`);
          lines.push(`DESCRIPTION:${escapeICS(description)}`);
          lines.push('END:VEVENT');
        });
      }

      lines.push('END:VCALENDAR');
      return lines.join('\r\n') + '\r\n';
    },

    downloadICS(filename, icsText) {
      if (typeof document === 'undefined') {
        return false;
      }
      const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    },

    async pushWeek(payload) {
      if (!isHttpOrigin()) {
        return {
          ok: false,
          configured: false,
          message:
            'Running in file:// mode. Launch start.bat (or node server.mjs) to connect live Google Calendar API sync, or use Download .ics now.',
        };
      }

      try {
        const res = await fetch('/api/integrations/calendar/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload || {}),
        });
        const data = await res.json();
        return { status: res.status, ...data };
      } catch (err) {
        return {
          ok: false,
          configured: false,
          message: `Unable to reach local server: ${err.message}`,
        };
      }
    },
  };

  function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64url) {
    const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function githubHeaders(token) {
    return {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    };
  }

  const GistSyncAdapter = {
    GIST_CONFIG_KEY,
    DEFAULT_GIST_FILENAME,

    getConfig() {
      const fallback = {
        enabled: false,
        token: '',
        gistId: '',
        filename: DEFAULT_GIST_FILENAME,
        lastSyncedAt: null,
      };
      if (typeof window === 'undefined' || !window.localStorage) {
        return fallback;
      }
      try {
        const raw = window.localStorage.getItem(GIST_CONFIG_KEY);
        if (!raw) {
          return fallback;
        }
        const parsed = JSON.parse(raw);
        return {
          enabled: Boolean(parsed.enabled),
          token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
          gistId: typeof parsed.gistId === 'string' ? parsed.gistId.trim() : '',
          filename: typeof parsed.filename === 'string' && parsed.filename.trim() ? parsed.filename.trim() : DEFAULT_GIST_FILENAME,
          lastSyncedAt: parsed.lastSyncedAt || null,
        };
      } catch {
        return fallback;
      }
    },

    saveConfig(patch) {
      const next = { ...this.getConfig(), ...(patch || {}) };
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(GIST_CONFIG_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
      }
      return next;
    },

    clearConfig() {
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.removeItem(GIST_CONFIG_KEY);
        } catch {
          // Ignore storage error
        }
      }
      return this.getConfig();
    },

    isConfigured(cfg) {
      const target = cfg || this.getConfig();
      return Boolean(target.enabled && target.token && target.gistId);
    },

    async createPrivateGist(token, initialState, filename = DEFAULT_GIST_FILENAME) {
      const cleanToken = String(token || '').trim();
      if (!cleanToken) {
        return { ok: false, error: 'Please paste a GitHub Personal Access Token with gist scope.' };
      }
      try {
        const res = await fetch('https://api.github.com/gists', {
          method: 'POST',
          headers: githubHeaders(cleanToken),
          body: JSON.stringify({
            description: 'Week Planner — Private Sync Data',
            public: false,
            files: {
              [filename]: {
                content: JSON.stringify(initialState, null, 2),
              },
            },
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.message || `GitHub API returned HTTP ${res.status}` };
        }
        const now = new Date().toISOString();
        this.saveConfig({
          enabled: true,
          token: cleanToken,
          gistId: data.id,
          filename,
          lastSyncedAt: now,
        });
        return {
          ok: true,
          gistId: data.id,
          htmlUrl: data.html_url,
          updatedAt: data.updated_at || now,
        };
      } catch (err) {
        return { ok: false, error: err.message || 'Network error while creating Gist' };
      }
    },

    async pullState(config) {
      const cfg = config || this.getConfig();
      if (!cfg.token || !cfg.gistId) {
        return { ok: false, error: 'Missing GitHub token or Gist ID.' };
      }
      try {
        const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
          method: 'GET',
          headers: githubHeaders(cfg.token),
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.message || `GitHub API returned HTTP ${res.status}` };
        }
        const files = data.files || {};
        const fileObj =
          files[cfg.filename || DEFAULT_GIST_FILENAME] ||
          Object.values(files).find((f) => f && typeof f.filename === 'string' && f.filename.endsWith('.json'));

        if (!fileObj) {
          return { ok: false, error: 'No JSON planner file found inside this Gist.' };
        }

        let rawContent = fileObj.content;
        if (fileObj.truncated && fileObj.raw_url) {
          const rawRes = await fetch(fileObj.raw_url, { cache: 'no-store' });
          if (!rawRes.ok) {
            return { ok: false, error: `Failed to fetch full Gist file (HTTP ${rawRes.status}).` };
          }
          rawContent = await rawRes.text();
        }

        const parsed = JSON.parse(rawContent);
        const now = new Date().toISOString();
        this.saveConfig({ lastSyncedAt: now });
        return {
          ok: true,
          state: parsed,
          updatedAt: parsed.updatedAt || data.updated_at || now,
        };
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to pull state from Gist' };
      }
    },

    async pushState(config, state) {
      const cfg = config || this.getConfig();
      if (!cfg.token || !cfg.gistId) {
        return { ok: false, error: 'Missing GitHub token or Gist ID.' };
      }
      const filename = cfg.filename || DEFAULT_GIST_FILENAME;
      try {
        const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
          method: 'PATCH',
          headers: githubHeaders(cfg.token),
          body: JSON.stringify({
            files: {
              [filename]: {
                content: JSON.stringify(state, null, 2),
              },
            },
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.message || `GitHub API returned HTTP ${res.status}` };
        }
        const now = new Date().toISOString();
        this.saveConfig({ lastSyncedAt: now });
        return { ok: true, updatedAt: data.updated_at || now };
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to push state to Gist' };
      }
    },

    buildPairingUrl(baseUrl, config) {
      const cfg = config || this.getConfig();
      if (!cfg.token || !cfg.gistId) {
        return '';
      }
      const cleanBase = String(baseUrl || '').split('#')[0];
      const payload = toBase64Url(
        JSON.stringify({
          token: cfg.token,
          gistId: cfg.gistId,
          filename: cfg.filename || DEFAULT_GIST_FILENAME,
        })
      );
      return `${cleanBase}#sync=${payload}`;
    },

    consumePairingHash() {
      if (typeof window === 'undefined' || !window.location || !window.location.hash) {
        return { paired: false };
      }
      const hash = window.location.hash;
      if (!hash.startsWith('#sync=')) {
        return { paired: false };
      }
      const encoded = hash.slice(6);
      try {
        const decoded = JSON.parse(fromBase64Url(encoded));
        if (!decoded || typeof decoded.token !== 'string' || typeof decoded.gistId !== 'string') {
          return { paired: false };
        }
        const saved = this.saveConfig({
          enabled: true,
          token: decoded.token.trim(),
          gistId: decoded.gistId.trim(),
          filename: decoded.filename || DEFAULT_GIST_FILENAME,
        });
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } else {
          window.location.hash = '';
        }
        return { paired: true, config: saved };
      } catch {
        return { paired: false };
      }
    },

    pickNewerState(localState, remoteState) {
      const localMs = localState && localState.updatedAt ? Date.parse(localState.updatedAt) : NaN;
      const remoteMs = remoteState && remoteState.updatedAt ? Date.parse(remoteState.updatedAt) : NaN;

      const hasLocal = Number.isFinite(localMs);
      const hasRemote = Number.isFinite(remoteMs);

      if (!hasRemote && !hasLocal) {
        return 'equal';
      }
      if (!hasRemote) {
        return 'local';
      }
      if (!hasLocal) {
        return 'remote';
      }
      if (remoteMs > localMs) {
        return 'remote';
      }
      if (localMs > remoteMs) {
        return 'local';
      }
      return 'equal';
    },
  };

  const Adapters = {
    StorageAdapter,
    GistSyncAdapter,
    NotionAdapter,
    CalendarAdapter,
  };

  globalScope.WeekPlanner = globalScope.WeekPlanner || {};
  globalScope.WeekPlanner.Adapters = Adapters;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Adapters;
  }
})(typeof window !== 'undefined' ? window : globalThis);
