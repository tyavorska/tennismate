'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Form } from 'react-aria-components';
import { useForm } from 'react-hook-form';
import { applyFieldErrors } from '@/shared/lib';
import { Button, FormAlert, FormTextField } from '@/shared/ui';
import {
  changePasswordDefaults,
  changePasswordSchema,
  type ChangePasswordInput,
} from '../model/changePasswordSchema';
import { useChangePassword } from '../model/useChangePassword';
import styles from './ChangePasswordForm.module.css';

const fields = ['currentPassword', 'newPassword'] as const;

export function ChangePasswordForm() {
  const mutation = useChangePassword();
  const { control, handleSubmit, reset, setError } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: changePasswordDefaults,
    mode: 'onTouched',
  });

  function onSubmit(values: ChangePasswordInput): void {
    if (mutation.isPending) return;
    mutation.mutate(values, {
      onSuccess: () => reset(changePasswordDefaults),
      onError: (error) => applyFieldErrors(error.fieldErrors, fields, setError),
    });
  }

  const formError =
    mutation.error !== null && mutation.error.kind !== 'validation' ? mutation.error : undefined;

  return (
    <Form className={styles.form} onSubmit={handleSubmit(onSubmit)} validationBehavior="aria">
      <FormTextField
        control={control}
        name="currentPassword"
        type="password"
        label="Current password"
        autoComplete="current-password"
      />
      <FormTextField
        control={control}
        name="newPassword"
        type="password"
        label="New password"
        autoComplete="new-password"
        placeholder="At least 8 characters"
      />
      {formError !== undefined && <FormAlert>{formError.message}</FormAlert>}
      <Button
        type="submit"
        variant="outline"
        className={styles.submit}
        isPending={mutation.isPending}
      >
        {mutation.isPending ? 'Updating…' : 'Update password'}
      </Button>
      <p className={styles.status} role="status">
        {mutation.isSuccess ? 'Password updated. Other devices were signed out.' : ''}
      </p>
    </Form>
  );
}
