import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  formatErrorForTool,
  githubFetch,
  type GitHubComment,
  type GitHubIssueDetail,
  type GitHubPullRequestFile,
} from "../github.js";

const RECENT_COMMENTS_LIMIT = 10;

const getContributionDetailsInputSchema = {
  owner: z
    .string()
    .min(1)
    .describe("GitHub repo sahibi (kullanıcı veya organizasyon)"),
  repo: z.string().min(1).describe("GitHub repo adı"),
  number: z
    .number()
    .int()
    .positive()
    .describe("İncelenecek issue veya Pull Request numarası"),
};

export function registerGetContributionDetailsTool(server: McpServer): void {
  server.registerTool(
    "get_contribution_details",
    {
      title: "Get GitHub Issue or PR Details",
      description:
        "Belirtilen issue veya PR'ın tam açıklamasını, son yorumlarını ve PR ise değişen dosya listesini (filename, status, additions, deletions) getirir.",
      inputSchema: getContributionDetailsInputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ owner, repo, number }) => {
      try {
        const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

        const issue = await githubFetch<GitHubIssueDetail>(
          `${repoPath}/issues/${number}`
        );

        const isPr = Boolean(issue.pull_request);
        const lastCommentPage =
          issue.comments > 0
            ? Math.max(1, Math.ceil(issue.comments / RECENT_COMMENTS_LIMIT))
            : 1;

        const commentsPromise =
          issue.comments > 0
            ? githubFetch<GitHubComment[]>(
                `${repoPath}/issues/${number}/comments`,
                {
                  per_page: RECENT_COMMENTS_LIMIT,
                  page: lastCommentPage,
                }
              )
            : Promise.resolve<GitHubComment[]>([]);

        const filesPromise = isPr
          ? githubFetch<GitHubPullRequestFile[]>(
              `${repoPath}/pulls/${number}/files`,
              { per_page: 100 }
            )
          : Promise.resolve<GitHubPullRequestFile[] | undefined>(undefined);

        const [comments, files] = await Promise.all([
          commentsPromise,
          filesPromise,
        ]);

        const payload: Record<string, unknown> = {
          repository: `${owner}/${repo}`,
          number: issue.number,
          type: isPr ? "pr" : "issue",
          title: issue.title,
          state: issue.state,
          author: issue.user?.login ?? null,
          labels: issue.labels.map((label) => label.name),
          url: issue.html_url,
          created_at: issue.created_at,
          updated_at: issue.updated_at,
          body: issue.body ?? "",
          total_comments: issue.comments,
          recent_comments: comments.map((comment) => ({
            author: comment.user?.login ?? null,
            created_at: comment.created_at,
            body: comment.body ?? "",
          })),
        };

        if (isPr && files) {
          payload.changed_files_count = files.length;
          payload.changed_files = files.map((file) => ({
            filename: file.filename,
            status: file.status,
            additions: file.additions,
            deletions: file.deletions,
          }));
        }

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
