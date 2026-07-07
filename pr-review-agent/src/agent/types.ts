export type Severity = "error" | "warning" | "suggestion";

export interface ReviewComment {
  file: string;
  line: number;
  severity: Severity;
  comment: string;
}

export interface ReviewResult {
  comments: ReviewComment[];
  summary: string;
  verdict: "approved" | "needs_changes" | "critical";
  errorCount: number;
  warningCount: number;
  suggestionCount: number;
}

export interface DiffFile {
  filename: string;
  status: "added" | "removed" | "modified" | "renamed" | "copied" | "changed" | "unchanged";
  additions: number;
  deletions: number;
  patch?: string;
  /** Maps hunk line numbers (position in diff) to actual file line numbers */
  lineMap: Map<number, number>;
}

export interface DiffChunk {
  files: DiffFile[];
  tokenEstimate: number;
}
