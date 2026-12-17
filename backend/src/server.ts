import Fastify from 'fastify';
import { buildApp, loggerOptions } from './app';
import { loadConfig } from './config/env';
import { buildContainer } from './container';

async function main(): Promise<void> {
  const config = loadConfig();
  // A bare Fastify instance just to get a configured pino logger for the container.
  const logger = Fastify({ logger: loggerOptions(config) }).log;
  const container = buildContainer(config, logger);
  const app = await buildApp(container, logger);

  container.reaper.start(config.REAPER_INTERVAL_SECONDS);
  await container.reaper.sweep().catch((error: unknown) => logger.error({ err: error }, 'initial reaper sweep failed'));

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    container.reaper.stop();
    await app.close(); // stop accepting HTTP
    await container.dispatcher.drain(8_000); // let in-flight runs finish; reaper covers the rest
    await container.dbHandle.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ port: config.PORT, host: config.HOST });
  logger.info({ provider: config.LLM_PROVIDER, model: config.LLM_MODEL, sources: config.LISTING_SOURCES }, 'ListingLift API ready');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
