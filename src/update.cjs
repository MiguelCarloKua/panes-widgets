// Fetches new versions from the project's GitHub releases. Only the changed parts of the installer are downloaded.
const HOUR = 3_600_000;

/** `updater` is electron-updater's autoUpdater. `tell` gets { state, version, percent } whenever that changes. */
function make(updater, { auto, tell, now = Date.now }) {
  // state: idle, checking, current, getting, ready, problem
  let is = { state: "idle" };
  let last = 0;
  const to = (next) => tell((is = next));
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.disableWebInstaller = true;
  updater.logger = { info() {}, debug() {}, warn: (m) => console.error("[update]", String(m).slice(0, 300)), error() {} };
  updater.on("update-available", (i) => to({ state: "getting", version: i.version, percent: 0 }));
  updater.on("update-not-available", () => to({ state: "current" }));
  updater.on("download-progress", (p) => {
    const percent = Math.floor(p.percent);
    if (is.state === "getting" && percent !== is.percent) to({ ...is, percent });
  });
  updater.on("update-downloaded", (i) => to({ state: "ready", version: i.version }));
  updater.on("error", (e) => {
    console.error("[update]", String(e?.message ?? e).slice(0, 300));
    // One that is already downloaded can still be installed.
    if (is.state !== "ready") to({ state: "problem" });
  });
  const check = async () => {
    if (["checking", "getting", "ready"].includes(is.state)) return;
    last = now();
    to({ state: "checking" });
    // What goes wrong also arrives as "error" above.
    const got = await updater.checkForUpdates().catch(() => {});
    got?.downloadPromise?.catch(() => {});
  };
  return {
    get is() {
      return is;
    },
    check,
    /** Called often. Looks at most every six hours, and only when that is switched on. */
    tick: () => (auto() && (!last || now() - last >= 6 * HOUR) ? check() : undefined),
    /** Closes the app, installs without questions and opens it again. */
    install: () => is.state === "ready" && updater.quitAndInstall(true, true),
  };
}
module.exports = { make };
