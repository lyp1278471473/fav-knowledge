export const DOUYIN_HOME_URL = "https://www.douyin.com/";

export const DOUYIN_COLLECTION_URLS = [
  "https://www.douyin.com/user/self?showTab=favorite_collection",
  "https://www.douyin.com/user/self?showTab=collection",
  "https://www.douyin.com/user/self"
] as const;

export const DOUYIN_SESSION_COOKIE_HINTS = [
  "sessionid",
  "sessionid_ss",
  "passport_csrf_token",
  "passport_auth_status",
  "uid_tt",
  "ttwid"
] as const;

export const DOUYIN_RESPONSE_HINTS = [
  "collect",
  "collection",
  "favorite",
  "aweme",
  "post",
  "list"
] as const;

export const DOUYIN_LOGIN_TIMEOUT_MS = 5 * 60 * 1000;
export const DOUYIN_LOGIN_POLL_INTERVAL_MS = 1_500;
