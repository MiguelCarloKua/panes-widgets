# Panes

Glass widgets for the Windows desktop: clock, flip clock, weather, to-do, timer, pomodoro, news, calendar, computer, batteries and Pip.

Each widget shows what is really behind it, bent at the edges like a thick lens. That includes moving wallpapers from apps such as Wallpaper Engine and Lively.

## Using it

- **Move:** drag the glass. Widgets line up and keep the same gap while you drag. Hold Alt to place one freely
- **Resize:** pull any edge or corner. Double-click a corner to go through the set sizes
- **Remove:** the cross at the top left, or right-click
- **Pin:** the pin at the top right keeps a widget above other windows
- **Look:** right-click, then **Change its look**. Liquid glass, frosted glass or solid, with a colour or gradient, for one widget or all of them. The font is changed there too
- **Computer and batteries:** right-click, then **Show**, to watch everything, one thing, or any mix
- **Calendar:** paste a calendar's secret iCal address in Settings, under Calendar. Google, Outlook and iCloud all have one. It is read-only, looked at every 10 minutes, and kept encrypted on your computer
- **News:** choose the sites in Settings, or add the address of any RSS feed
- **Reminders:** type a time with a to-do, such as `Pay rent Friday 9am` or `Drink water every hour`, or use its bell
- **Pip:** tell it everything on your mind, split by commas. It asks what is for today, then offers one thing at a time. It also lines up the widgets
- **To-do:** double-click a line to change it, drag to reorder. Alt + arrow keys also move it
- **Timer:** turn the mouse wheel over the time to change it
- Ctrl + Alt + W or the tray icon brings all widgets to the front

## Batteries of wireless things

Shown for Bluetooth devices that tell Windows their battery, Xbox controllers (only empty, low, medium or full), and Logitech devices on their USB receiver. Other makers' USB receivers use languages of their own and are not read yet.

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

To skip the second step, add a [repository variable](https://github.com/MiguelCarloKua/panes-widgets/settings/variables/actions) named `AUTO_PUBLISH` with the value `true`. Every raised version that passes the checks is then released by itself. Remove the variable to go back to doing it by hand.

Installed copies look for the newest release a few times a day, download only the parts that changed, and install it when Panes closes or when **Restart and update** is pressed. The releases must be public for this to work. Drafts and pre-releases are ignored.

## Good to know

- Everything you write stays in one file on your computer. The chosen city is sent to [Open-Meteo](https://open-meteo.com), which is free for non-commercial use. News and calendars come straight from the sites and addresses you choose
- A moving wallpaper is looked at every three seconds, and not while other windows cover every widget. If the glass shows the wrong picture, choose **Copy the screen** under **Behind the glass** in Settings
- Widgets that are not pinned stay behind your windows, and are there when you show the desktop
- Calendars are read with [ical.js](https://github.com/kewisch/ical.js), under the Mozilla Public License 2.0
- Inter, Nunito, Fraunces and JetBrains Mono are used under the SIL Open Font License
