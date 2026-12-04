# github-contrib-check-mcp

A lightweight, read-only **Model Context Protocol (MCP)** server that checks whether a planned open-source contribution conflicts with existing GitHub issues or pull requests — before you spend hours writing code.

## Why github-contrib-check-mcp?

* **Built for contributors:** Check for overlapping issues and open PRs before starting work.
* **File-level PR conflict detection:** Even if an open PR has a vague title (e.g. `"misc fixes"`), `find_prs_by_file` detects whether it touches the exact file you plan to edit.
* **Token-friendly:** Only 4 focused read-only tools with compact previews (~150–300 chars), keeping your LLM context window clean.
* **Zero friction:** No mandatory API keys or heavy dependencies — works out of the box on public repositories via `npx`.

## Tools

| Tool | Parameters | Description |
| --- | --- | --- |
| `search_contributions` | `owner`, `repo`, `query`, `state` (`open` \| `closed` \| `all`), `type` (`issue` \| `pr` \| `all`) | Searches issues and/or PRs in a repository. Returns a token-friendly summary (`number`, `title`, `type`, `state`, `labels`, `url`, and the first ~300 characters of the body). |
| `find_prs_by_file` | `owner`, `repo`, `file_path`, `max_prs` (default: `30`) | Scans the most recently updated open PRs to find any that touch the specified file path (including renamed files). |
| `list_open_issues` | `owner`, `repo`, `max_issues` (default: `50`), `labels` *(optional)* | Lists the most recently updated open issues (excluding PRs) as a compact summary for semantic/conceptual matching when keyword search falls short. |
| `get_contribution_details` | `owner`, `repo`, `number` | Fetches the full description, recent comments, and (for PRs) the list of changed files (`filename`, `status`, `additions`, `deletions`) for a specific issue or PR. |

## Requirements

* **Node.js** `>= 18.0.0`
* **`GITHUB_TOKEN`** *(optional)*:
  * Without a token: works on public repositories (60 REST requests/hour, 10 Search requests/minute).
  * With a token: uses `Bearer` auth for higher rate limits (5,000 REST requests/hour, 30 Search requests/minute). A fine-grained Personal Access Token with **Public repositories (read-only)** is sufficient.

## MCP Host Configuration

### Claude Desktop & Cursor (`npx`)

Add this to `claude_desktop_config.json` (Claude Desktop) or `.cursor/mcp.json` (Cursor):

```json
{
  "mcpServers": {
    "github-contrib-check": {
      "command": "npx",
      "args": ["-y", "github-contrib-check-mcp"],
      "env": {
        "GITHUB_TOKEN": "github_pat_..."
      }
    }
  }
}
```

> `GITHUB_TOKEN` is optional — you can omit the `env` block for basic public repository usage.

### Claude Desktop & Cursor (Local Development)

```json
{
  "mcpServers": {
    "github-contrib-check": {
      "command": "node",
      "args": ["/path/to/github-contrib-check-mcp/dist/index.js"],
      "env": {
        "GITHUB_TOKEN": "github_pat_..."
      }
    }
  }
}
```

### OpenCode

You can add `github-contrib-check-mcp` interactively from your terminal:

```bash
opencode mcp add
```

* **Name:** `github-contrib-check`
* **Type:** `Local`
* **Command (`npx`):** `npx -y github-contrib-check-mcp`
* **Command (local dev):** `node --env-file=/path/to/github-contrib-check-mcp/.env /path/to/github-contrib-check-mcp/dist/index.js`

Or add it directly to `~/.config/opencode/opencode.json` (or `opencode.jsonc`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "github-contrib-check": {
      "type": "local",
      "command": ["npx", "-y", "github-contrib-check-mcp"],
      "enabled": true,
      "environment": {
        "GITHUB_TOKEN": "{env:GITHUB_TOKEN}"
      }
    }
  }
}
```

Verify the connection in your terminal:

```bash
opencode mcp list
```

## Example Prompts

Once connected to your MCP host (Claude Desktop, Cursor, OpenCode, etc.), you can ask:

* *"Check `owner/repo` — is there any open PR touching `src/auth/login.ts`?"*
* *"Before I start working on X in `owner/repo`, are there any open issues or PRs about this?"*
* *"Get the full details, comments, and changed files for PR #123 in `owner/repo`."*

## Local Development & Testing

```bash
npm install
npm run build
```

Create a `.env` file with `GITHUB_TOKEN=...` if you want to test locally with higher rate limits:

```bash
# Run locally with .env loaded (Node 20.6+)
npm run start:env

# Interactive visual testing with MCP Inspector
npx @modelcontextprotocol/inspector node --env-file=.env dist/index.js
```

## Publishing to npm

`package.json` is preconfigured with `bin`, `files`, and `prepublishOnly`:

```bash
npm pack --dry-run   # Inspect package contents
npm publish          # Publish to npm
```

## License

MIT
