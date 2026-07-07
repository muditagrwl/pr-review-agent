import "dotenv/config";
import { buildServer } from "./server.js";

const PORT = parseInt(process.env.PORT ?? "3000", 10);
const HOST = process.env.HOST ?? "0.0.0.0";

const server = buildServer();

// Register raw body plugin — needed for HMAC signature verification
server.addContentTypeParser(
  "application/json",
  { parseAs: "buffer" },
  function (req, body, done) {
    try {
      const rawBody = body;
      const parsed = JSON.parse(body.toString("utf8"));
      // Attach raw body to request for signature verification
      (req as unknown as Record<string, unknown>).rawBody = rawBody;
      done(null, parsed);
    } catch (err) {
      done(err as Error, undefined);
    }
  }
);

async function start() {
  try {
    const address = await server.listen({ port: PORT, host: HOST });
    server.log.info(`PR Review Agent listening at ${address}`);
    server.log.info(`Webhook endpoint: ${address}/webhook`);
    server.log.info(`Health check:     ${address}/health`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
}

// Graceful shutdown
process.on("SIGTERM", async () => {
  server.log.info("Received SIGTERM — shutting down gracefully");
  await server.close();
  process.exit(0);
});

process.on("SIGINT", async () => {
  server.log.info("Received SIGINT — shutting down gracefully");
  await server.close();
  process.exit(0);
});

start();
