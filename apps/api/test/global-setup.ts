import type { TestProject } from 'vitest/node';
import { type World, buildWorld, startStack } from '@land/devstack';

export interface StackInfo {
  apiUrl: string;
  gatewayUrl: string;
  databaseUrl: string;
  rpcUrl: string;
  hmacSecret: string;
  world: World;
}

declare module 'vitest' {
  export interface ProvidedContext {
    stack: StackInfo;
  }
}

/** One real stack for every API test file: the apps talk to each other over HTTP as in production. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const stack = await startStack({
    webOrigin: 'http://127.0.0.1:5173',
    apiRateLimits: false,
    featureListings: true,
  });
  try {
    const world = await buildWorld(stack);
    project.provide('stack', {
      apiUrl: stack.apiUrl,
      gatewayUrl: stack.gatewayUrl,
      databaseUrl: stack.databaseUrl,
      rpcUrl: stack.rpcUrl,
      hmacSecret: stack.hmacSecret,
      world,
    });
  } catch (error) {
    console.error(stack.logs('api'));
    await stack.stop();
    throw error;
  }
  return async () => {
    await stack.stop();
  };
}
