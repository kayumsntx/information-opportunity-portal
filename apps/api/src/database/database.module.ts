import { Global, Logger, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MONGOOSE_MODELS } from './schemas/index.js';

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      useFactory: () => {
        const logger = new Logger('DatabaseModule');
        const uri = process.env.MONGODB_URI;
        if (!uri) {
          logger.warn(
            'MONGODB_URI is not set; falling back to local mongodb://localhost:27017/infoportdb',
          );
        }
        return {
          uri: uri || 'mongodb://localhost:27017/infoportdb',
          serverSelectionTimeoutMS: 10000,
        };
      },
    }),
    MongooseModule.forFeature(MONGOOSE_MODELS),
  ],
  exports: [MongooseModule],
})
export class DatabaseModule {}
