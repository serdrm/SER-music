export const config = { runtime: 'edge' };

import { manejarAvisame } from './_lib/avisame.mjs';

export default function handler(req) {
  return manejarAvisame(req);
}
