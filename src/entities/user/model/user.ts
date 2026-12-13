import { z } from 'zod';

export const emailSchema = z
  .email('Enter a valid email address')
  .transform((email) => email.trim().toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

export const credentialsSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export type Credentials = z.infer<typeof credentialsSchema>;

/** What sign-up sends: the credentials and the city the player chose. */
export const signUpRequestSchema = credentialsSchema.extend({
  cityId: z.number().int().positive('Choose your city'),
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

// Sign-in only requires a password; the length rules apply when one is created.
export const signInCredentialsSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password').max(128, 'Password is too long'),
});

/** Deleting an account asks for the password again, so a stolen session cannot do it. */
export const deleteAccountRequestSchema = z.object({
  password: z.string().min(1, 'Enter your password').max(128, 'Password is too long'),
});
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;

/** Changing the password asks for the current one, so a stolen session cannot take the account. */
export const changePasswordRequestSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Enter your current password')
      .max(128, 'Password is too long'),
    newPassword: passwordSchema,
  })
  .refine((request) => request.newPassword !== request.currentPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from your current one',
  });
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const userIdSchema = z.uuid().brand<'UserId'>();
export type UserId = z.infer<typeof userIdSchema>;

export const userSchema = z.object({
  id: userIdSchema,
  email: z.email(),
});

export type User = z.infer<typeof userSchema>;
