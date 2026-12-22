import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '../../core/tokens.js';

@Injectable()
export class NotarizationRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** One record per deal and kind; asking again with the same document returns the same record. */
  async upsert(values: {
    dealId: string;
    organizationId: string;
    userId: string;
    kind: 'TRANSFER_CONTRACT' | 'CANCELLATION';
    notarialNo: string;
    form: 'PAPER' | 'E_DIRECT' | 'E_ONLINE';
    documentId: string;
  }): Promise<boolean> {
    const existing = await this.db
      .selectFrom('notarizations')
      .select('document_id')
      .where('deal_id', '=', values.dealId)
      .where('kind', '=', values.kind)
      .executeTakeFirst();
    if (existing) return existing.document_id === values.documentId;
    await this.db
      .insertInto('notarizations')
      .values({
        deal_id: values.dealId,
        notary_org_id: values.organizationId,
        notary_user_id: values.userId,
        kind: values.kind,
        notarial_no: values.notarialNo,
        form: values.form,
        document_id: values.documentId,
        notarized_at: new Date(),
      })
      .execute();
    return true;
  }
}
