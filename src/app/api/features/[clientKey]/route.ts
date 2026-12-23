import type { FeatureApiResponse } from '@growthbook/growthbook';
import { NextResponse } from 'next/server';
import { serverEnv } from '@/server/config/env';
import { labPayload } from '@/server/experiments';
import { problem } from '@/server/http';

// Stands in for the GrowthBook CDN on the lab pages, at the path its browser SDK requests. Open to
// everyone, because the SDK sends no session. It holds no user data and is off in production.
export function GET(): NextResponse {
  if (!serverEnv.EXPERIMENT_LAB) return problem('notFound');
  return NextResponse.json<FeatureApiResponse>(labPayload);
}
