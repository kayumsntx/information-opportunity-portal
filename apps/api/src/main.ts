import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import express from 'express';
import helmet from 'helmet';
import type { Request, Response, NextFunction } from 'express';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { getJwtSecret } from './auth/constants/jwt.config.js';

async function bootstrap() {
  // Validate critical security configuration before accepting traffic
  getJwtSecret();

  const app = await NestFactory.create(AppModule);

  // Request Body Size Limits
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Correlation ID Middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    const cid = (req.headers['x-correlation-id'] as string) || randomUUID();
    req.headers['x-correlation-id'] = cid;
    res.setHeader('x-correlation-id', cid);
    next();
  });

  // Security Headers
  app.use(helmet());

  // Global Production-Safe Exception Filter
  app.useGlobalFilters(new AllExceptionsFilter());

  // Input Validation & Transformation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // CORS Configuration (supports comma-separated FRONTEND_URL origins)
  const frontendUrl = process.env.FRONTEND_URL;
  const configuredOrigins = frontendUrl
    ? frontendUrl.split(',').map((o) => o.trim()).filter(Boolean)
    : [];
  const allowedOrigins = Array.from(new Set([...configuredOrigins, 'http://localhost:3000']));

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  // Swagger Documentation (disabled in production unless explicitly enabled)
  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Information & Opportunity Portal API')
      .setDescription(
        'REST API documentation for Information & Opportunity Portal backend',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  // Start HTTP Server
  const port = process.env.PORT ?? 3001;
  await app.listen(port, '0.0.0.0');

  console.log(`API running at http://0.0.0.0:${port}`);
  console.log(`Swagger documentation available at http://0.0.0.0:${port}/api/docs`);
}

void bootstrap();
