#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { isAuthenticated } from "./github.js";
import { registerFindPrsByFileTool } from "./tools/findPrsByFile.js";
import { registerGetContributionDetailsTool } from "./tools/getContributionDetails.js";
import { registerListOpenIssuesTool } from "./tools/listOpenIssues.js";
import { registerSearchContributionsTool } from "./tools/searchContributions.js";

const server = new McpServer({
  name: "github-contrib-check-mcp",
  version: "0.1.0",
});

registerSearchContributionsTool(server);
registerFindPrsByFileTool(server);
registerListOpenIssuesTool(server);
registerGetContributionDetailsTool(server);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  const authMode = isAuthenticated()
    ? "GITHUB_TOKEN aktif (authenticated)"
    : "GITHUB_TOKEN yok (public unauthenticated mod)";
  console.error(
    `[github-contrib-check-mcp] MCP server stdio üzerinden başlatıldı. (${authMode})`
  );
}

main().catch((error: unknown) => {
  console.error("[github-contrib-check-mcp] Kritik başlatma hatası:", error);
  process.exit(1);
});
