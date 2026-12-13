# Week Planner

Lightweight, zero-dependency weekly planner pairing a **Projects** column with a **Monday–Friday Calendar Slot Table**, built for desktop and mobile with optional **Private GitHub Gist** cross-device sync.

## Features

- **Drag-and-Drop Scheduling**: Drag project chips from the left column into Monday–Friday slots. Projects stay in the list so you can assign the same project across multiple days and see weekday badges (`M`, `T`, `W`, etc.).
- **Move, Swap, Duplicate & Unschedule**: Drag placed chips between slots to move or swap, hold `Alt` while dragging to duplicate, or drag back to the Projects list to unschedule.
- **Categories (Collapsible Folders, Order, Sort & Filter)**: Click `+ Category` to group projects into color-accented collapsible folders, drag projects between categories or reorder categories directly, sort any category (Manual, Name A–Z, Deadline, Recently added), and filter the sidebar while dimming other calendar chips.
- **Statuses & Pinned Bottom Folders (`Urgent`, `Delayed`, `Postponed`, `On Hold`, `Waiting`, `Done`)**: Click the flag icon or status pill on any project chip (or inside Project Details) to mark it **Urgent** (pinned to the top of its category) or **Delayed / Postponed / On Hold / Waiting** (automatically pinned into a collapsible **Postponed & Delayed** folder at the bottom of the sidebar). Checking a project as **Done** pins it to a collapsible **Completed** folder at the bottom; dragging a deferred/completed project back up into an active category reactivates it immediately.
- **Project Details (`SCOPE`, `PROCESS`, `DEADLINE`)**: **Double-click** any project chip (or tap its edit icon) to open the Project Details dialog:
  - **SCOPE**: Write deliverables, direction, or notes.
  - **PROCESS**: Maintain a task checklist with live completion progress.
  - **DEADLINE**: Set a target due date with overdue/due-soon badges on the chip.
- **Slot Notes & Undo/Redo**: Click any placed slot chip to attach a time block or note (e.g. `2 - 3`), and use `Ctrl+Z` / `Ctrl+Y` to undo/redo.

## Quick Start (Local)

1. Double-click `start.bat` (or run `node server.mjs` inside `week-planner/`).
2. Open `http://localhost:3456`. Local changes save automatically to `data/planner.json` (git-ignored) and mirror to browser `localStorage`.

## Host on GitHub Pages & Sync PC + Phone

1. Create a GitHub repository and push this `week-planner/` folder (`git remote add origin <your-repo-url>` then `git push -u origin main`).
2. In the GitHub repo go to **Settings → Pages**, choose **Deploy from a branch** → `main` / `/ (root)`.
3. Open your live GitHub Pages URL on your PC (or open `http://localhost:3456` — both sync to the same Gist!):
   - Click **Integrations → Cloud Sync (GitHub)**.
   - Create a GitHub Personal Access Token with **only the `gist` scope**, paste it, and click **Create Private Gist & Connect**.
   - Click **Copy Phone Setup Link**, send it to yourself privately, and open it once on your phone.
   - On your phone, tap **Add to Home Screen** to install it as a standalone PWA.

> **Security:** Your GitHub token and Gist ID stay strictly in each browser's `localStorage` (`week_planner_gist_config_v1`) and are never written to `data/planner.json` or committed to Git.

## Future Integrations

- **Notion (`NotionAdapter` + `POST /api/integrations/notion/sync`)**: Configure Database ID, Title property, and Status filter in **Integrations**, or use **Bulk Paste Projects** immediately.
- **Google Calendar (`CalendarAdapter` + `POST /api/integrations/calendar/sync`)**: Export any week immediately using **Download .ics for This Week**, or wire `GOOGLE_CALENDAR_TOKEN` in `server.mjs` for live API sync later.
