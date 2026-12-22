import { RequestMethod, type Type } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum.js';
import type { z } from 'zod';
import { ACCESS, type Access } from './access.js';

export interface RouteEntry {
  method: string;
  /** Express style, e.g. /deals/:id/tx-requests. */
  path: string;
  access: Access | undefined;
  controller: string;
  handler: string;
  body?: z.ZodType;
  query?: z.ZodType;
}

interface ParamMetadata {
  schema?: z.ZodType;
}

const join = (...parts: string[]) =>
  `/${parts
    .map((part) => part.replace(/^\/|\/$/g, ''))
    .filter(Boolean)
    .join('/')}`;

function schemaOf(controller: Type, handler: string, type: RouteParamtypes): z.ZodType | undefined {
  const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, handler) ?? {}) as Record<
    string,
    ParamMetadata
  >;
  const entry = Object.entries(args).find(([key]) => key.startsWith(`${type}:`));
  return entry?.[1].schema;
}

/** Every HTTP route with its declared access and Zod schemas, read from decorator metadata only. */
export function listRoutes(controllers: readonly Type[]): RouteEntry[] {
  return controllers.flatMap((controller) => {
    const base = String(Reflect.getMetadata('path', controller) ?? '');
    const prototype = controller.prototype as Record<string, unknown>;
    return Object.getOwnPropertyNames(prototype).flatMap((handler) => {
      const target = prototype[handler];
      if (typeof target !== 'function') return [];
      const path: unknown = Reflect.getMetadata('path', target);
      const method: unknown = Reflect.getMetadata('method', target);
      if (typeof path !== 'string' || typeof method !== 'number') return [];
      const body = schemaOf(controller, handler, RouteParamtypes.BODY);
      const query = schemaOf(controller, handler, RouteParamtypes.QUERY);
      return [
        {
          method: RequestMethod[method] ?? 'GET',
          path: join(base, path),
          access: Reflect.getMetadata(ACCESS, target) as Access | undefined,
          controller: controller.name,
          handler,
          ...(body && { body }),
          ...(query && { query }),
        },
      ];
    });
  });
}

export function assertAccessDeclared(routes: readonly RouteEntry[]): void {
  const missing = routes.filter((route) => route.access === undefined);
  if (missing.length > 0) {
    const names = missing.map(
      (route) => `${route.method} ${route.path} (${route.controller}.${route.handler})`,
    );
    throw new Error(`Route thiếu @Public/@Authenticated/@Roles/@Hmac:\n${names.join('\n')}`);
  }
}

/** Controllers of the given modules, as Nest registers them. */
export function controllersOf(modules: readonly Type[]): Type[] {
  return modules.flatMap((module) => (Reflect.getMetadata('controllers', module) ?? []) as Type[]);
}
