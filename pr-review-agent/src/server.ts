import Fastify, { FastifyRequest, FastifyReply } from "fastify";
import crypto from "crypto";
import { getInstallationOctokit } from "./github/app.js";
import { fetchPRFiles } from "./github/diff.js";
import { postReview, postErrorComment } from "./github/comments.js";
import { reviewDiff } from "./agent/reviewer.js";
import Anthropic from "@anthropic-ai/sdk";

interface PullRequestEvent {
  action: string;
  number: number;
  pull_request: {
    number: number;
    head: {
      sha: string;
    };
    base: {
      repo: {
        name: string;
        owner: {
          login: string;
        };
      };
    };
  };
  repository: {
    name: string;
    owner: {
      login: string;
    };
  };
  installation?: {
    id: number;
  };
}

function verifySignature(
  secret: string,
  body: string,
  signature: string | undefined
): boolean {
  if (!signature) return false;

  const expected = `sha256=${crypto
    .createHmac("sha256", secret)
    .update(body, "utf8")
    .digest("hex")}`;

  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expected)
    );
  } catch {
    return false;
  }
}

async function processPullRequest(
  installationId: number,
  owner: string,
  repo: string,
  pullNumber: number,
  commitSha: string
): Promise<void> {
  const octokit = await getInstallationOctokit(installationId);
  const claudeClient = new Anthropic({
    apiKey: process.env.CLAUDE_API_KEY,
  });

  let diffFiles;
  try {
    diffFiles = await fetchPRFiles(octokit, owner, repo, pullNumber);
  } catch (err) {
    await postErrorComment(octokit, owner, repo, pullNumber, err);
    throw err;
  }

  let reviewResult;
  try {
    reviewResult = await reviewDiff(claudeClient, diffFiles);
  } catch (err) {
    await postErrorComment(octokit, owner, repo, pullNumber, err);
    throw err;
  }

  await postReview(
    octokit,
    owner,
    repo,
    pullNumber,
    commitSha,
    reviewResult,
    diffFiles
  );
}

export function buildServer() {
  const server = Fastify({
    logger: true,
    // Required to read raw body for signature verification
    bodyLimit: 10 * 1024 * 1024, // 10 MB
  });

  // Health check
  server.get("/health", async (_req, reply) => {
    reply.send({ status: "ok", timestamp: new Date().toISOString() });
  });

  // GitHub webhook endpoint
  server.post(
    "/webhook",
    {
      config: { rawBody: true },
    },
    async (
      req: FastifyRequest<{ Body: string }>,
      reply: FastifyReply
    ) => {
      const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
      if (!webhookSecret) {
        req.log.error("GITHUB_WEBHOOK_SECRET not configured");
        return reply.status(500).send({ error: "Server misconfigured" });
      }

      const signature = req.headers["x-hub-signature-256"] as string | undefined;
      const rawBody = (req as unknown as { rawBody: Buffer }).rawBody?.toString("utf8") ?? JSON.stringify(req.body);

      if (!verifySignature(webhookSecret, rawBody, signature)) {
        req.log.warn({ signature }, "Invalid webhook signature");
        return reply.status(401).send({ error: "Invalid signature" });
      }

      const event = req.headers["x-github-event"] as string | undefined;
      if (event !== "pull_request") {
        return reply.status(200).send({ message: "Event ignored" });
      }

      const payload = req.body as unknown as PullRequestEvent;
      const action = payload.action;

      if (!["opened", "synchronize", "reopened"].includes(action)) {
        return reply.status(200).send({ message: "Action ignored" });
      }

      const installationId = payload.installation?.id;
      if (!installationId) {
        req.log.error("No installation ID in payload");
        return reply.status(400).send({ error: "Missing installation ID" });
      }

      const owner =
        payload.pull_request.base.repo.owner.login ??
        payload.repository.owner.login;
      const repo =
        payload.pull_request.base.repo.name ?? payload.repository.name;
      const pullNumber = payload.pull_request.number;
      const commitSha = payload.pull_request.head.sha;

      // Respond 200 immediately — GitHub has a 10s timeout
      reply.status(200).send({ message: "Review queued" });

      // Process async after responding
      processPullRequest(installationId, owner, repo, pullNumber, commitSha).catch(
        (err) => {
          req.log.error({ err, owner, repo, pullNumber }, "Failed to process PR review");
        }
      );
    }
  );

  return server;
}
