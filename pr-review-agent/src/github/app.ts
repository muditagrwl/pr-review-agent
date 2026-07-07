import { App } from "@octokit/app";
import { Octokit } from "@octokit/rest";

let githubApp: App | null = null;

export function getGitHubApp(): App {
  if (githubApp) return githubApp;

  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_PRIVATE_KEY;

  if (!appId || !privateKey) {
    throw new Error(
      "Missing GITHUB_APP_ID or GITHUB_PRIVATE_KEY environment variables"
    );
  }

  // Private key may be stored with escaped newlines in env
  const normalizedKey = privateKey.replace(/\\n/g, "\n");

  githubApp = new App({
    appId: parseInt(appId, 10),
    privateKey: normalizedKey,
  });

  return githubApp;
}

export async function getInstallationOctokit(
  installationId: number
): Promise<Octokit> {
  const app = getGitHubApp();
  const octokit = await app.getInstallationOctokit(installationId);
  return octokit as unknown as Octokit;
}
