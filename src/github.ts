const GITHUB_API_BASE = "https://api.github.com";
const USER_AGENT = "github-contrib-check-mcp/0.1.0";
const REQUEST_TIMEOUT_MS = 15_000;

export type GitHubErrorCode =
  | "RATE_LIMIT"
  | "NOT_FOUND"
  | "UNAUTHORIZED"
  | "VALIDATION"
  | "NETWORK"
  | "API_ERROR";

export class GitHubApiError extends Error {
  readonly code: GitHubErrorCode;
  readonly status?: number;

  constructor(message: string, code: GitHubErrorCode, status?: number) {
    super(message);
    this.name = "GitHubApiError";
    this.code = code;
    this.status = status;
  }
}

export interface GitHubLabel {
  name: string;
}

export interface GitHubUser {
  login: string;
}

export interface GitHubSearchIssueItem {
  number: number;
  title: string;
  state: string;
  html_url: string;
  body: string | null;
  labels: GitHubLabel[];
  pull_request?: {
    url: string;
    html_url?: string;
  };
  user: GitHubUser | null;
  created_at: string;
  updated_at: string;
}

export interface GitHubSearchIssuesResponse {
  total_count: number;
  incomplete_results: boolean;
  items: GitHubSearchIssueItem[];
}

export interface GitHubPullRequestSummary {
  number: number;
  title: string;
  state: string;
  html_url: string;
  draft?: boolean;
  user: GitHubUser | null;
  labels: GitHubLabel[];
  created_at: string;
  updated_at: string;
}

export interface GitHubPullRequestFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  previous_filename?: string;
}

export interface GitHubIssueDetail {
  number: number;
  title: string;
  state: string;
  html_url: string;
  body: string | null;
  labels: GitHubLabel[];
  user: GitHubUser | null;
  comments: number;
  created_at: string;
  updated_at: string;
  pull_request?: {
    url: string;
    html_url?: string;
    merged_at?: string | null;
  };
}

export interface GitHubComment {
  id: number;
  user: GitHubUser | null;
  body: string | null;
  created_at: string;
  html_url: string;
}

export function getGitHubToken(): string | undefined {
  const token = process.env.GITHUB_TOKEN?.trim();
  return token && token.length > 0 ? token : undefined;
}

export function isAuthenticated(): boolean {
  return getGitHubToken() !== undefined;
}

export function truncateText(
  text: string | null | undefined,
  maxLength = 300
): string {
  if (!text) return "";
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength).trimEnd()}...`;
}

function formatResetTime(resetHeader: string | null): string {
  if (!resetHeader) return "bilinmiyor";
  const epochSeconds = Number(resetHeader);
  if (Number.isNaN(epochSeconds)) return "bilinmiyor";
  return new Date(epochSeconds * 1000).toISOString();
}

export async function githubFetch<T>(
  path: string,
  queryParams?: Record<string, string | number | undefined>
): Promise<T> {
  const url = new URL(`${GITHUB_API_BASE}${path}`);
  if (queryParams) {
    for (const [key, value] of Object.entries(queryParams)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const token = getGitHubToken();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": USER_AGENT,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers,
      signal: controller.signal,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new GitHubApiError(
        `GitHub API isteği zaman aşımına uğradı (${REQUEST_TIMEOUT_MS / 1000}s): ${path}`,
        "NETWORK"
      );
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new GitHubApiError(
      `GitHub API ağ hatası: ${reason}`,
      "NETWORK"
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.ok) {
    return (await response.json()) as T;
  }

  let apiMessage = response.statusText;
  try {
    const errorBody = (await response.json()) as { message?: string };
    if (errorBody?.message) {
      apiMessage = errorBody.message;
    }
  } catch {
    // JSON gövdesi yoksa statusText ile devam et
  }

  const remaining = response.headers.get("x-ratelimit-remaining");
  const resetAt = formatResetTime(response.headers.get("x-ratelimit-reset"));

  if (response.status === 401) {
    throw new GitHubApiError(
      `GitHub kimlik doğrulama hatası (401): ${apiMessage}. GITHUB_TOKEN geçersiz veya süresi dolmuş olabilir.`,
      "UNAUTHORIZED",
      401
    );
  }

  if (
    response.status === 429 ||
    (response.status === 403 &&
      (remaining === "0" || apiMessage.toLowerCase().includes("rate limit")))
  ) {
    const hint = token
      ? `Limit sıfırlanma zamanı (UTC): ${resetAt}.`
      : `GITHUB_TOKEN tanımlı değil (saatlik limit 60). Daha yüksek limit için GITHUB_TOKEN ekleyin. Sıfırlanma (UTC): ${resetAt}.`;
    throw new GitHubApiError(
      `GitHub API rate limit aşıldı (${response.status}): ${hint}`,
      "RATE_LIMIT",
      response.status
    );
  }

  if (response.status === 404) {
    throw new GitHubApiError(
      `Kaynak bulunamadı (404): Repo, issue veya PR mevcut değil ya da private olabilir (${path}).`,
      "NOT_FOUND",
      404
    );
  }

  if (response.status === 422) {
    throw new GitHubApiError(
      `Geçersiz GitHub sorgusu (422): ${apiMessage}`,
      "VALIDATION",
      422
    );
  }

  throw new GitHubApiError(
    `GitHub API hatası (${response.status}): ${apiMessage}`,
    "API_ERROR",
    response.status
  );
}

export function formatErrorForTool(error: unknown): string {
  if (error instanceof GitHubApiError) {
    return `[${error.code}] ${error.message}`;
  }
  if (error instanceof Error) {
    return `Beklenmeyen hata: ${error.message}`;
  }
  return `Beklenmeyen hata: ${String(error)}`;
}
