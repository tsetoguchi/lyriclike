// Deleting an account only schedules it; the nightly run wipes it 14 days
// later. Tests that check what a deletion removes run that wipe as if the
// days had passed.

import { DELETION_GRACE_MS, purgeDueAccounts } from '../../functions/_account-deletion.js';

const BASE_URL = 'https://lyriclike.com';

export function purgeAfterGrace(env) {
  const context = { env, request: new Request(BASE_URL) };
  return purgeDueAccounts(context, Date.now() + DELETION_GRACE_MS + 1);
}
