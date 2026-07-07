# PR Review Agent

A GitHub App that automatically reviews pull requests using **Claude AI** — posting inline comments on problematic lines, just like a senior engineer would.

## Features

- **Inline comments** on exact diff lines (bugs, security issues, code quality, performance)
- **Severity levels**: 🔴 Error / 🟡 Warning / 🔵 Suggestion
- **Summary comment** with verdict: ✅ Approved / ⚠️ Needs Changes / ❌ Critical
- **Smart chunking** for large PRs (50+ files)
- **Security-first**: skips generated files, verifies webhook signatures

---

## Quick Start

### 1. Register a GitHub App

1. Go to **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**
2. Fill in:
   - **App name**: `pr-review-agent` (or your preferred name)
   - **Homepage URL**: your deployment URL
   - **Webhook URL**: `https://your-domain.com/webhook`
   - **Webhook secret**: generate a random string (`openssl rand -hex 32`)
3. **Permissions** (Repository):
   - Contents: Read
   - Pull requests: Read & Write
   - Issues: Write (for error comments)
4. **Subscribe to events**: `Pull request`
5. Click **Create GitHub App**
6. Generate a **Private Key** and download the `.pem` file

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env`:
```env
GITHUB_APP_ID=<your app ID from GitHub>
GITHUB_PRIVATE_KEY="$(cat your-app.pem | tr '\n' '|' | sed 's/|/\\n/g')"
GITHUB_WEBHOOK_SECRET=<the secret you set in step 1>
CLAUDE_API_KEY=<your Anthropic API key>
```

### 3. Run Locally (with ngrok for testing)

```bash
npm install
npm run dev
```

In another terminal:
```bash
ngrok http 3000
# Copy the https URL and update your GitHub App's webhook URL
```

### 4. Deploy to Railway

[![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/new)

1. Fork this repo
2. Connect to Railway
3. Add environment variables from `.env.example`
4. Deploy — Railway auto-detects the Dockerfile

Update your GitHub App's webhook URL to the Railway deployment URL.

### 5. Install on Repos

- Go to your GitHub App page → **Install App**
- Choose the repos to grant access
- Every new PR will now be auto-reviewed!

---

## Testing

### Test webhook signature verification

```bash
# Valid signature (should return 200)
SECRET="your_webhook_secret"
BODY='{"action":"opened"}'
SIG="sha256=$(echo -n "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/.* //')"
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -H "x-github-event: pull_request" \
  -H "x-hub-signature-256: $SIG" \
  -d "$BODY"

# Invalid signature (should return 401)
curl -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -H "x-github-event: pull_request" \
  -H "x-hub-signature-256: sha256=invalid" \
  -d "$BODY"
```

### Test with a real PR

1. Open a PR with intentional bugs in a test repo where the app is installed
2. Check the PR — inline comments should appear within ~30 seconds
3. For large PRs (50+ files), verify comments still appear (chunking test)

---

## Architecture

```
GitHub PR event (opened/synchronize/reopened)
      │
      ▼
Webhook Server (Fastify)
  - Verify HMAC-SHA256 signature
  - Respond 200 immediately
      │
      ▼  (async)
PR Diff Fetcher (Octokit)
  - GET /repos/{owner}/{repo}/pulls/{n}/files
  - Parse unified diff, build line number maps
  - Skip binary/generated files
      │
      ▼
Review Orchestrator
  - Chunk large diffs (~4000 tokens/chunk)
  - Build structured prompt
      │
      ▼
Claude AI (claude-opus-4-6)
  - Structured tool use: submit_review_comments
  - Returns [{file, line, severity, comment}]
      │
      ▼
Comment Poster (Octokit)
  - POST /repos/{owner}/{repo}/pulls/{n}/reviews
  - Inline comments on exact diff positions
  - Summary comment with verdict
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `GITHUB_APP_ID` | ✅ | Your GitHub App's numeric ID |
| `GITHUB_PRIVATE_KEY` | ✅ | RSA private key (PEM format, `\n` escaped) |
| `GITHUB_WEBHOOK_SECRET` | ✅ | Secret set when creating the GitHub App |
| `CLAUDE_API_KEY` | ✅ | Anthropic API key |
| `PORT` | ❌ | Server port (default: `3000`) |
| `HOST` | ❌ | Bind address (default: `0.0.0.0`) |

---

## License

MIT
