import { type DynamicModule, Module } from '@nestjs/common';
import { CoreModule } from './core/core.module.js';
import type { ApiEnv } from './core/env.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AmlModule } from './modules/aml/aml.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ChangesModule } from './modules/changes/changes.module.js';
import { DealsModule } from './modules/deals/deals.module.js';
import { DisputesModule } from './modules/disputes/disputes.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { IdentityModule } from './modules/identity/identity.module.js';
import { LegalRulesModule } from './modules/legal-rules/legal-rules.module.js';
import { ListingsModule } from './modules/listings/listings.module.js';
import { NotarizationModule } from './modules/notarization/notarization.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { ParcelsModule } from './modules/parcels/parcels.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { PrivacyModule } from './modules/privacy/privacy.module.js';
import { RegistrationModule } from './modules/registration/registration.module.js';
import { RestrictionsModule } from './modules/restrictions/restrictions.module.js';
import { SharingModule } from './modules/sharing/sharing.module.js';
import { TaxModule } from './modules/tax/tax.module.js';
import { TxModule } from './modules/tx/tx.module.js';

/** The twenty modules of prompt 9.1. */
export const FEATURE_MODULES = [
  LegalRulesModule,
  AuthModule,
  IdentityModule,
  ParcelsModule,
  SharingModule,
  ChangesModule,
  RestrictionsModule,
  DocumentsModule,
  ListingsModule,
  DealsModule,
  PaymentsModule,
  NotarizationModule,
  TaxModule,
  RegistrationModule,
  DisputesModule,
  PrivacyModule,
  AmlModule,
  NotificationsModule,
  AdminModule,
  TxModule,
];

@Module({})
export class AppModule {
  static forRoot(env: ApiEnv): DynamicModule {
    return { module: AppModule, imports: [CoreModule.forRoot(env), ...FEATURE_MODULES] };
  }
}
