import { ENV } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { logger } from "./utils/logger.js";
import app from "./app.js";
import { startReminderJob } from "./jobs/reminder.job.js";
import { startRecurringJob } from "./jobs/recurring.job.js";

async function bootstrap() {
  await connectDB();

  const server = app.listen(ENV.PORT, () => {
    logger.info(`Server running on port ${ENV.PORT} [${ENV.NODE_ENV}]`);
  });

  // Start background jobs
  startReminderJob();
  startRecurringJob();

  // ── Graceful shutdown ──────────────────────────────────────────────────────
  const shutdown = (signal) => {
    logger.info(`${signal} received — shutting down gracefully…`);
    server.close(() => {
      logger.info("HTTP server closed");
      process.exit(0);
    });

    // Force exit after 10 s if still open
    setTimeout(() => {
      logger.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  process.on("unhandledRejection", (reason) => {
    logger.error(`Unhandled Rejection: ${reason}`);
    shutdown("unhandledRejection");
  });

  process.on("uncaughtException", (err) => {
    logger.error(`Uncaught Exception: ${err.message}`);
    shutdown("uncaughtException");
  });
}

bootstrap();
