import fs from "node:fs/promises";
import path from "node:path";
import type { BrowserContext, Page } from "playwright";
import {
  DOUYIN_COLLECTION_URLS,
  DOUYIN_HOME_URL,
  DOUYIN_LOGIN_POLL_INTERVAL_MS,
  DOUYIN_LOGIN_TIMEOUT_MS,
  DOUYIN_SESSION_COOKIE_HINTS
} from "./douyin-constants";
import {
  closeBrowserContext,
  launchPersistentPlaywrightContext
} from "./playwright-browser";

export interface DouyinAuthSession {
  accountName: string | null;
  storageStatePath: string;
}

interface StoredStateCookie {
  name: string;
  domain: string;
}

interface StoredState {
  cookies: StoredStateCookie[];
}

const INVALID_ACCOUNT_NAMES = new Set(["", "抖音", "未登录", "登录", "扫码登录"]);

function resolveProfileDir(storageStatePath: string) {
  return path.join(path.dirname(storageStatePath), "douyin-browser-profile");
}

function normalizeText(value: string | null | undefined) {
  return value?.replace(/\s+/g, " ").trim() ?? "";
}

function hasSessionCookie(name: string) {
  const loweredName = name.toLowerCase();
  return DOUYIN_SESSION_COOKIE_HINTS.some((hint) => loweredName.includes(hint));
}

function isMeaningfulAccountName(value: string | null | undefined) {
  return !INVALID_ACCOUNT_NAMES.has(normalizeText(value));
}

export class DouyinAuthService {
  async startInteractiveLogin(storageStatePath: string): Promise<DouyinAuthSession> {
    await fs.mkdir(path.dirname(storageStatePath), { recursive: true });
    const profileDir = resolveProfileDir(storageStatePath);
    await fs.mkdir(profileDir, { recursive: true });

    const context = await launchPersistentPlaywrightContext(profileDir, {
      headless: false,
      viewport: {
        width: 1440,
        height: 960
      }
    });

    try {
      const page = context.pages()[0] ?? (await context.newPage());

      await this.openLoginEntry(page);

      const alreadyLoggedIn = await this.isAuthenticatedPage(context, page);
      if (!alreadyLoggedIn) {
        await page.bringToFront();
      }

      const loggedIn = await this.waitForLogin(context, page);
      if (!loggedIn) {
        throw new Error("未在 5 分钟内检测到扫码登录成功，请完成登录后重试。");
      }

      await context.storageState({ path: storageStatePath });

      return {
        accountName: await this.extractAccountName(page),
        storageStatePath
      };
    } finally {
      await closeBrowserContext(context);
    }
  }

  async isSessionAlive(storageStatePath: string) {
    if (!(await this.hasReusableState(storageStatePath))) {
      return false;
    }

    const context = await launchPersistentPlaywrightContext(resolveProfileDir(storageStatePath), {
      headless: true,
      viewport: {
        width: 1440,
        height: 960
      }
    });

    try {
      const page = context.pages()[0] ?? (await context.newPage());

      await this.openLoginEntry(page);
      await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
      await this.dismissTransientPrompts(page);

      return this.isAuthenticatedPage(context, page);
    } catch {
      return false;
    } finally {
      await closeBrowserContext(context);
    }
  }

  async hasReusableState(storageStatePath: string) {
    const profileDir = resolveProfileDir(storageStatePath);
    const profileExists = await fs
      .access(profileDir)
      .then(() => true)
      .catch(() => false);
    const state = await this.readStorageState(storageStatePath);

    return (
      profileExists ||
      (state?.cookies.some(
        (cookie: StoredStateCookie) =>
          cookie.domain.includes("douyin.com") && hasSessionCookie(cookie.name)
      ) ??
        false)
    );
  }

  async clearSession(storageStatePath: string) {
    await fs
      .rm(resolveProfileDir(storageStatePath), { recursive: true, force: true })
      .catch(() => undefined);
    await fs.rm(storageStatePath, { force: true }).catch(() => undefined);
  }

  private async openLoginEntry(page: Page) {
    for (const url of DOUYIN_COLLECTION_URLS) {
      try {
        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: 60_000
        });
        await page.waitForTimeout(2_000);
        return;
      } catch {
        continue;
      }
    }

    await page.goto(DOUYIN_HOME_URL, {
      waitUntil: "domcontentloaded",
      timeout: 60_000
    });
    await page.waitForTimeout(2_000);
  }

  private async waitForLogin(context: BrowserContext, page: Page) {
    const deadline = Date.now() + DOUYIN_LOGIN_TIMEOUT_MS;

    while (Date.now() < deadline) {
      await this.dismissTransientPrompts(page);

      if (await this.isAuthenticatedPage(context, page)) {
        return true;
      }

      await page.waitForTimeout(DOUYIN_LOGIN_POLL_INTERVAL_MS);
    }

    return false;
  }

  private async isAuthenticatedContext(context: BrowserContext) {
    const cookies = await context.cookies();

    return cookies.some(
      (cookie) => cookie.domain.includes("douyin.com") && hasSessionCookie(cookie.name)
    );
  }

  private async isAuthenticatedPage(context: BrowserContext, page: Page) {
    const hasSessionCookie = await this.isAuthenticatedContext(context);

    if (!hasSessionCookie) {
      return false;
    }

    const [hasLoginPrompt, accountName, hasVideoAnchor] = await Promise.all([
      this.hasLoginPrompt(page),
      this.extractAccountName(page),
      page
        .locator("a[href*='/video/']")
        .count()
        .then((count) => count > 0)
        .catch(() => false)
    ]);
    const currentUrl = page.url();
    const isSelfPage = /douyin\.com\/user\/self/i.test(currentUrl);

    return !hasLoginPrompt && (isMeaningfulAccountName(accountName) || hasVideoAnchor || isSelfPage);
  }

  private async extractAccountName(page: Page) {
    const selectors = [
      "[data-e2e='user-name']",
      "[data-e2e='user-info-name']",
      "[class*='nickname']",
      "[class*='user-name']",
      "h1"
    ];

    for (const selector of selectors) {
      const text = normalizeText(
        await page
          .locator(selector)
          .first()
          .textContent({ timeout: 1_000 })
          .catch(() => "")
      );
      if (isMeaningfulAccountName(text)) {
        return text;
      }
    }

    const title = normalizeText(await page.title().catch(() => ""));

    if (!isMeaningfulAccountName(title)) {
      return null;
    }

    return title.replace(/\s*-\s*抖音$/, "").trim() || null;
  }

  private async hasLoginPrompt(page: Page) {
    return page
      .evaluate(() => {
        const selectors = [
          "[id^='login-full-panel']",
          "[class*='login-panel']",
          "[class*='loginPanel']",
          "[data-e2e='login-panel']",
          "[data-e2e='qrcode-login-panel']",
          "iframe[src*='login.douyin.com']"
        ];

        return selectors.some((selector) => Boolean(document.querySelector(selector)));
      })
      .catch(() => false);
  }

  private async dismissTransientPrompts(page: Page) {
    const buttonLabels = ["稍后再说", "知道了", "我知道了", "关闭"];

    for (const label of buttonLabels) {
      await page
        .getByRole("button", {
          name: label
        })
        .first()
        .click({ timeout: 500 })
        .catch(() => undefined);
    }
  }

  private async readStorageState(storageStatePath: string): Promise<StoredState | null> {
    try {
      const raw = await fs.readFile(storageStatePath, "utf8");
      return JSON.parse(raw) as StoredState;
    } catch {
      return null;
    }
  }
}
