import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { ensureAdminFromEnv } from './utils/bootstrapAdmin';

async function bootstrap() {
  await ensureAdminFromEnv();
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`🍡 Mochi Money API running at http://localhost:${env.port}`);
    console.log(`📚 Swagger Docs available at http://localhost:${env.port}/api-docs`);
  });

  const shutdown = async () => {
    console.log('Shutting down Mochi Money API...');
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap();
