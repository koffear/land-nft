import { createDatabase } from '@land/db';
import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { GatewayClient } from '../gateways/gateway-client.js';
import {
  MockBankGateway,
  MockIdentityProvider,
  MockLandInformationSystem,
  MockTaxAuthority,
} from '../gateways/mock-connectors.js';
import {
  BANK_GATEWAY,
  IDENTITY_PROVIDER,
  LAND_INFORMATION_SYSTEM,
  TAX_AUTHORITY,
} from '../gateways/ports.js';
import { AccessGuard } from './access.js';
import { AuditService } from './audit.service.js';
import { ChainService } from './chain.service.js';
import type { ApiEnv } from './env.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';
import { IpfsStore } from './ipfs-store.js';
import { ProblemFilter } from './problem.filter.js';
import { RateLimiter } from './rate-limit.js';
import { SessionService } from './session.service.js';
import { SiweService } from './siwe.service.js';
import { DATABASE, type Database, ENV } from './tokens.js';
import { VaultService } from './vault.service.js';
import { WalletDirectory } from './wallet-directory.js';

const SHARED = [
  AuditService,
  ChainService,
  GatewayClient,
  IpfsStore,
  RateLimiter,
  SessionService,
  SiweService,
  VaultService,
  WalletDirectory,
];

class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}

@Global()
@Module({})
export class CoreModule {
  static forRoot(env: ApiEnv): DynamicModule {
    const ports = [
      { provide: IDENTITY_PROVIDER, useClass: MockIdentityProvider },
      { provide: BANK_GATEWAY, useClass: MockBankGateway },
      { provide: LAND_INFORMATION_SYSTEM, useClass: MockLandInformationSystem },
      { provide: TAX_AUTHORITY, useClass: MockTaxAuthority },
    ];
    return {
      module: CoreModule,
      providers: [
        { provide: ENV, useValue: env },
        // land_api cannot write what only the indexer may (rule 1, migration 0007).
        { provide: DATABASE, useFactory: () => createDatabase(env.DATABASE_URL, 'land_api') },
        DatabaseLifecycle,
        ...SHARED,
        ...ports,
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: ProblemFilter },
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
      ],
      exports: [ENV, DATABASE, ...SHARED, ...ports.map((port) => port.provide)],
    };
  }
}
