import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

logger.info({ env: env.NODE_ENV }, "QUESTRA worker process initialized (BullMQ queues will be registered in Phase 1)");
