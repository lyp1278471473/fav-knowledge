import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { BrowserWindow } from "electron";

const DOUYIN_OAUTH_AUTHORIZE_URL = "https://open.douyin.com/platform/oauth/connect/";
const DOUYIN_OAUTH_ACCESS_TOKEN_URL = "https://open.douyin.com/oauth/access_token/";
const DOUYIN_OAUTH_REFRESH_TOKEN_URL = "https://open.douyin.com/oauth/refresh_token/";
const DOUYIN_OAUTH_USERINFO_URL = "https://open.douyin.com/oauth/userinfo/";
const ACCESS_TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
const OAUTH_WINDOW_ACCEPT_LANGUAGE = "zh-CN,zh;q=0.9,en;q=0.8";

export interface DouyinOAuthConfig {
  clientKey: string;
  clientSecret: string;
  redirectUri: string;
  scope: string;
  authFilePath: string;
}

export interface DouyinOAuthProfile {
  openId: string;
  unionId: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  avatarLargeUrl: string | null;
}

export interface DouyinOAuthAuthorization {
  authMode: "douyin-open-platform-oauth";
  clientKey: string;
  redirectUri: string;
  scope: string;
  state: string;
  openId: string;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string | null;
  grantedAt: string;
  updatedAt: string;
  profile: DouyinOAuthProfile | null;
  rawToken: Record<string, unknown>;
  rawProfile: Record<string, unknown> | null;
}

export interface DouyinOAuthSession {
  accountName: string | null;
  openId: string;
  authFilePath: string;
  authorization: DouyinOAuthAuthorization;
}

type JsonRecord = Record<string, unknown>;

function normalizeText(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function buildChromeUserAgent() {
  const chromeVersion = normalizeText(process.versions.chrome) ?? "135.0.0.0";

  return [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    "AppleWebKit/537.36 (KHTML, like Gecko)",
    `Chrome/${chromeVersion}`,
    "Safari/537.36"
  ].join(" ");
}

function isHttpUrl(targetUrl: string) {
  return /^https?:\/\//i.test(targetUrl);
}

function toRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function readString(record: JsonRecord, key: string) {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

function readNumber(record: JsonRecord, key: string) {
  const value = record[key];

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function toIsoTime(timestampMs: number) {
  return new Date(timestampMs).toISOString();
}

function hasQueryParams(candidate: URL, expected: URL) {
  for (const [key, value] of expected.searchParams.entries()) {
    if (candidate.searchParams.get(key) !== value) {
      return false;
    }
  }

  return true;
}

function matchesRedirectUri(targetUrl: string, redirectUri: string) {
  try {
    const target = new URL(targetUrl);
    const expected = new URL(redirectUri);

    return (
      target.origin === expected.origin &&
      target.pathname === expected.pathname &&
      hasQueryParams(target, expected)
    );
  } catch {
    return false;
  }
}

function buildOAuthErrorMessage(payload: JsonRecord, fallback: string) {
  const parts = [
    readString(payload, "description"),
    readString(payload, "message"),
    readString(payload, "error_description"),
    readString(payload, "error")
  ].filter((value): value is string => Boolean(value));

  return parts[0] ?? fallback;
}

export class DouyinOAuthService {
  async startAuthorization(config: DouyinOAuthConfig): Promise<DouyinOAuthSession> {
    this.validateStartConfig(config);
    await fs.mkdir(path.dirname(config.authFilePath), { recursive: true });

    const state = randomUUID();
    const code = await this.requestAuthorizationCode(config, state);
    const tokenPayload = await this.exchangeCodeForToken(config, code);
    const authorization = await this.createAuthorizationFromToken(config, state, tokenPayload);

    await this.writeAuthorization(config.authFilePath, authorization);

    return {
      accountName: authorization.profile?.nickname ?? null,
      openId: authorization.openId,
      authFilePath: config.authFilePath,
      authorization
    };
  }

  async getValidAuthorization(config: DouyinOAuthConfig) {
    this.validateStoredConfig(config);

    const authorization = await this.readAuthorization(config.authFilePath);
    if (!authorization) {
      return null;
    }

    if (!this.shouldRefreshAccessToken(authorization)) {
      return authorization;
    }

    const refreshed = await this.refreshAuthorization(config, authorization);
    await this.writeAuthorization(config.authFilePath, refreshed);
    return refreshed;
  }

  async readAuthorization(authFilePath: string) {
    try {
      const raw = await fs.readFile(authFilePath, "utf8");
      return JSON.parse(raw) as DouyinOAuthAuthorization;
    } catch {
      return null;
    }
  }

  async clearAuthorization(authFilePath: string) {
    await fs.rm(authFilePath, { force: true }).catch(() => undefined);
  }

  private validateStartConfig(config: DouyinOAuthConfig) {
    const missing: string[] = [];

    if (!normalizeText(config.clientKey)) {
      missing.push("douyin_oauth_client_key");
    }
    if (!normalizeText(config.clientSecret)) {
      missing.push("douyin_oauth_client_secret");
    }
    if (!normalizeText(config.redirectUri)) {
      missing.push("douyin_oauth_redirect_uri");
    }
    if (!normalizeText(config.authFilePath)) {
      missing.push("douyin_oauth_auth_file_path");
    }

    if (missing.length > 0) {
      throw new Error(`请先在设置页补全抖音 OAuth 配置：${missing.join("、")}`);
    }

    try {
      new URL(config.redirectUri);
    } catch {
      throw new Error("抖音 OAuth 回调地址不是有效的 URL，请检查 douyin_oauth_redirect_uri。");
    }
  }

  private validateStoredConfig(config: DouyinOAuthConfig) {
    if (!normalizeText(config.authFilePath)) {
      throw new Error("抖音 OAuth 认证文件路径缺失，请检查 douyin_oauth_auth_file_path。");
    }

    if (!normalizeText(config.clientKey)) {
      throw new Error("抖音 OAuth Client Key 缺失，请检查 douyin_oauth_client_key。");
    }
  }

  private buildAuthorizeUrl(config: DouyinOAuthConfig, state: string) {
    const url = new URL(DOUYIN_OAUTH_AUTHORIZE_URL);
    url.searchParams.set("client_key", config.clientKey);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", config.scope || "user_info");
    url.searchParams.set("redirect_uri", config.redirectUri);
    url.searchParams.set("state", state);
    return url.toString();
  }

  private async requestAuthorizationCode(config: DouyinOAuthConfig, state: string) {
    const authorizeUrl = this.buildAuthorizeUrl(config, state);
    const userAgent = buildChromeUserAgent();
    const authWindow = new BrowserWindow({
      width: 560,
      height: 820,
      minWidth: 480,
      minHeight: 720,
      autoHideMenuBar: true,
      show: false,
      backgroundColor: "#ffffff",
      title: "抖音开放平台授权",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    });

    return new Promise<string>((resolve, reject) => {
      let settled = false;

      const finish = (callback: () => void) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        callback();
      };

      const cleanup = () => {
        authWindow.removeAllListeners();
        authWindow.webContents.setWindowOpenHandler(() => ({ action: "allow" }));
        authWindow.webContents.removeAllListeners("will-redirect");
        authWindow.webContents.removeAllListeners("will-navigate");
        authWindow.webContents.removeAllListeners("did-navigate");
        authWindow.webContents.removeAllListeners("did-fail-load");
      };

      const handleRedirect = (targetUrl: string) => {
        if (!matchesRedirectUri(targetUrl, config.redirectUri)) {
          return false;
        }

        let parsed: URL;
        try {
          parsed = new URL(targetUrl);
        } catch {
          finish(() => reject(new Error("抖音 OAuth 回调地址解析失败。")));
          return true;
        }

        const returnedState = parsed.searchParams.get("state");
        if (returnedState !== state) {
          finish(() =>
            reject(new Error("抖音 OAuth 回调中的 state 不匹配，请重新发起授权。"))
          );
          return true;
        }

        const error =
          parsed.searchParams.get("error_description") ||
          parsed.searchParams.get("error") ||
          parsed.searchParams.get("message");
        if (error) {
          finish(() => reject(new Error(`抖音 OAuth 授权失败：${error}`)));
          return true;
        }

        const code = parsed.searchParams.get("code");
        if (!code) {
          finish(() => reject(new Error("抖音 OAuth 已跳转回调，但没有返回授权码 code。")));
          return true;
        }

        finish(() => {
          if (!authWindow.isDestroyed()) {
            void authWindow.close();
          }
          resolve(code);
        });
        return true;
      };

      authWindow.once("ready-to-show", () => authWindow.show());
      authWindow.on("closed", () => {
        finish(() => reject(new Error("抖音 OAuth 授权窗口已关闭，授权已取消。")));
      });
      authWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (!isHttpUrl(url)) {
          return { action: "deny" };
        }

        void authWindow.loadURL(url, {
          userAgent,
          extraHeaders: `Accept-Language: ${OAUTH_WINDOW_ACCEPT_LANGUAGE}\r\n`
        });
        return { action: "deny" };
      });
      authWindow.webContents.on("will-redirect", (event, targetUrl) => {
        if (handleRedirect(targetUrl)) {
          event.preventDefault();
        }
      });
      authWindow.webContents.on("will-navigate", (event, targetUrl) => {
        if (handleRedirect(targetUrl)) {
          event.preventDefault();
        }
      });
      authWindow.webContents.on("did-navigate", (_, targetUrl) => {
        handleRedirect(targetUrl);
      });
      authWindow.webContents.on(
        "did-fail-load",
        (_, errorCode, errorDescription, validatedUrl, isMainFrame) => {
          if (!isMainFrame || settled || errorCode === -3) {
            return;
          }

          finish(() =>
            reject(
              new Error(
                `鎶栭煶 OAuth 鎺堟潈椤垫墦寮€澶辫触锛宑ode=${errorCode}, reason=${errorDescription}, url=${validatedUrl}`
              )
            )
          );
        }
      );

      void authWindow
        .loadURL(authorizeUrl, {
          userAgent,
          extraHeaders: `Accept-Language: ${OAUTH_WINDOW_ACCEPT_LANGUAGE}\r\n`
        })
        .catch((error: unknown) => {
        finish(() =>
          reject(
            error instanceof Error
              ? error
              : new Error("抖音 OAuth 授权页打开失败，请检查网络连接。")
          )
        );
      });
    });
  }

  private async exchangeCodeForToken(config: DouyinOAuthConfig, code: string) {
    const payload = new URLSearchParams({
      client_key: config.clientKey,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code"
    });

    const response = await fetch(DOUYIN_OAUTH_ACCESS_TOKEN_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded"
      },
      body: payload
    });

    const json = toRecord(await response.json().catch(() => ({})));
    if (!response.ok) {
      throw new Error(`抖音 OAuth 换取 access token 失败：HTTP ${response.status}`);
    }

    const data = toRecord(json.data);
    const accessToken = readString(data, "access_token");
    const refreshToken = readString(data, "refresh_token");
    const openId = readString(data, "open_id");

    if (!accessToken || !refreshToken || !openId) {
      throw new Error(buildOAuthErrorMessage(json, "抖音 OAuth 换取 token 失败，请检查授权配置。"));
    }

    return data;
  }

  private async refreshAuthorization(
    config: DouyinOAuthConfig,
    current: DouyinOAuthAuthorization
  ) {
    if (!current.refreshToken) {
      throw new Error("抖音 OAuth refresh_token 不存在，请重新授权。");
    }

    const payload = new URLSearchParams({
      client_key: config.clientKey,
      refresh_token: current.refreshToken
    });

    const response = await fetch(DOUYIN_OAUTH_REFRESH_TOKEN_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded"
      },
      body: payload
    });

    const json = toRecord(await response.json().catch(() => ({})));
    if (!response.ok) {
      throw new Error(`抖音 OAuth 刷新 token 失败：HTTP ${response.status}`);
    }

    const data = toRecord(json.data);
    const accessToken = readString(data, "access_token");
    const refreshToken = readString(data, "refresh_token");
    const openId = readString(data, "open_id") ?? current.openId;

    if (!accessToken || !refreshToken || !openId) {
      throw new Error(buildOAuthErrorMessage(json, "抖音 OAuth 刷新 token 失败，请重新授权。"));
    }

    return this.createAuthorizationFromToken(config, current.state, data, current.profile);
  }

  private async createAuthorizationFromToken(
    config: DouyinOAuthConfig,
    state: string,
    tokenPayload: JsonRecord,
    fallbackProfile?: DouyinOAuthProfile | null
  ): Promise<DouyinOAuthAuthorization> {
    const now = Date.now();
    const accessToken = readString(tokenPayload, "access_token");
    const refreshToken = readString(tokenPayload, "refresh_token");
    const openId = readString(tokenPayload, "open_id");
    const expiresInSeconds = readNumber(tokenPayload, "expires_in");
    const refreshExpiresInSeconds = readNumber(tokenPayload, "refresh_expires_in");
    const scope = readString(tokenPayload, "scope") ?? config.scope ?? "user_info";

    if (!accessToken || !refreshToken || !openId || !expiresInSeconds) {
      throw new Error("抖音 OAuth token 响应缺少必要字段。");
    }

    const accessTokenExpiresAt = now + expiresInSeconds * 1000;
    const refreshTokenExpiresAt = refreshExpiresInSeconds
      ? now + refreshExpiresInSeconds * 1000
      : null;
    const profile =
      (await this.fetchUserProfile(accessToken, openId).catch(() => null)) ?? fallbackProfile ?? null;
    const timestamp = toIsoTime(now);

    return {
      authMode: "douyin-open-platform-oauth",
      clientKey: config.clientKey,
      redirectUri: config.redirectUri,
      scope,
      state,
      openId,
      accessToken,
      refreshToken,
      accessTokenExpiresAt: toIsoTime(accessTokenExpiresAt),
      refreshTokenExpiresAt: refreshTokenExpiresAt ? toIsoTime(refreshTokenExpiresAt) : null,
      grantedAt: timestamp,
      updatedAt: timestamp,
      profile,
      rawToken: tokenPayload,
      rawProfile: profile
        ? {
            open_id: profile.openId,
            union_id: profile.unionId,
            nickname: profile.nickname,
            avatar: profile.avatarUrl,
            avatar_large: profile.avatarLargeUrl
          }
        : null
    };
  }

  private async fetchUserProfile(accessToken: string, openId: string) {
    const payload = new URLSearchParams({
      access_token: accessToken,
      open_id: openId
    });

    const response = await fetch(DOUYIN_OAUTH_USERINFO_URL, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded"
      },
      body: payload
    });

    if (!response.ok) {
      throw new Error(`抖音 OAuth 获取用户信息失败：HTTP ${response.status}`);
    }

    const json = toRecord(await response.json().catch(() => ({})));
    const data = toRecord(json.data);
    const user = toRecord(data);
    const returnedOpenId = readString(user, "open_id") ?? openId;

    return {
      openId: returnedOpenId,
      unionId: readString(user, "union_id"),
      nickname: readString(user, "nickname"),
      avatarUrl: readString(user, "avatar"),
      avatarLargeUrl: readString(user, "avatar_large")
    } satisfies DouyinOAuthProfile;
  }

  private shouldRefreshAccessToken(authorization: DouyinOAuthAuthorization) {
    const expiresAt = Date.parse(authorization.accessTokenExpiresAt);

    if (!Number.isFinite(expiresAt)) {
      return true;
    }

    return expiresAt <= Date.now() + ACCESS_TOKEN_REFRESH_BUFFER_MS;
  }

  private async writeAuthorization(authFilePath: string, authorization: DouyinOAuthAuthorization) {
    await fs.mkdir(path.dirname(authFilePath), { recursive: true });
    await fs.writeFile(authFilePath, `${JSON.stringify(authorization, null, 2)}\n`, "utf8");
  }
}
