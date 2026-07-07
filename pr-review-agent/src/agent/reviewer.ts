import Anthropic from "@anthropic-ai/sdk";
import { ReviewComment, ReviewResult, DiffFile } from "./types.js";
import { chunkDiffFiles, buildReviewPrompt } from "./prompt.js";

const REVIEW_TOOL: Anthropic.Tool = {
  name: "submit_review_comments",
  description:
    "Submit code review comments for the pull request diff. Call this once with all findings.",
  input_schema: {
    type: "object",
    properties: {
      comments: {
        type: "array",
        description: "List of review comments. Empty array if no issues found.",
        items: {
          type: "object",
          properties: {
            file: {
              type: "string",
              description: "The filename being commented on (relative path)",
            },
            line: {
              type: "number",
              description: "The line number in the file (absolute, not diff position)",
            },
            severity: {
              type: "string",
              enum: ["error", "warning", "suggestion"],
              description:
                "error=must fix, warning=should fix, suggestion=optional",
            },
            comment: {
              type: "string",
              description:
                "The review comment. Explain why it's a problem and how to fix it.",
            },
          },
          required: ["file", "line", "severity", "comment"],
        },
      },
    },
    required: ["comments"],
  },
};

function generateSummary(comments: ReviewComment[]): {
  summary: string;
  verdict: ReviewResult["verdict"];
} {
  const errors = comments.filter((c) => c.severity === "error").length;
  const warnings = comments.filter((c) => c.severity === "warning").length;
  const suggestions = comments.filter((c) => c.severity === "suggestion").length;

  let verdict: ReviewResult["verdict"];
  if (errors > 0) {
    verdict = "critical";
  } else if (warnings > 0) {
    verdict = "needs_changes";
  } else {
    verdict = "approved";
  }

  const icon = verdict === "approved" ? "✅" : verdict === "needs_changes" ? "⚠️" : "❌";

  const lines = [
    `## ${icon} AI Code Review Summary`,
    "",
    "| Severity | Count |",
    "|----------|-------|",
    `| 🔴 Error | ${errors} |`,
    `| 🟡 Warning | ${warnings} |`,
    `| 🔵 Suggestion | ${suggestions} |`,
    "",
  ];

  if (errors > 0) {
    lines.push(
      "**Verdict:** This PR has critical issues that must be fixed before merging."
    );
  } else if (warnings > 0) {
    lines.push(
      "**Verdict:** This PR has warnings that should be addressed before merging."
    );
  } else if (suggestions > 0) {
    lines.push(
      "**Verdict:** This PR looks good! A few optional suggestions were left inline."
    );
  } else {
    lines.push(
      "**Verdict:** This PR looks great! No issues found. 🎉"
    );
  }

  lines.push(
    "",
    "_Reviewed by [PR Review Agent](https://github.com/marketplace) powered by Claude AI_"
  );

  return { summary: lines.join("\n"), verdict };
}

export async function reviewDiff(
  client: Anthropic,
  files: DiffFile[]
): Promise<ReviewResult> {
  const chunks = chunkDiffFiles(files);

  if (chunks.length === 0) {
    const { summary, verdict } = generateSummary([]);
    return {
      comments: [],
      summary,
      verdict,
      errorCount: 0,
      warningCount: 0,
      suggestionCount: 0,
    };
  }

  const allComments: ReviewComment[] = [];

  for (const chunk of chunks) {
    const prompt = buildReviewPrompt(chunk);

    const response = await client.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 4096,
      tools: [REVIEW_TOOL],
      tool_choice: { type: "any" },
      messages: [{ role: "user", content: prompt }],
    });

    for (const block of response.content) {
      if (block.type === "tool_use" && block.name === "submit_review_comments") {
        const input = block.input as { comments: ReviewComment[] };
        if (Array.isArray(input.comments)) {
          // Validate each comment has a matching file in this chunk
          const chunkFiles = new Set(chunk.files.map((f) => f.filename));
          const valid = input.comments.filter((c) => {
            if (!chunkFiles.has(c.file)) return false;
            if (typeof c.line !== "number" || c.line < 1) return false;
            if (!["error", "warning", "suggestion"].includes(c.severity)) return false;
            if (!c.comment || c.comment.trim().length === 0) return false;
            return true;
          });
          allComments.push(...valid);
        }
      }
    }
  }

  const errorCount = allComments.filter((c) => c.severity === "error").length;
  const warningCount = allComments.filter((c) => c.severity === "warning").length;
  const suggestionCount = allComments.filter((c) => c.severity === "suggestion").length;

  const { summary, verdict } = generateSummary(allComments);

  return {
    comments: allComments,
    summary,
    verdict,
    errorCount,
    warningCount,
    suggestionCount,
  };
}
