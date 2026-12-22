import { NextResponse } from 'next/server';
import { changePasswordRequestSchema } from '@/entities/user';
import { changePassword, checkRateLimit, getSessionToken, resetRateLimit } from '@/server/auth';
import { handleAuthed, parseBody, problem } from '@/server/http';

/** Sets a new password and signs out every other device. */
export function PUT(request: Request): Promise<NextResponse> {
  return handleAuthed('password.change', async (user) => {
    const body = await parseBody(request, changePasswordRequestSchema);

    const rateLimitKey = `change-password:${user.id}`;
    const limit = checkRateLimit(rateLimitKey);
    if (!limit.allowed) {
      return problem('rateLimited', {
        message: 'Too many attempts. Try again in a minute.',
        retryAfterSeconds: limit.retryAfterSeconds,
      });
    }

    if (!(await changePassword(user, body, await getSessionToken()))) {
      return problem('validation', {
        fieldErrors: { currentPassword: 'Password is incorrect.' },
      });
    }

    resetRateLimit(rateLimitKey);
    return new NextResponse(null, { status: 204 });
  });
}
