import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  formatErrorForTool,
  githubFetch,
  type GitHubPullRequestFile,
  type GitHubPullRequestSummary,
} from "../github.js";

const BATCH_SIZE = 5;

const findPrsByFileInputSchema = {
  owner: z
    .string()
    .min(1)
    .describe("GitHub repo sahibi (kullanıcı veya organizasyon)"),
  repo: z.string().min(1).describe("GitHub repo adı"),
  file_path: z
    .string()
    .min(1)
    .describe(
      "Kontrol edilecek dosya yolu veya parçası (ör. 'src/auth/login.ts' veya 'login.ts')"
    ),
  max_prs: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(30)
    .describe("Taranacak en güncel açık PR sayısı (1-100, varsayılan: 30)"),
};

function normalizePath(path: string): string {
  return path.trim().replace(/^\.?\//, "").toLowerCase();
}

function fileMatchesTarget(
  file: GitHubPullRequestFile,
  normalizedTarget: string
): boolean {
  const candidates = [file.filename, file.previous_filename].filter(
    (value): value is string => Boolean(value)
  );

  return candidates.some((candidate) => {
    const normalizedCandidate = normalizePath(candidate);
    return (
      normalizedCandidate === normalizedTarget ||
      normalizedCandidate.endsWith(`/${normalizedTarget}`) ||
      normalizedCandidate.includes(normalizedTarget)
    );
  });
}

export function registerFindPrsByFileTool(server: McpServer): void {
  server.registerTool(
    "find_prs_by_file",
    {
      title: "Find Open PRs Touching a File",
      description:
        "Başlığı belirsiz olsa bile belirtilen dosya yoluna dokunan açık Pull Request'leri tespit eder.",
      inputSchema: findPrsByFileInputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ owner, repo, file_path, max_prs }) => {
      try {
        const normalizedTarget = normalizePath(file_path);

        const openPrs = await githubFetch<GitHubPullRequestSummary[]>(
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`,
          {
            state: "open",
            sort: "updated",
            direction: "desc",
            per_page: max_prs,
          }
        );

        const matchingPrs: Array<{
          number: number;
          title: string;
          state: string;
          draft: boolean;
          author: string | null;
          labels: string[];
          url: string;
          updated_at: string;
          matched_files: Array<{
            filename: string;
            status: string;
            additions: number;
            deletions: number;
          }>;
        }> = [];

        for (let i = 0; i < openPrs.length; i += BATCH_SIZE) {
          const batch = openPrs.slice(i, i + BATCH_SIZE);
          const batchResults = await Promise.all(
            batch.map(async (pr) => {
              const files = await githubFetch<GitHubPullRequestFile[]>(
                `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pr.number}/files`,
                { per_page: 100 }
              );
              const matchedFiles = files.filter((file) =>
                fileMatchesTarget(file, normalizedTarget)
              );
              return { pr, matchedFiles };
            })
          );

          for (const { pr, matchedFiles } of batchResults) {
            if (matchedFiles.length > 0) {
              matchingPrs.push({
                number: pr.number,
                title: pr.title,
                state: pr.state,
                draft: Boolean(pr.draft),
                author: pr.user?.login ?? null,
                labels: pr.labels.map((label) => label.name),
                url: pr.html_url,
                updated_at: pr.updated_at,
                matched_files: matchedFiles.map((file) => ({
                  filename: file.filename,
                  status: file.status,
                  additions: file.additions,
                  deletions: file.deletions,
                })),
              });
            }
          }
        }

        const payload = {
          repository: `${owner}/${repo}`,
          file_path,
          scanned_open_prs: openPrs.length,
          matched_count: matchingPrs.length,
          matching_prs: matchingPrs,
        };

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(payload, null, 2),
            },
          ],
        };
      } catch (error: unknown) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: formatErrorForTool(error),
            },
          ],
        };
      }
    }
  );
}
