import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  formatErrorForTool,
  githubFetch,
  truncateText,
  type GitHubSearchIssuesResponse,
} from "../github.js";

const searchContributionsInputSchema = {
  owner: z
    .string()
    .min(1)
    .describe("GitHub repo sahibi (kullanıcı veya organizasyon, ör. 'vercel')"),
  repo: z
    .string()
    .min(1)
    .describe("GitHub repo adı (ör. 'next.js')"),
  query: z
    .string()
    .min(1)
    .describe("Yapmak istediğin değişiklikle ilgili arama anahtar kelimeleri"),
  state: z
    .enum(["open", "closed", "all"])
    .default("open")
    .describe("Durum filtresi: open, closed veya all (varsayılan: open)"),
  type: z
    .enum(["issue", "pr", "all"])
    .default("all")
    .describe("Tür filtresi: issue, pr veya all (varsayılan: all)"),
};

export function registerSearchContributionsTool(server: McpServer): void {
  server.registerTool(
    "search_contributions",
    {
      title: "Search GitHub Issues and PRs",
      description:
        "Bir GitHub reposundaki mevcut issue ve PR'larda anahtar kelimeyle arama yapar. Token dostu özet (numara, başlık, tür, durum, etiketler, URL ve gövdenin ilk ~300 karakteri) döndürür.",
      inputSchema: searchContributionsInputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async ({ owner, repo, query, state, type }) => {
      try {
        const buildQuery = (itemType: "issue" | "pr"): string => {
          const qualifiers = [`repo:${owner}/${repo}`, `is:${itemType}`];
          if (state !== "all") qualifiers.push(`is:${state}`);
          return `${query.trim()} ${qualifiers.join(" ")}`;
        };

        const searchSingleType = async (
          itemType: "issue" | "pr",
          perPage: number
        ): Promise<GitHubSearchIssuesResponse> =>
          githubFetch<GitHubSearchIssuesResponse>("/search/issues", {
            q: buildQuery(itemType),
            per_page: perPage,
            sort: "updated",
            order: "desc",
          });

        let totalCount = 0;
        let combinedItems: GitHubSearchIssuesResponse["items"] = [];
        let querySummary: string;

        if (type === "all") {
          const [issuesRes, prsRes] = await Promise.all([
            searchSingleType("issue", 15),
            searchSingleType("pr", 15),
          ]);
          totalCount = issuesRes.total_count + prsRes.total_count;
          querySummary = `${query.trim()} repo:${owner}/${repo} (is:issue + is:pr${state !== "all" ? `, is:${state}` : ""})`;

          const seen = new Set<number>();
          combinedItems = [...issuesRes.items, ...prsRes.items]
            .filter((item) => {
              if (seen.has(item.number)) return false;
              seen.add(item.number);
              return true;
            })
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .slice(0, 20);
        } else {
          const res = await searchSingleType(type, 20);
          totalCount = res.total_count;
          querySummary = buildQuery(type);
          combinedItems = res.items;
        }

        const results = combinedItems.map((item) => ({
          number: item.number,
          title: item.title,
          type: item.pull_request ? "pr" : "issue",
          state: item.state,
          labels: item.labels.map((label) => label.name),
          url: item.html_url,
          body_preview: truncateText(item.body, 300),
        }));

        const payload = {
          repository: `${owner}/${repo}`,
          query: querySummary,
          total_count: totalCount,
          returned_count: results.length,
          items: results,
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
