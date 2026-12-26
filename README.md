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

## Publish it

GitHub builds and checks the installer on Windows after each change. Download it from the finished run on the Actions page. To make a release, publish one on GitHub with a tag such as `v0.1.0`, and the installer is attached to it.

## Good to know

- Everything you write stays in one file on your computer. Only the chosen city is sent, to [Open-Meteo](https://open-meteo.com), which is free for non-commercial use
- Moving wallpapers from other apps cannot be read, so the glass shows the ordinary Windows wallpaper instead
- The Show desktop button hides widgets along with everything else. Ctrl + Alt + W brings them back
- Inter is used under the SIL Open Font License
