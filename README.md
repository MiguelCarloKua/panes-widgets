# Panes

Glass widgets for the Windows desktop: clock, flip clock, weather, to-do, timer, pomodoro, computer and Pip.

Each widget shows what is really behind it, bent at the edges like a thick lens. That includes moving wallpapers from apps such as Wallpaper Engine and Lively.

## Using it

- **Move:** drag the glass. Widgets settle beside each other and along the screen edge
- **Resize:** pull any edge or corner. Double-click a corner to go through the set sizes
- **Remove:** the cross at the top left, or right-click
- **Pin:** the pin at the top right keeps a widget above other windows
- **Look:** right-click, then **Change its look**. Liquid glass, frosted glass or solid, with a colour or gradient, for one widget or all of them
- **Reminders:** type a time with a to-do, such as `Pay rent Friday 9am` or `Drink water every hour`, or use its bell
- **Pip:** tell it everything on your mind, split by commas. It asks what is for today, then offers one thing at a time. It also lines up the widgets
- **To-do:** double-click a line to change it, drag to reorder. Alt + arrow keys also move it
- **Timer:** turn the mouse wheel over the time to change it
- Ctrl + Alt + W or the tray icon brings all widgets to the front

## Temperatures

The graphics card's temperature comes from its driver. Windows does not give programs the processor's temperature, so for that keep [Core Temp](https://www.alcpu.com/CoreTemp/) open, or [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) with its remote web server switched on.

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
- A moving wallpaper is looked at every three seconds, and not while a window fills the screen
- Widgets that are not pinned stay behind your windows, and are there when you show the desktop
- Inter is used under the SIL Open Font License
