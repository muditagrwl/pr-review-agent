import { Octokit } from "@octokit/rest";
import { ReviewResult, ReviewComment, DiffFile } from "../agent/types.js";

const SEVERITY_PREFIX: Record<ReviewComment["severity"], string> = {
  error: "🔴 **[Error]**",
  warning: "🟡 **[Warning]**",
  suggestion: "🔵 **[Suggestion]**",
};

function formatInlineComment(comment: ReviewComment): string {
  return `${SEVERITY_PREFIX[comment.severity]} ${comment.comment}

_— AI Review Agent_`;
}

export async function postReview(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
  commitSha: string,
  result: ReviewResult,
  diffFiles: DiffFile[]
): Promise<void> {
  // Build a lookup: filename → lineMap
  const fileMap = new Map<string, DiffFile>();
  for (const f of diffFiles) {
    fileMap.set(f.filename, f);
  }

  // Build inline comment objects, translating line numbers → diff positions
  type GitHubReviewComment = {
    path: string;
    position: number;
    body: string;
  };

  const inlineComments: GitHubReviewComment[] = [];

  for (const comment of result.comments) {
    const file = fileMap.get(comment.file);
    if (!file) continue;

    const position = file.lineMap.get(comment.line);
    if (!position) {
      // Line not found in diff — skip (can't post comment on unchanged line)
      continue;
    }

    inlineComments.push({
      path: comment.file,
      position,
      body: formatInlineComment(comment),
    });
  }

  // Determine review event
  const event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT" =
    result.verdict === "approved"
      ? "APPROVE"
      : result.verdict === "critical"
      ? "REQUEST_CHANGES"
      : "COMMENT";

  // Post the review (inline comments + body)
  await octokit.pulls.createReview({
    owner,
    repo,
    pull_number: pullNumber,
    commit_id: commitSha,
    body: result.summary,
    event,
    comments: inlineComments,
  });
}

export async function postErrorComment(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
  error: unknown
): Promise<void> {
  const message =
    error instanceof Error ? error.message : "An unknown error occurred";

  await octokit.issues.createComment({
    owner,
    repo,
    issue_number: pullNumber,
    body: `## ⚠️ AI Review Agent Error\n\nFailed to complete the review: \`${message}\`\n\nPlease check the agent logs or try re-triggering by pushing a new commit.`,
  });
}
