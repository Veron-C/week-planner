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
    let currentGroupEl = null;
    let insertIndicatorEl = null;

    // Resolved drop details for list targets
    let listDrop = null; // { type: 'move', targetCategoryId, beforeProjectId } | { type: 'reorderCategory', toIndex }

    function getIndicator() {
      if (!insertIndicatorEl) {
        insertIndicatorEl = document.createElement('div');
        insertIndicatorEl.className = 'drop-insert-indicator';
      }
      return insertIndicatorEl;
    }

    function removeIndicator() {
      if (insertIndicatorEl && insertIndicatorEl.parentNode) {
        insertIndicatorEl.parentNode.removeChild(insertIndicatorEl);
      }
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
      if (currentGroupEl) {
        currentGroupEl.classList.remove('is-drop-into');
        currentGroupEl = null;
      }
      removeIndicator();
      listDrop = null;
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
        document.body.classList.remove(
          'is-dragging',
          'is-dragging-from-slot',
          'is-dragging-from-project',
          'is-dragging-category'
        );
        const cb = getCallbacks();
        if (cb && typeof cb.onDragEnd === 'function') {
          cb.onDragEnd(activeDrag);
        }
      }
      pendingDrag = null;
      activeDrag = null;
    }

    function buildGhost(sourceEl, rect, info) {
      const ghost = sourceEl.cloneNode(true);
      ghost.classList.remove('is-drag-origin', 'is-project-highlighted');
      ghost.classList.add('drag-ghost');
      ghost.removeAttribute('id');
      ghost
        .querySelectorAll('[data-no-drag], .chip-actions, .slot-remove-btn, .category-actions')
        .forEach((btn) => btn.remove());

      ghost.style.position = 'fixed';
      ghost.style.left = '0px';
      ghost.style.top = '0px';
      ghost.style.width = `${Math.max(rect.width, 160)}px`;
      ghost.style.margin = '0';
      ghost.style.pointerEvents = 'none';
      ghost.style.zIndex = '9999';
      if (info && info.hex) {
        ghost.style.setProperty('--chip-accent', info.hex);
        ghost.style.setProperty('--cat-accent', info.hex);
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

    function visibleGroups(listEl) {
      return Array.from(listEl.querySelectorAll('[data-category-group]')).filter(
        (g) => g.offsetParent !== null
      );
    }

    function pickGroupAtY(groups, clientY) {
      if (groups.length === 0) {
        return null;
      }
      for (const g of groups) {
        const box = g.getBoundingClientRect();
        if (clientY >= box.top && clientY <= box.bottom) {
          return g;
        }
      }
      const firstBox = groups[0].getBoundingClientRect();
      if (clientY < firstBox.top) {
        return groups[0];
      }
      return groups[groups.length - 1];
    }

    function resolveProjectMove(listEl, clientY) {
      const groups = visibleGroups(listEl);
      const group = pickGroupAtY(groups, clientY);
      if (!group) {
        return null;
      }
      const rawCat = group.dataset.categoryId;
      const isSpecialPinned = rawCat === '__deferred' || rawCat === '__done';
      const targetCategoryId = isSpecialPinned ? rawCat : rawCat && rawCat !== '__none' ? rawCat : null;
      const collapsed = group.dataset.collapsed === 'true';
      const manual = !isSpecialPinned && (group.dataset.sort || 'manual') === 'manual';

      if (collapsed || !manual) {
        currentGroupEl = group;
        group.classList.add('is-drop-into');
        return { type: 'move', targetCategoryId, beforeProjectId: null };
      }

      const body = group.querySelector('[data-category-body]') || group;
      const chips = Array.from(body.querySelectorAll('[data-project-chip]')).filter(
        (c) => c.dataset.projectId !== activeDrag.projectId
      );
      let beforeEl = null;
      for (const chip of chips) {
        const box = chip.getBoundingClientRect();
        if (clientY < box.top + box.height / 2) {
          beforeEl = chip;
          break;
        }
      }
      const indicator = getIndicator();
      if (beforeEl) {
        beforeEl.parentNode.insertBefore(indicator, beforeEl);
      } else {
        const emptyHint = body.querySelector('.category-empty');
        if (emptyHint) {
          body.insertBefore(indicator, emptyHint);
        } else {
          body.appendChild(indicator);
        }
      }
      if (group.dataset.hasHeader === 'true') {
        currentGroupEl = group;
        group.classList.add('is-drop-into');
      }
      return {
        type: 'move',
        targetCategoryId,
        beforeProjectId: beforeEl ? beforeEl.dataset.projectId : null,
      };
    }

    function resolveCategoryReorder(listEl, clientY) {
      const groups = visibleGroups(listEl).filter(
        (g) => g.dataset.categoryId !== '__none' && g.dataset.categoryIndex !== undefined
      );
      if (groups.length === 0) {
        return null;
      }
      let beforeGroup = null;
      for (const g of groups) {
        const box = g.getBoundingClientRect();
        if (clientY < box.top + Math.min(box.height / 2, 22)) {
          beforeGroup = g;
          break;
        }
      }
      const indicator = getIndicator();
      let toIndex;
      if (beforeGroup) {
        beforeGroup.parentNode.insertBefore(indicator, beforeGroup);
        toIndex = Number(beforeGroup.dataset.categoryIndex);
      } else {
        const last = groups[groups.length - 1];
        last.parentNode.insertBefore(indicator, last.nextSibling);
        toIndex = Number(last.dataset.categoryIndex) + 1;
      }
      return { type: 'reorderCategory', toIndex };
    }

    function hitTest(clientX, clientY, altKey) {
      const elements = document.elementsFromPoint(clientX, clientY);
      let slotEl = null;
      let projectsListEl = null;

      for (const el of elements) {
        if (el.dataset && el.dataset.dropType === 'slot') {
          slotEl = el;
          break;
        }
        if (el.dataset && el.dataset.dropType === 'projects-list') {
          projectsListEl = el;
          break;
        }
      }

      clearDropHighlights();

      if (slotEl && activeDrag.sourceType !== 'category') {
        currentSlotEl = slotEl;
        const accentHex = activeDrag.info ? activeDrag.info.hex : '#2F6FED';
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
        if (emptyPlaceholder && activeDrag.info) {
          emptyPlaceholder.dataset.previewLabel = activeDrag.info.name;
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
          return { type: 'unschedule' };
        }

        if (activeDrag.sourceType === 'project') {
          projectsListEl.classList.add('is-drop-reorder');
          listDrop = resolveProjectMove(projectsListEl, clientY);
          return listDrop;
        }

        if (activeDrag.sourceType === 'category') {
          projectsListEl.classList.add('is-drop-reorder');
          listDrop = resolveCategoryReorder(projectsListEl, clientY);
          return listDrop;
        }
      }

      return null;
    }

    function activateDrag(e) {
      const cb = getCallbacks();
      let info = { name: 'Project', hex: '#2F6FED' };
      if (pendingDrag.sourceType === 'category') {
        if (cb && typeof cb.getCategoryInfo === 'function') {
          info = cb.getCategoryInfo(pendingDrag.categoryId) || info;
        }
      } else if (cb && typeof cb.getProjectInfo === 'function') {
        info = cb.getProjectInfo(pendingDrag.projectId) || info;
      }

      const ghostEl = buildGhost(pendingDrag.sourceEl, pendingDrag.rect, info);
      pendingDrag.sourceEl.classList.add('is-drag-origin');
      const typeClass =
        pendingDrag.sourceType === 'slot'
          ? 'is-dragging-from-slot'
          : pendingDrag.sourceType === 'category'
            ? 'is-dragging-category'
            : 'is-dragging-from-project';
      document.body.classList.add('is-dragging', typeClass);

      activeDrag = {
        ...pendingDrag,
        info,
        projectInfo: info,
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
      const categoryId = sourceEl.dataset.categoryId;
      if (!sourceType) {
        return;
      }
      if (sourceType === 'category') {
        if (!categoryId || categoryId === '__none') {
          return;
        }
      } else if (!projectId) {
        return;
      }

      const rect = sourceEl.getBoundingClientRect();
      pendingDrag = {
        pointerId: e.pointerId,
        sourceType,
        projectId: projectId || null,
        categoryId: categoryId || null,
        categoryIndex: sourceType === 'category' ? Number(sourceEl.dataset.categoryIndex) : -1,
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
          } else if (target.type === 'move' && typeof cb.onDropMoveProject === 'function') {
            cb.onDropMoveProject({
              projectId: activeDrag.projectId,
              targetCategoryId: target.targetCategoryId,
              beforeProjectId: target.beforeProjectId,
            });
          } else if (target.type === 'reorderCategory' && typeof cb.onDropReorderCategory === 'function') {
            cb.onDropReorderCategory({
              fromIndex: activeDrag.categoryIndex,
              toIndex: target.toIndex,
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
      isDragging() {
        return Boolean(activeDrag);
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
