import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import contentParser from '@fastify/multipart'; 

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter()
  );

  await app.register(contentParser, {
    limits: {
      fieldNameSize: 256,
      fieldSize: 1024 * 1024,
      fields: 20,
      fileSize: 20 * 1024 * 1024 * 1024,
      files: 100,
      headerPairs: 200,
    },
  });

  app.enableCors({
    origin: process.env.FRONTEND_URL,
    allowedHeaders: ['Content-Type', 'Authorization', 'Range'],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });
  
  await app.listen(3000, '0.0.0.0');
}
bootstrap();