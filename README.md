# Panes

Glass widgets for the Windows desktop: clock, weather, to-do, timer and pomodoro.

Each widget shows your real wallpaper behind it, bent at the edges like a thick lens. Text turns black or white, whichever reads better there.

## Using it

- **Move:** drag anywhere on the glass. Widgets settle beside each other and along the screen edge
- **Resize:** pull the bottom right corner. Double-click it to go through the set sizes
- **Pin:** the pin at the top right keeps a widget above other windows
- **More:** right-click a widget. The tray icon and Ctrl + Alt + W bring them all to the front
- **To-do:** double-click a line to change it, drag to reorder. Alt + arrow keys also move it
- **Timer:** turn the mouse wheel over the time to change it

## Run it

Needs Node.js 22.18 or newer.

```bash
npm install
npm start
```

```bash
npm test
```

`npm run windows` builds the installer into `dist`. On Linux that also needs Wine.

## Publish a new version

1. Raise `version` in `package.json` and push it. GitHub builds and checks the installer on Windows
2. Publish a release on GitHub with the same number as its tag, such as `v0.2.0`. The installer is attached a few minutes later

Installed copies look for the newest release a few times a day, download only the parts that changed, and install it when Panes closes or when **Restart and update** is pressed. The releases must be public for this to work. Drafts and pre-releases are ignored.

## Good to know

- Everything you write stays in one file on your computer. Only the chosen city is sent, to [Open-Meteo](https://open-meteo.com), which is free for non-commercial use
- Moving wallpapers from other apps cannot be read, so the glass shows the ordinary Windows wallpaper instead
- Widgets that are not pinned stay behind your windows, and are there when you show the desktop
- Inter is used under the SIL Open Font License
