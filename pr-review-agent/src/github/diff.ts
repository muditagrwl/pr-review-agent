import { Octokit } from "@octokit/rest";
import { DiffFile } from "../agent/types.js";

// Files that should not be reviewed
const SKIP_FILENAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "composer.lock",
  "Gemfile.lock",
  "Cargo.lock",
  "poetry.lock",
]);

const SKIP_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico", ".webp",
  ".woff", ".woff2", ".ttf", ".eot",
  ".pdf", ".zip", ".tar", ".gz",
  ".exe", ".dll", ".so", ".dylib",
  ".map",
]);

function shouldSkip(filename: string): boolean {
  const basename = filename.split("/").pop() ?? filename;
  if (SKIP_FILENAMES.has(basename)) return true;

  const ext = "." + (filename.split(".").pop() ?? "");
  if (SKIP_EXTENSIONS.has(ext)) return true;

  // Skip generated / vendor directories
  if (/^(vendor|node_modules|dist|build|\.next|\.nuxt)\//.test(filename)) return true;

  return false;
}

/**
 * Parses a unified diff patch and builds a map from diff position → actual file line number.
 *
 * In GitHub's API, inline comments need the *position* in the diff (1-indexed line counting
 * from the first `@@` hunk header). However, we want Claude to reason about actual line numbers.
 * This function builds both maps so we can translate.
 *
 * Returns: Map<actualLineNumber, diffPosition>
 */
export function buildLineMap(patch: string): Map<number, number> {
  const lineToPosition = new Map<number, number>();
  let diffPosition = 0; // counts every line in the diff output (including headers)
  let currentLine = 0; // current line number in the NEW file

  for (const line of patch.split("\n")) {
    if (line.startsWith("@@")) {
      diffPosition++;
      // Parse hunk header: @@ -old_start,old_count +new_start,new_count @@
      const match = line.match(/@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (match) {
        currentLine = parseInt(match[1], 10) - 1; // will be incremented below
      }
    } else if (line.startsWith("+")) {
      diffPosition++;
      currentLine++;
      lineToPosition.set(currentLine, diffPosition);
    } else if (line.startsWith("-")) {
      diffPosition++;
      // deleted lines don't advance the new file line counter
    } else {
      // context line
      diffPosition++;
      currentLine++;
    }
  }

  return lineToPosition;
}

export async function fetchPRFiles(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number
): Promise<DiffFile[]> {
  const { data: files } = await octokit.pulls.listFiles({
    owner,
    repo,
    pull_number: pullNumber,
    per_page: 100,
  });

  const result: DiffFile[] = [];

  for (const file of files) {
    if (shouldSkip(file.filename)) continue;
    if (!file.patch) continue; // binary file or no changes

    const lineMap = buildLineMap(file.patch);

    result.push({
      filename: file.filename,
      status: file.status as DiffFile["status"],
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch,
      lineMap,
    });
  }

  return result;
}
