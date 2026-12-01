(function (globalScope) {
  'use strict';

  const DRAG_THRESHOLD_PX = 4;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function prefersReducedMotion() {
    return (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function initDnD(options) {
    const rootEl = options.rootEl || document.body;
    const getCallbacks = options.getCallbacks;

    let pendingDrag = null;
    let activeDrag = null;
    let justDraggedUntil = 0;

    let currentSlotEl = null;
    let currentProjectsListEl = null;
    let insertIndicatorEl = null;
    let currentReorderIndex = null;

    function createIndicator() {
      const el = document.createElement('div');
      el.className = 'drop-insert-indicator';
      return el;
    }

    function clearSlotPreview(slotEl) {
      if (!slotEl) {
        return;
      }
      slotEl.classList.remove('is-drop-target', 'is-drop-swap', 'is-copy-mode');
      slotEl.style.removeProperty('--drop-accent');
      const emptyPlaceholder = slotEl.querySelector('[data-slot-empty]');
      if (emptyPlaceholder) {
        delete emptyPlaceholder.dataset.previewLabel;
      }
    }

    function clearDropHighlights() {
      if (currentSlotEl) {
        clearSlotPreview(currentSlotEl);
        currentSlotEl = null;
      }
      if (currentProjectsListEl) {
        currentProjectsListEl.classList.remove('is-drop-unschedule', 'is-drop-reorder');
        const col = currentProjectsListEl.closest('[data-projects-panel]');
        if (col) {
          col.classList.remove('is-drop-unschedule');
        }
        currentProjectsListEl = null;
      }
      if (insertIndicatorEl && insertIndicatorEl.parentNode) {
        insertIndicatorEl.parentNode.removeChild(insertIndicatorEl);
      }
      currentReorderIndex = null;
    }

    function cleanupDrag() {
      clearDropHighlights();
      if (activeDrag) {
        if (activeDrag.ghostEl && activeDrag.ghostEl.parentNode) {
          activeDrag.ghostEl.parentNode.removeChild(activeDrag.ghostEl);
        }
        if (activeDrag.sourceEl) {
          activeDrag.sourceEl.classList.remove('is-drag-origin');
        }
        document.body.classList.remove('is-dragging', 'is-dragging-from-slot', 'is-dragging-from-project');
        const cb = getCallbacks();
        if (cb && typeof cb.onDragEnd === 'function') {
          cb.onDragEnd(activeDrag);
        }
      }
      pendingDrag = null;
      activeDrag = null;
    }

    function buildGhost(sourceEl, rect, projectInfo) {
      const ghost = sourceEl.cloneNode(true);
      ghost.classList.remove('is-drag-origin', 'is-project-highlighted');
      ghost.classList.add('drag-ghost');
      ghost.removeAttribute('id');
      ghost.querySelectorAll('[data-no-drag], .chip-actions, .slot-remove-btn').forEach((btn) => btn.remove());

      ghost.style.position = 'fixed';
      ghost.style.left = '0px';
      ghost.style.top = '0px';
      ghost.style.width = `${Math.max(rect.width, 160)}px`;
      ghost.style.margin = '0';
      ghost.style.pointerEvents = 'none';
      ghost.style.zIndex = '9999';
      if (projectInfo && projectInfo.hex) {
        ghost.style.setProperty('--chip-accent', projectInfo.hex);
      }

      document.body.appendChild(ghost);
      return ghost;
    }

    function positionGhost(x, y, vx) {
      if (!activeDrag || !activeDrag.ghostEl) {
        return;
      }
      const left = x - activeDrag.offsetX;
      const top = y - activeDrag.offsetY;
      const tilt = prefersReducedMotion() ? 0 : clamp(vx * 0.35, -3, 3);
      activeDrag.ghostEl.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(1.02)`;
    }

    function computeProjectReorderIndex(listEl, clientY) {
      const chips = Array.from(listEl.querySelectorAll('[data-project-chip]'));
      for (let i = 0; i < chips.length; i += 1) {
        const box = chips[i].getBoundingClientRect();
        const midY = box.top + box.height / 2;
        if (clientY < midY) {
          return { index: i, beforeEl: chips[i] };
        }
      }
      return { index: chips.length, beforeEl: null };
    }

    function hitTest(clientX, clientY, altKey) {
      const elements = document.elementsFromPoint(clientX, clientY);
      let slotEl = null;
      let projectsListEl = null;

      for (const el of elements) {
        if (!slotEl && el.dataset && el.dataset.dropType === 'slot') {
          slotEl = el;
          break;
        }
        if (!projectsListEl && el.dataset && el.dataset.dropType === 'projects-list') {
          projectsListEl = el;
          break;
        }
      }

      clearDropHighlights();

      if (slotEl) {
        currentSlotEl = slotEl;
        const accentHex = activeDrag.projectInfo ? activeDrag.projectInfo.hex : '#2F6FED';
        slotEl.classList.add('is-drop-target');
        slotEl.style.setProperty('--drop-accent', accentHex);

        const toDay = slotEl.dataset.dayKey;
        const toIndex = Number(slotEl.dataset.slotIndex);
        const isSameSlot =
          activeDrag.sourceType === 'slot' &&
          activeDrag.fromDay === toDay &&
          activeDrag.fromIndex === toIndex;

        const isOccupied = slotEl.dataset.occupied === 'true';

        if (activeDrag.sourceType === 'slot' && altKey && !isSameSlot) {
          slotEl.classList.add('is-copy-mode');
        } else if (activeDrag.sourceType === 'slot' && isOccupied && !isSameSlot) {
          slotEl.classList.add('is-drop-swap');
        }

        const emptyPlaceholder = slotEl.querySelector('[data-slot-empty]');
        if (emptyPlaceholder && activeDrag.projectInfo) {
          emptyPlaceholder.dataset.previewLabel = activeDrag.projectInfo.name;
        }
        return { type: 'slot', slotEl };
      }

      if (projectsListEl) {
        currentProjectsListEl = projectsListEl;
        if (activeDrag.sourceType === 'slot') {
          projectsListEl.classList.add('is-drop-unschedule');
          const panel = projectsListEl.closest('[data-projects-panel]');
          if (panel) {
            panel.classList.add('is-drop-unschedule');
          }
          return { type: 'unschedule', projectsListEl };
        }

        if (activeDrag.sourceType === 'project') {
          projectsListEl.classList.add('is-drop-reorder');
          const { index, beforeEl } = computeProjectReorderIndex(projectsListEl, clientY);
          currentReorderIndex = index;
          if (!insertIndicatorEl) {
            insertIndicatorEl = createIndicator();
          }
          if (beforeEl) {
            projectsListEl.insertBefore(insertIndicatorEl, beforeEl);
          } else {
            projectsListEl.appendChild(insertIndicatorEl);
          }
          return { type: 'reorder', projectsListEl, index };
        }
      }

      return null;
    }

    function activateDrag(e) {
      const cb = getCallbacks();
      const projectInfo =
        cb && typeof cb.getProjectInfo === 'function'
          ? cb.getProjectInfo(pendingDrag.projectId)
          : { name: 'Project', hex: '#2F6FED' };

      const ghostEl = buildGhost(pendingDrag.sourceEl, pendingDrag.rect, projectInfo);
      pendingDrag.sourceEl.classList.add('is-drag-origin');
      document.body.classList.add(
        'is-dragging',
        pendingDrag.sourceType === 'slot' ? 'is-dragging-from-slot' : 'is-dragging-from-project'
      );

      activeDrag = {
        ...pendingDrag,
        projectInfo,
        ghostEl,
        lastX: e.clientX,
        smoothVx: 0,
      };

      if (cb && typeof cb.onDragStart === 'function') {
        cb.onDragStart(activeDrag);
      }

      positionGhost(e.clientX, e.clientY, 0);
      hitTest(e.clientX, e.clientY, e.altKey);
    }

    function onPointerDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) {
        return;
      }
      if (e.target.closest('button, input, textarea, select, a, [data-no-drag]')) {
        return;
      }

      const sourceEl = e.target.closest('[data-drag-source]');
      if (!sourceEl || !rootEl.contains(sourceEl)) {
        return;
      }

      const sourceType = sourceEl.dataset.dragSource;
      const projectId = sourceEl.dataset.projectId;
      if (!sourceType || !projectId) {
        return;
      }

      const rect = sourceEl.getBoundingClientRect();
      pendingDrag = {
        pointerId: e.pointerId,
        sourceType,
        projectId,
        projectIndex: sourceType === 'project' ? Number(sourceEl.dataset.projectIndex) : -1,
        fromDay: sourceType === 'slot' ? sourceEl.dataset.dayKey : null,
        fromIndex: sourceType === 'slot' ? Number(sourceEl.dataset.slotIndex) : -1,
        sourceEl,
        rect,
        startX: e.clientX,
        startY: e.clientY,
        offsetX: clamp(e.clientX - rect.left, 12, Math.max(12, rect.width - 12)),
        offsetY: clamp(e.clientY - rect.top, 8, Math.max(8, rect.height - 8)),
      };
    }

    function onPointerMove(e) {
      if (!pendingDrag && !activeDrag) {
        return;
      }
      if (pendingDrag && e.pointerId !== pendingDrag.pointerId) {
        return;
      }

      if (!activeDrag && pendingDrag) {
        const dist = Math.hypot(e.clientX - pendingDrag.startX, e.clientY - pendingDrag.startY);
        if (dist < DRAG_THRESHOLD_PX) {
          return;
        }
        activateDrag(e);
      }

      if (activeDrag) {
        const dx = e.clientX - activeDrag.lastX;
        activeDrag.lastX = e.clientX;
        activeDrag.smoothVx = activeDrag.smoothVx * 0.65 + dx * 0.35;
        positionGhost(e.clientX, e.clientY, activeDrag.smoothVx);
        hitTest(e.clientX, e.clientY, e.altKey);
      }
    }

    function onPointerUp(e) {
      if (!pendingDrag && !activeDrag) {
        return;
      }
      if (pendingDrag && e.pointerId !== pendingDrag.pointerId) {
        return;
      }

      if (activeDrag) {
        justDraggedUntil = Date.now() + 120;
        const target = hitTest(e.clientX, e.clientY, e.altKey);
        const cb = getCallbacks();

        if (target && cb) {
          if (target.type === 'slot' && typeof cb.onDropOnSlot === 'function') {
            cb.onDropOnSlot({
              sourceType: activeDrag.sourceType,
              projectId: activeDrag.projectId,
              fromDay: activeDrag.fromDay,
              fromIndex: activeDrag.fromIndex,
              toDay: target.slotEl.dataset.dayKey,
              toIndex: Number(target.slotEl.dataset.slotIndex),
              duplicate: Boolean(e.altKey),
            });
          } else if (target.type === 'unschedule' && typeof cb.onDropUnschedule === 'function') {
            cb.onDropUnschedule({
              fromDay: activeDrag.fromDay,
              fromIndex: activeDrag.fromIndex,
              projectId: activeDrag.projectId,
            });
          } else if (target.type === 'reorder' && typeof cb.onDropReorderProject === 'function') {
            cb.onDropReorderProject({
              fromIndex: activeDrag.projectIndex,
              toIndex: currentReorderIndex,
            });
          }
        }
      }

      cleanupDrag();
    }

    function onPointerCancel() {
      cleanupDrag();
    }

    function onKeyDown(e) {
      if (e.key === 'Escape' && activeDrag) {
        e.preventDefault();
        cleanupDrag();
      }
    }

    rootEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);

    return {
      wasJustDragged() {
        return Date.now() < justDraggedUntil;
      },
      destroy() {
        cleanupDrag();
        rootEl.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('keydown', onKeyDown);
      },
    };
  }

  const DnDModule = { initDnD };

  globalScope.WeekPlanner = globalScope.WeekPlanner || {};
  globalScope.WeekPlanner.DnD = DnDModule;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = DnDModule;
  }
})(typeof window !== 'undefined' ? window : globalThis);
