import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import { LocalBackendService } from "../services/local-backend";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.join(__dirname, "../../");
const workspaceRoot = path.resolve(appRoot, "../..");
const rendererDist = path.join(appRoot, "dist/renderer");

function resolvePreloadPath() {
  const candidates = [
    path.join(__dirname, "preload", "index.js"),
    path.join(__dirname, "../preload", "index.js")
  ];

  const preloadPath = candidates.find((candidate) => existsSync(candidate));

  if (!preloadPath) {
    throw new Error(`Preload bundle not found. Checked: ${candidates.join(", ")}`);
  }

  return preloadPath;
}

const preloadPath = resolvePreloadPath();

function resolveWindowIconPath() {
  const candidates = [
    path.resolve(workspaceRoot, "build", "icon.png"),
    path.resolve(appRoot, "../../build", "icon.png")
  ];

  return candidates.find((candidate) => existsSync(candidate));
}

let mainWindow: BrowserWindow | null = null;
let backendService: LocalBackendService | null = null;

async function pathExists(targetPath: string) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function mergeDirectoryContents(sourceDir: string, targetDir: string): Promise<void> {
  await fs.mkdir(targetDir, { recursive: true });

  const entries = await fs.readdir(sourceDir, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);

    if (entry.isDirectory()) {
      await mergeDirectoryContents(sourcePath, targetPath);
      continue;
    }

    if (await pathExists(targetPath)) {
      continue;
    }

    await fs.copyFile(sourcePath, targetPath);
  }
}

async function prepareStorageRoot() {
  const runtimeRoot = app.isPackaged ? path.dirname(app.getPath("exe")) : workspaceRoot;
  const projectStorageRoot = path.join(runtimeRoot, "data");
  const legacyStorageRoot = path.join(app.getPath("userData"), "storage");

  await fs.mkdir(projectStorageRoot, { recursive: true });

  if (path.resolve(legacyStorageRoot) === path.resolve(projectStorageRoot)) {
    return {
      runtimeRoot,
      storageRoot: projectStorageRoot
    };
  }

  if (!(await pathExists(legacyStorageRoot))) {
    return {
      runtimeRoot,
      storageRoot: projectStorageRoot
    };
  }

  const hasProjectDb = await pathExists(path.join(projectStorageRoot, "cangzhi.sqlite"));
  const hasProjectStorageState = await pathExists(
    path.join(projectStorageRoot, "auth", "storage-state.json")
  );

  if (!hasProjectDb || !hasProjectStorageState) {
    await mergeDirectoryContents(legacyStorageRoot, projectStorageRoot);
  }

  return {
    runtimeRoot,
    storageRoot: projectStorageRoot
  };
}

function createWindow() {
  const iconPath = resolveWindowIconPath();

  mainWindow = new BrowserWindow({
    width: 1540,
    height: 980,
    minWidth: 1280,
    minHeight: 840,
    title: "\u85cf\u77e5",
    backgroundColor: "#edf3ff",
    autoHideMenuBar: true,
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(rendererDist, "index.html"));
  }
}

app.whenReady().then(() => {
  app.setName("\u85cf\u77e5");
  app.setAppUserModelId("com.cangzhi.desktop");
  return prepareStorageRoot();
}).then(({ runtimeRoot, storageRoot }) => {
  backendService = new LocalBackendService(storageRoot, runtimeRoot);
  return backendService.init();
}).then(() => {
  if (!backendService) {
    throw new Error("Backend service failed to initialize.");
  }

  ipcMain.handle("app:get-info", () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }));

  ipcMain.handle("app:open-external", async (_, target: string) => {
    await shell.openExternal(target);
    return true;
  });

  ipcMain.handle("app-auth/login", () => backendService?.login());
  ipcMain.handle("app-auth/get-session", () => backendService?.getSession());
  ipcMain.handle("app-auth/logout", () => backendService?.logout());

  ipcMain.handle("platforms/list", () => backendService?.listPlatforms());
  ipcMain.handle("platforms/list-folders", (_, platform) =>
    backendService?.listPlatformFolders(platform)
  );
  ipcMain.handle("platforms/connect", (_, platform) => backendService?.connectPlatform(platform));
  ipcMain.handle("platforms/disconnect", (_, platform) =>
    backendService?.disconnectPlatform(platform)
  );
  ipcMain.handle("platforms/reauthorize", (_, platform) =>
    backendService?.reauthorizePlatform(platform)
  );
  ipcMain.handle("platforms/get-status", (_, platform) =>
    backendService?.getPlatformStatus(platform)
  );

  ipcMain.handle("sync:start", (_, payload) => backendService?.startSync(payload));
  ipcMain.handle("sync/start", (_, payload) => backendService?.startSync(payload));
  ipcMain.handle("sync:get-task-status", (_, taskId: string) =>
    backendService?.getTaskStatus(taskId)
  );
  ipcMain.handle("sync:list-history", () => backendService?.listHistory());
  ipcMain.handle("sync:list-logs", (_, limit?: number) => backendService?.listSyncLogs(limit));

  ipcMain.handle("content/list", (_, filters) => backendService?.listContent(filters));
  ipcMain.handle("content/detail", (_, contentId: string) =>
    backendService?.getContentDetail(contentId)
  );
  ipcMain.handle("content/reanalyze", (_, contentId: string, options) =>
    backendService?.reanalyzeContent(contentId, options)
  );
  ipcMain.handle("content/export-markdown", (_, contentId: string) =>
    backendService?.exportContentMarkdown(contentId)
  );
  ipcMain.handle("content/update-note", (_, contentId: string, note: string) =>
    backendService?.updateContentNote(contentId, note)
  );

  ipcMain.handle("search:cards", (_, query: string) => backendService?.searchCards(query));

  ipcMain.handle("settings:get", () => backendService?.getSettings());
  ipcMain.handle("settings:set", (_, payload) => backendService?.setSetting(payload));

  // Legacy compatibility layer
  ipcMain.handle("auth:start-login", () => backendService?.login());
  ipcMain.handle("auth:get-login-status", () => backendService?.getSession());
  ipcMain.handle("auth:logout", () => backendService?.logout());
  ipcMain.handle("sync:start-by-date", (_, syncDate: string) =>
    backendService?.startSyncByDate(syncDate)
  );
  ipcMain.handle("videos:list", (_, filters) => backendService?.listContent(filters));
  ipcMain.handle("videos:detail", (_, videoId: string) =>
    backendService?.getContentDetail(videoId)
  );
  ipcMain.handle("videos:reanalyze", (_, videoId: string, options) =>
    backendService?.reanalyzeContent(videoId, options)
  );
  ipcMain.handle("videos:update-note", (_, videoId: string, note: string) =>
    backendService?.updateContentNote(videoId, note)
  );

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  void backendService?.dispose();
});
