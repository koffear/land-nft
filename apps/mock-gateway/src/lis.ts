import { z } from 'zod';
import { HttpError, type Route, parseJson } from './http.js';
import { SAMPLE_PARCELS } from './sample-data.js';

const registrationSchema = z.object({
  dossierNo: z.string().min(1),
  landCode: z.string().min(1),
  newHolderIdNumbers: z.array(z.string().min(1)).min(1),
});

interface Entry {
  request: string;
  cadastralEntryNo: string;
  registeredAt: string;
}

/** Land information system: reads the cadastre and books registrations, same dossier same answer. */
export function lisRoutes(now: () => Date): Route[] {
  const entries = new Map<string, Entry>();
  return [
    {
      method: 'GET',
      pattern: '/lis/parcels/:landCode',
      group: 'lis',
      access: 'hmac',
      handle: ({ params }) => {
        const found = SAMPLE_PARCELS.find((candidate) => candidate.landCode === params.landCode);
        if (!found) throw new HttpError(404, 'PARCEL_NOT_FOUND', 'LIS không có thửa đất này');
        return { status: 200, json: found };
      },
    },
    {
      method: 'POST',
      pattern: '/lis/registrations',
      group: 'lis',
      access: 'hmac',
      handle: (request) => {
        const registration = parseJson(registrationSchema, request);
        if (!SAMPLE_PARCELS.some((candidate) => candidate.landCode === registration.landCode)) {
          throw new HttpError(404, 'PARCEL_NOT_FOUND', 'LIS không có thửa đất này');
        }
        const fingerprint = JSON.stringify(registration);
        const existing = entries.get(registration.dossierNo);
        if (existing && existing.request !== fingerprint) {
          throw new HttpError(409, 'DOSSIER_CONFLICT', 'Số hồ sơ đã ghi sổ với nội dung khác');
        }
        const entry = existing ?? {
          request: fingerprint,
          cadastralEntryNo: `DEMO-SO-${String(entries.size + 1).padStart(6, '0')}`,
          registeredAt: now().toISOString(),
        };
        entries.set(registration.dossierNo, entry);
        return {
          status: 200,
          json: { cadastralEntryNo: entry.cadastralEntryNo, registeredAt: entry.registeredAt },
        };
      },
    },
  ];
}
