import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuditModule } from './common/audit/audit.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { AuthModule } from './modules/auth/auth.module';
import { RbacModule } from './modules/rbac/rbac.module';
import { CoachesModule } from './modules/coaches/coaches.module';
import { TraineesModule } from './modules/trainees/trainees.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { CheckInsModule } from './modules/check-ins/check-ins.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ClosingsModule } from './modules/closings/closings.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { HrModule } from './modules/hr/hr.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { CmsModule } from './modules/cms/cms.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { LeadsModule } from './modules/leads/leads.module';
import { DisciplinesModule } from './modules/disciplines/disciplines.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuditModule,
    AuthModule,
    RbacModule,
    CoachesModule,
    TraineesModule,
    SubscriptionsModule,
    CheckInsModule,
    PaymentsModule,
    ClosingsModule,
    ExpensesModule,
    HrModule,
    BookingsModule,
    CmsModule,
    AuditLogsModule,
    UploadsModule,
    LeadsModule,
    DisciplinesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
