import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    if (process.env.SKIP_DB_CONNECT !== 'true') {
      await this.$connect().catch(() => {
        // Allow app boot in environments where DB is not yet running
      });
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
