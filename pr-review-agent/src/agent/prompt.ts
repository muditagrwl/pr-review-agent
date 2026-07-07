import { DiffFile, DiffChunk } from "./types.js";

const MAX_TOKENS_PER_CHUNK = 4000;
// Rough estimate: 1 token ≈ 4 chars
const CHARS_PER_TOKEN = 4;

// Files to skip — generated, lock files, binaries
const SKIP_PATTERNS = [
  /package-lock\.json$/,
  /yarn\.lock$/,
  /pnpm-lock\.yaml$/,
  /\.lock$/,
  /\.min\.js$/,
  /\.min\.css$/,
  /dist\//,
  /build\//,
  /\.generated\./,
  /\.pb\.go$/,
  /\.pb\.ts$/,
  /migrations?\//,
  /\.snap$/,
];

export function shouldSkipFile(filename: string): boolean {
  return SKIP_PATTERNS.some((pattern) => pattern.test(filename));
}

export function chunkDiffFiles(files: DiffFile[]): DiffChunk[] {
  const reviewable = files.filter(
    (f) => !shouldSkipFile(f.filename) && f.patch && f.additions > 0
  );

  const chunks: DiffChunk[] = [];
  let current: DiffFile[] = [];
  let currentTokens = 0;

  for (const file of reviewable) {
    const fileTokens = Math.ceil((file.patch?.length ?? 0) / CHARS_PER_TOKEN);
    if (current.length > 0 && currentTokens + fileTokens > MAX_TOKENS_PER_CHUNK) {
      chunks.push({ files: current, tokenEstimate: currentTokens });
      current = [];
      currentTokens = 0;
    }
    current.push(file);
    currentTokens += fileTokens;
  }

  if (current.length > 0) {
    chunks.push({ files: current, tokenEstimate: currentTokens });
  }

  return chunks;
}

export function buildReviewPrompt(chunk: DiffChunk): string {
  const diffText = chunk.files
    .map((f) => {
      return `### File: ${f.filename} (${f.additions} additions, ${f.deletions} deletions)\n\`\`\`diff\n${f.patch}\n\`\`\``;
    })
    .join("\n\n");

  return `You are a senior software engineer reviewing a pull request. Carefully analyze the following diff and identify issues.

Review for:
1. **Bugs and logic errors** — off-by-one, null dereference, wrong conditions, race conditions
2. **Security vulnerabilities** — SQL injection, XSS, exposed secrets, insecure deserialization, OWASP Top 10
3. **Code quality** — poor naming, high complexity, missing error handling, code duplication
4. **Performance issues** — N+1 queries, unnecessary allocations, blocking I/O in async contexts

Rules:
- Only comment on **new lines** (lines starting with \`+\` in the diff)
- Be specific — explain exactly WHY it is a problem and HOW to fix it
- Skip minor style preferences unless they cause real issues
- Use severity levels:
  - \`error\`: must fix before merging (bugs, security issues)
  - \`warning\`: should fix (potential bugs, bad practices)
  - \`suggestion\`: optional improvement (readability, minor optimizations)
- If a file looks correct, do not comment on it
- Provide the exact **line number** in the final file (not the diff position)

${diffText}

Call the \`submit_review_comments\` tool with your findings. If there are no issues, call it with an empty comments array.`;
}
