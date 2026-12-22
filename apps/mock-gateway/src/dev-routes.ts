import { type FaultPlan, faultSchema } from './faults.js';
import { type Route, parseJson } from './http.js';

/** Fault injection for tests; the server only mounts these when faults are enabled (local chain only). */
export function devRoutes(faults: FaultPlan): Route[] {
  return [
    {
      method: 'POST',
      pattern: '/dev/faults',
      group: 'dev',
      access: 'dev',
      handle: (request) => {
        const fault = parseJson(faultSchema, request);
        faults.arm(fault);
        return { status: 200, json: fault };
      },
    },
    {
      method: 'POST',
      pattern: '/dev/faults/clear',
      group: 'dev',
      access: 'dev',
      handle: () => {
        faults.clear();
        return { status: 200, json: { cleared: true } };
      },
    },
  ];
}
