# LightTabs

A browser extension for people who keep too many tabs open. It frees memory in two ways:

- **Suspend** tabs you haven't looked at for a while. They stay in the tab strip with a faded icon, and the page is unloaded until you click it.
- **Save** a window's tabs into a list and close them. Open them again later, one at a time or all at once.

Works in Brave, Chrome, Edge and other Chromium browsers (version 121 or newer).

## Features

**Suspending**

- Suspends tabs automatically after they've been in the background for a set time (30 minutes by default, or never).
- Suspend the current tab, or every other tab in the window, with one click or a keyboard shortcut.
- Leaves alone pinned tabs, tabs playing audio, and sites you choose. Doesn't suspend anything while you're offline, since the page couldn't load again.
- Keep one tab loaded for now, without adding its site to a list.
- A suspended tab loads only when you click its page, and comes back where you left it (scroll position included).
- Unsuspend all tabs of a window at once: the ones next to your current tab load first, a few at a time, so the browser stays responsive.
- Point at the toolbar icon to see how many tabs are suspended (or show the number on the icon).

**Saving**

- Save the current tab, the window, or all windows into a list. Pinned tabs stay open.
- Restore a list without loading it: the tabs appear right away and each page loads when you open it. Restoring 50 tabs doesn't freeze the browser.
- Open a single saved tab, rename lists, lock the ones you want to keep, search everything you've saved.
- **Find duplicates** on the saved tabs page shows which pages you saved more than once, right in your lists. Click **3 copies** on a tab to highlight them all, go through them with the arrow keys, and remove the ones you don't need. **Undo** puts back what you removed.
- The group icon next to the search box shows the tabs of all lists by site, with similar addresses next to each other.
- Drag a saved tab to change its place in its list or to move it to another one, or choose **Merge into…** to put a whole list into another one. Both can be undone.
- Import from a OneTab export (paste it into a text file), and export as a backup file or as plain text.
- Optionally, once a day, save and close suspended tabs you haven't opened for a few days, so they use no memory at all.

**Tab groups**

- Saved lists remember tab groups (name, colour, collapsed) and restore them as groups.
- From the overview's menu: suspend the group of the tab you came from, or save it into a list named after it.

**Overview of all tabs**

- Every open tab as a card, grouped by window and tab group, with a search box: type to filter, Enter to switch to the first match, Escape to clear. Matching saved tabs show in a list below the open ones; opening one takes it off its list. The saved tabs page searches both as well, with the open tabs as cards above the lists. The button beside the search box turns the other page's tabs off, for both.
- Click a card to switch to that tab, or its × to close the tab. From the keyboard, the arrow keys move between cards and Enter opens the tab.
- Click the LightTabs icon in the toolbar (or press Alt+Shift+L) to open it, and again to go back to the tab you came from. Each window gets its own overview, all showing every tab.
- The menu (three dots) suspends, unsuspends or saves the whole window, saves all windows, and opens the settings. It also has the options of the tab you came from: save it, never suspend its site, or keep it loaded for now.
- When a page is open more than once, each of its cards says **3 copies** in green, and pointing at one outlines them all. Click **3 copies** to see only those tabs, or the number of duplicates at the top to see every page that has them, and press Escape to go back. The menu offers to close the extra tabs, in all windows, and outlines them when you point at it. The tab you used last stays, and pinned tabs, tabs playing audio and the tab in front of a window are never closed. In Brave, the same page in two containers isn't a duplicate: a copy is closed only when it's sure to be in the same container, which LightTabs can tell once the copies have been suspended.
- Click the site's icon on a card to suspend its tab, or to load it if it's suspended (its icon and title are faded), without leaving the overview.
- A tab playing sound has a speaker on its card. Click it to mute the tab, and again to unmute it.
- Drag cards to arrange them your way: tabs anywhere in their window, a tab group (by its title) between any two tabs, and a group's tabs within the group. Alt+Arrow keys do the same from the keyboard. The tab bar itself doesn't change, and **Tab bar order** puts the cards back.
- The group icon next to the search box groups the tabs of all windows by site, with similar addresses next to each other, and puts them back. The tab bar and your tab groups don't change.
- The list icon beside it shows the cards one under another (the grid icon goes back), and the arrows icon shows them from last to first. Both are remembered.
- **All tabs** and **Saved tabs** at the top switch the same tab between the overview and your saved lists.
- A **+ New tab** card at the end of each window opens a new tab in that window.
- Uses no resources until you open it.

**Right-click menu**

- On any page: suspend this tab or the others, save this tab or window, never suspend this site.
- On the toolbar icon: suspend this tab or the others, unsuspend all, save this window, open saved tabs.

## How it works

A suspended tab shows a small page with the site's title and a faded icon. That page is then unloaded as well, so the tab uses no memory at all, and opening the tab only shows the page again: the site loads when you click it.

- Nothing is stored anywhere else: the tab's address holds the site's address and title, so the browser's own session restore keeps suspended tabs across restarts.
- The extension doesn't need access to the pages you visit, and it runs no code inside them.
- Updates wait for a browser restart while a suspended tab is on screen, so an update never closes one.

If you prefer, turn off **Load a suspended tab only when I click the page** in the settings. LightTabs then uses the browser's own tab discarding: a suspended tab reloads as soon as you open it, and suspended tabs keep working even if the extension is removed. With the default, choose **Unsuspend this window** from the overview's menu in each window before removing LightTabs.

### About Brave's Memory Saver

Brave can also unload tabs by itself (search for "Memory Saver" in its settings), and can mark them with a dotted circle around the icon ("Inactive tabs appearance"). Those tabs reload as soon as you open them. When such a tab is due to be suspended, LightTabs gives it the click-to-load page too. You can keep both, or turn Memory Saver off and let LightTabs decide.

## Install

### From a release

1. Download `lighttabs-<version>.zip` from the [latest release](https://github.com/iamnitesh108/lighttabs/releases/latest).
2. Unzip it into a folder you'll keep (the browser loads the extension from there, so don't delete it).
3. Open `brave://extensions` (or `chrome://extensions`, `edge://extensions`) and turn on **Developer mode**.
4. Click **Load unpacked** and pick the unzipped folder.

To update, download the new release, unzip it over the same folder, and click the reload button on LightTabs in `brave://extensions`. First switch each window to a normal tab: a suspended tab that is open on screen closes when the extension reloads (the others stay, and `Ctrl+Shift+T` brings a closed one back). Your settings and saved lists are kept. Since 1.2.0 the folder can also move: LightTabs keeps the same id wherever it is loaded from.

**Updating from 1.1.0 or older:** the extension's id changes once, and the browser keeps each extension's data under its id. Before you update, open the saved lists, click **Export** and save a **Backup (.json)**; after the update, **Import** it. Settings go back to their defaults, so set them again. Suspended tabs come back by themselves.

### From source

```sh
npm install
npm run build
```

Then open `brave://extensions` (or `chrome://extensions`), turn on **Developer mode**, click **Load unpacked**, and pick the `dist` folder.

## Permissions

| Permission                    | Why                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `tabs`                        | To see each tab's address and title, and to suspend, open and close tabs.         |
| `storage`, `unlimitedStorage` | To keep your settings and saved lists. Large lists shouldn't hit a size limit.    |
| `alarms`                      | To wake up when a tab has been idle long enough (and once a day for unused ones). |
| `favicon`                     | To show site icons in the saved lists without loading the sites.                  |
| `contextMenus`                | For the right-click menu.                                                         |
| `tabGroups`                   | To save tab groups with their name and colour, and restore them.                  |

It asks for no access to websites and has no content scripts.

## Privacy

Nothing leaves your browser. There are no analytics and no network requests. Settings sync through your browser account if you have sync turned on; saved lists stay on this device. See [PRIVACY.md](PRIVACY.md).

## Development

Needs Node 26 (see `.nvmrc`).

| Command           | What it does                                                            |
| ----------------- | ----------------------------------------------------------------------- |
| `npm run dev`     | Rebuilds `dist` on every change. Reload the extension to see it.        |
| `npm test`        | Runs the unit tests.                                                    |
| `npm run check`   | Formatting, lint, types, tests and a build: run this before committing. |
| `npm run package` | Checks, then zips `dist` into `release/`: unpacked and store zips.      |

The code is split into three layers:

- `src/core`: plain logic with no browser APIs (when a tab may be suspended, settings, saved lists, import and export). Easy to test.
- `src/platform`: thin wrappers around `chrome.*` (tabs, storage).
- `src/background`, `src/ui`: the service worker and the pages (overview, saved tabs, settings, suspended tab). The pages talk to the service worker through typed messages; it's the only part that changes tabs or saved lists.

## License

[MIT](LICENSE). The speaker icons are from Chromium, under [its license](public/third-party-licenses.txt).
