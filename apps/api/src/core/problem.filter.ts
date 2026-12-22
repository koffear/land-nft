import { DomainError } from '@land/domain';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { isUniqueViolation } from './database-errors.js';
import { log } from './log.js';
import type { ApiRequest } from './request.js';

/** RFC 9457 problem details with a stable `code`; messages never echo personal data (rule 6). */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<ApiRequest>();
    const response = http.getResponse<Response>();
    let status = 500;
    let code = 'INTERNAL';
    let title = 'Lỗi hệ thống, vui lòng thử lại sau';
    let detail: Record<string, string> | undefined;
    if (error instanceof DomainError) {
      ({ status, code, message: title, detail } = error);
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      code = status === 404 ? 'NOT_FOUND' : status === 400 ? 'INVALID_INPUT' : 'HTTP_ERROR';
      title = status === 404 ? 'Không có đường dẫn này' : 'Yêu cầu không hợp lệ';
    } else if (isUniqueViolation(error)) {
      // Office numbers (notarial, dossier, notice, bank ref) are unique per office: a typo or a reuse, not a fault.
      status = 409;
      code = 'CONFLICT';
      title = 'Số hiệu này đã dùng cho hồ sơ khác, kiểm tra lại số đã nhập';
      // Only the constraint name: the error detail would carry the duplicated values (rule 6).
      log('warn', 'Trùng khóa duy nhất', {
        requestId: request.requestId,
        path: request.path,
        constraint: error.constraint ?? null,
      });
    } else {
      log('error', 'Lỗi không xử lý được', {
        requestId: request.requestId,
        path: request.path,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    response
      .status(status)
      .type('application/problem+json')
      .json({
        type: `urn:land:${code}`,
        title,
        status,
        code,
        ...(detail && { detail }),
        requestId: request.requestId,
      });
  }
}
