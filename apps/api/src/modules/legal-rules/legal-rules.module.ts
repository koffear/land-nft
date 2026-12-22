import { Global, Module } from '@nestjs/common';
import { LegalRulesRepository } from './legal-rules.repository.js';
import { LegalRuleService } from './legal-rules.service.js';

@Global()
@Module({ providers: [LegalRuleService, LegalRulesRepository], exports: [LegalRuleService] })
export class LegalRulesModule {}
