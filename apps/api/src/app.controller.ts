import { Controller, Get, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { SkipThrottle } from '@nestjs/throttler';
import type { Connection } from 'mongoose';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  @SkipThrottle()
  async getHealth() {
    if (!this.connection) {
      return {
        status: 'ok',
        database: 'not_configured',
        provider: 'mongodb',
        timestamp: new Date().toISOString(),
      };
    }

    try {
      if (this.connection.readyState !== 1 || !this.connection.db) {
        throw new Error(`MongoDB connection readyState=${this.connection.readyState}`);
      }
      await this.connection.db.admin().ping();
      return {
        status: 'ok',
        database: 'connected',
        provider: 'mongodb',
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'disconnected',
        provider: 'mongodb',
        timestamp: new Date().toISOString(),
      });
    }
  }
}
