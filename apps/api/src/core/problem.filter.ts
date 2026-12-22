import { DomainError } from '@land/domain';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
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
