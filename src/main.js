const { app, BrowserWindow, ipcMain, shell, safeStorage, Menu, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");
const fs = require("fs");
const path = require("path");

const DEFAULT_BASE = "https://api.propilotzone.com";
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");

function readSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
    let token = "";
    if (raw.token) {
      const buf = Buffer.from(raw.token, "base64");
      token = raw.encrypted && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString("utf8");
    }
    return { baseUrl: raw.baseUrl || DEFAULT_BASE, token };
  } catch {
    return { baseUrl: DEFAULT_BASE, token: "" };
  }
}

function writeSettings({ baseUrl, token }) {
  const encrypted = safeStorage.isEncryptionAvailable();
  const buf = encrypted ? safeStorage.encryptString(token) : Buffer.from(token, "utf8");
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(
    settingsFile(),
    JSON.stringify({ baseUrl: (baseUrl || DEFAULT_BASE).replace(/\/+$/, ""), token: buf.toString("base64"), encrypted }),
  );
}

async function api(method, apiPath, body) {
  const { baseUrl, token } = readSettings();
  if (!token) return { ok: false, status: 0, error: "NO_TOKEN" };
  if (!/^\/V1\/ppz-(jobs|portfolio)\//.test(apiPath)) return { ok: false, status: 0, error: "BAD_PATH" };
  try {
    const res = await fetch(`${baseUrl}/rest${apiPath}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(body && JSON.stringify(body).length > 200000 ? 120000 : 20000),
    });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
      // Our endpoints return a JSON string; decode it a second time.
      if (typeof data === "string") data = JSON.parse(data);
    } catch {
      data = text;
    }
    if (!res.ok) {
      const msg = data && typeof data === "object" && data.message ? data.message : `HTTP ${res.status}`;
      return { ok: false, status: res.status, error: msg };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: String(err && err.message ? err.message : err) };
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: "#0b0b0c",
    title: "PPZ Jobs Desk",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, "index.html"));
  // Links never open inside the app.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

app.setAppUserModelId("com.propilotzone.jobsdesk");
Menu.setApplicationMenu(null);

ipcMain.handle("settings:get", () => {
  const s = readSettings();
  return { baseUrl: s.baseUrl, hasToken: Boolean(s.token) };
});
ipcMain.handle("settings:save", (_e, s) => {
  const current = readSettings();
  writeSettings({ baseUrl: s.baseUrl, token: s.token || current.token });
  return true;
});
ipcMain.handle("api", (_e, method, apiPath, body) => api(method, apiPath, body));
ipcMain.handle("open", (_e, url) => {
  if (/^(mailto:|tel:|https:\/\/wa\.me\/|https:\/\/[a-z0-9.-]*propilotzone\.com\/)/i.test(url)) {
    return shell.openExternal(url);
  }
  return false;
});

// Updates come from GitHub Releases (mahmoudaelamir/ppz-jobs-desk): downloaded in the
// background, then the user chooses when to restart.
function setupUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-downloaded", async (info) => {
    const win = BrowserWindow.getAllWindows()[0];
    const { response } = await dialog.showMessageBox(win, {
      type: "info",
      buttons: ["إعادة التشغيل دلوقتي", "بعدين"],
      defaultId: 0,
      cancelId: 1,
      title: "تحديث جديد",
      message: `نسخة جديدة (${info.version}) من PPZ Jobs Desk جاهزة.`,
      detail: "لو اخترت بعدين، التحديث هيتركّب لوحده لما تقفل البرنامج.",
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.on("error", (err) => console.error("update:", err && err.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
}

ipcMain.handle("version", () => app.getVersion());

app.whenReady().then(() => {
  createWindow();
  setupUpdates();
});
app.on("window-all-closed", () => app.quit());
