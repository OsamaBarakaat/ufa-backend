import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

type RequestHandler = (req: unknown, res: unknown) => unknown;

let serverPromise: Promise<RequestHandler> | null = null;

async function getServer(): Promise<RequestHandler> {
  if (!serverPromise) {
    serverPromise = (async () => {
      const app = await NestFactory.create(AppModule);
      configureApp(app);
      await app.init();
      return app.getHttpAdapter().getInstance() as RequestHandler;
    })();
  }
  return serverPromise;
}

export default async function handler(req: unknown, res: unknown): Promise<unknown> {
  const server = await getServer();
  return server(req, res);
}
