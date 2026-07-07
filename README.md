# AI-Powered GitHub PR Review Agent

An AI-powered GitHub Pull Request Review Agent that automatically reviews pull requests using Claude AI and posts intelligent inline review comments directly on GitHub.

---

## Features

- Automated Pull Request Reviews
- AI-generated code review comments
- GitHub App integration
- Webhook-based event handling
- Docker support
- Railway deployment support
- Secure environment variable management

---

## Tech Stack

- TypeScript
- Node.js
- Express.js
- GitHub Apps API
- Claude API (Anthropic)
- Docker
- Railway

---

## Project Structure

```
src/
 ├── agent/
 │    ├── reviewer.ts
 │    ├── prompt.ts
 │    └── types.ts
 │
 ├── github/
 │    ├── app.ts
 │    ├── comments.ts
 │    └── diff.ts
 │
 ├── index.ts
 └── server.ts
```

---

## Installation

```bash
git clone https://github.com/muditagrwl/pr-review-agent.git

cd pr-review-agent

npm install

npm run dev
```

---

## Environment Variables

Create a `.env` file and configure:

```
GITHUB_APP_ID=
GITHUB_PRIVATE_KEY=
GITHUB_WEBHOOK_SECRET=
CLAUDE_API_KEY=
```

---

## Future Improvements

- Review history dashboard
- Multi-model AI support
- Review severity classification
- Performance analytics
- GitHub Actions integration

---

## License

MIT License
