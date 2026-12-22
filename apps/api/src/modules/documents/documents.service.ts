import { documentHash, newSalt } from '@land/chain';
import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Hex, bytesToHex } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import { IpfsStore } from '../../core/ipfs-store.js';
import { toBytes, toHex } from '../../core/records.js';
import type { Principal } from '../../core/request.js';
import { VaultService } from '../../core/vault.service.js';
import { sniffMime } from './content-type.js';
import { DocumentsRepository } from './documents.repository.js';

/** 50 MiB, the limit of prompt 7.3 rule 12 and of the documents_size_limit constraint. */
const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(DocumentsRepository) private readonly repository: DocumentsRepository,
    @Inject(VaultService) private readonly vault: VaultService,
    @Inject(IpfsStore) private readonly ipfs: IpfsStore,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async upload(
    principal: Principal,
    body: { kind: string; contentBase64: string; containsPersonalData: boolean },
  ) {
    const content = Buffer.from(body.contentBase64, 'base64');
    if (content.length === 0 || content.length > MAX_DOCUMENT_BYTES) {
      throw new DomainError('INVALID_INPUT', 'Tài liệu phải từ 1 byte đến 50 MB');
    }
    const mime = sniffMime(content);
    if (!mime) throw new DomainError('INVALID_INPUT', 'Chỉ nhận PDF, PNG hoặc JPEG');
    return this.store(principal.userId, body.kind, content, mime, body.containsPersonalData);
  }

  /** Every file is encrypted with its own key before it reaches IPFS, personal data or not. */
  async store(
    uploadedBy: string,
    kind: string,
    content: Buffer,
    mime: string,
    containsPersonalData: boolean,
  ) {
    const salt = newSalt();
    const hash = documentHash(salt, content);
    const { ciphertext, wrappedKey } = this.vault.sealDocument(content);
    const id = await this.repository.insert({
      kind,
      storage_uri: await this.ipfs.add(ciphertext),
      content_hash: toBytes(hash),
      salt: toBytes(salt),
      key_id: wrappedKey,
      mime,
      size_bytes: String(content.length),
      contains_personal_data: containsPersonalData,
      uploaded_by: uploadedBy,
    });
    return { id, contentHash: hash };
  }

  /** The hash recomputed from the stored file must equal the one recorded at upload (prompt 9.4). */
  async download(principal: Principal, id: string, ip: string | undefined) {
    const document = await this.repository.byId(id);
    if (!document || !(await this.repository.canRead(id, principal)))
      throw new DomainError('NOT_FOUND', 'Không có tài liệu này');
    if (!document.key_id) throw new DomainError('NOT_FOUND', 'Tài liệu đã bị xóa theo yêu cầu');
    const content = this.vault.openDocument(
      await this.ipfs.get(document.storage_uri),
      document.key_id,
    );
    if (documentHash(toHex(document.salt), content) !== toHex(document.content_hash)) {
      throw new DomainError('DOCUMENT_TAMPERED', 'Tài liệu không khớp dấu vân tay lúc tải lên');
    }
    if (document.contains_personal_data) {
      await this.audit.readPersonalData(
        principal,
        'documents',
        id,
        'Xem tài liệu có dữ liệu cá nhân',
        ip,
      );
    }
    return {
      id,
      kind: document.kind,
      mime: document.mime,
      contentBase64: content.toString('base64'),
      contentHash: toHex(document.content_hash),
    };
  }

  /** A document used as evidence must be one the actor uploaded: no one signs with another person's file. */
  async evidence(principal: Principal, id: string): Promise<{ id: string; hash: Hex }> {
    const document = await this.repository.byId(id);
    if (document?.uploaded_by !== principal.userId)
      throw new DomainError('NOT_FOUND', 'Không có tài liệu này trong số bạn đã tải lên');
    return { id, hash: bytesToHex(document.content_hash) };
  }
}
