import {
  chromium,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions
} from "playwright";

const PREFERRED_CHANNELS = ["chrome", "msedge"] as const;

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "unknown error";
}

export async function launchPlaywrightBrowser(options?: { headless?: boolean }) {
  const errors: string[] = [];

  for (const channel of PREFERRED_CHANNELS) {
    try {
      return await chromium.launch({
        channel,
        headless: options?.headless ?? false
      });
    } catch (error) {
      errors.push(`${channel}: ${toErrorMessage(error)}`);
    }
  }

  try {
    return await chromium.launch({
      headless: options?.headless ?? false
    });
  } catch (error) {
    errors.push(`bundled chromium: ${toErrorMessage(error)}`);
  }

  throw new Error(
    [
      "未找到可用的 Playwright 浏览器实例。",
      "请先安装本机 Chrome / Edge，或在项目根目录执行 `npx playwright install chromium`。",
      ...errors.map((item) => `- ${item}`)
    ].join("\n")
  );
}

export async function launchPersistentPlaywrightContext(
  userDataDir: string,
  options?: BrowserContextOptions & {
    headless?: boolean;
  }
) {
  const errors: string[] = [];

  for (const channel of PREFERRED_CHANNELS) {
    try {
      return await chromium.launchPersistentContext(userDataDir, {
        ...options,
        channel,
        headless: options?.headless ?? false
      });
    } catch (error) {
      errors.push(`${channel}: ${toErrorMessage(error)}`);
    }
  }

  try {
    return await chromium.launchPersistentContext(userDataDir, {
      ...options,
      headless: options?.headless ?? false
    });
  } catch (error) {
    errors.push(`bundled chromium: ${toErrorMessage(error)}`);
  }

  throw new Error(
    [
      "未找到可用的 Playwright 浏览器实例。",
      "请先安装本机 Chrome / Edge，或在项目根目录执行 `npx playwright install chromium`。",
      ...errors.map((item) => `- ${item}`)
    ].join("\n")
  );
}

export async function closeBrowser(browser: Browser | null) {
  if (!browser) {
    return;
  }

  await browser.close().catch(() => undefined);
}

export async function closeBrowserContext(context: BrowserContext | null) {
  if (!context) {
    return;
  }

  await context.close().catch(() => undefined);
}
