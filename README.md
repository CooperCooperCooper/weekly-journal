# Weekly Journal

Weekly Journal is an Obsidian desktop plugin for creating weekly Markdown notes and carrying unfinished tasks forward.

## Use Weekly Journal

1. In **Settings → Weekly Journal**, choose a journal folder and adjust the weekly note template if you like. New notes are saved directly in that folder.
2. Use the notebook icon in the sidebar or the **Weekly Journal: Open this week** command.
3. When the previous note has unfinished tasks, click **populate from previous week**. The plugin copies the tasks and their nested details into the selected heading. The previous week's checklist keeps its original wording and checked states.

Use **Undo** in the notification or **View moves** in plugin settings to undo a carry-forward. Undo checks for edits before restoring a note. If you skip a week, the plugin can offer the most recent earlier note.

## Installation

Weekly Journal requires Obsidian desktop 1.15.1 or later. For a manual install, place the release's `main.js`, `manifest.json` and `styles.css` in the vault's `.obsidian/plugins/weekly-journal-pilot` folder. Refresh the installed plugins list and enable **Weekly Journal**.

## Data and privacy

Weekly Journal runs locally in your vault. It makes no network requests and collects no telemetry. It stores settings and local operation records, including before-and-after copies of affected notes, in its plugin folder for undo and recovery.

## Build and test

Run `npm run build` with Node.js 22 or later to generate `main.js` and the release files under `dist/weekly-journal-pilot-<version>/weekly-journal-pilot`. Run `npm test` to build and run the tests. Historical bundles tracked under `dist` are fixtures for upgrade and recovery tests. Use `npm run fixture` after building to create a separate sample vault.

## License

Released under the [MIT License](LICENSE).
