import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  formatErrorForTool,
  githubFetch,
  truncateText,
  type GitHubIssueDetail,
} from "../github.js";

const MAX_PAGES = 3;
const BODY_PREVIEW_LENGTH = 150;

const listOpenIssuesInputSchema = {
  owner: z
    .string()
    .min(1)
    .describe("GitHub repo sahibi (kullanıcı veya organizasyon)"),
  repo: z.string().min(1).describe("GitHub repo adı"),
  max_issues: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe("Getirilecek en güncel açık issue sayısı (1-100, varsayılan: 50)"),
  labels: z
    .string()
    .optional()
    .describe("Opsiyonel virgülle ayrılmış etiket filtresi (ör. 'bug,rag')"),
};

export function registerListOpenIssuesTool(server: McpServer): void {
  server.registerTool(
    "list_open_issues",
    {
      title: "List Recent Open GitHub Issues",
      description:
        "Bir GitHub reposundaki en güncel açık issue'ları (PR'lar hariç) token dostu özet olarak listeler. Anahtar kelime araması (search_contributions) yetersiz kaldığında veya başlık/içerikten semantik benzerlik kontrolü yapmak istediğinde kullan.",
      inputSchema: listOpenIssuesInputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ owner, repo, max_issues, labels }) => {
      try {
        const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`;
        const collected: GitHubIssueDetail[] = [];

        for (let page = 1; page <= MAX_PAGES && collected.length < max_issues; page++) {
          const batch = await githubFetch<GitHubIssueDetail[]>(repoPath, {
            state: "open",
            sort: "updated",
            direction: "desc",
            per_page: 100,
            page,
            labels: labels?.trim() || undefined,
          });

          const onlyIssues = batch.filter((item) => !item.pull_request);
          for (const issue of onlyIssues) {
            collected.push(issue);
            if (collected.length >= max_issues) break;
          }

          if (batch.length < 100) break;
        }

        const payload = {
          repository: `${owner}/${repo}`,
          labels_filter: labels?.trim() || null,
          returned_count: collected.length,
          issues: collected.map((issue) => ({
            number: issue.number,
            title: issue.title,
            labels: issue.labels.map((label) => label.name),
            url: issue.html_url,
            updated_at: issue.updated_at,
            body_preview: truncateText(issue.body, BODY_PREVIEW_LENGTH),
          })),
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
