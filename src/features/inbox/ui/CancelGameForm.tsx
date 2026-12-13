'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Form } from 'react-aria-components';
import { useForm } from 'react-hook-form';
import { maxCancelReasonLength } from '@/entities/conversation';
import { Button, FormTextField } from '@/shared/ui';
import {
  cancelGameDefaults,
  cancelGameSchema,
  type CancelGameInput,
} from '../model/cancelGameSchema';
import styles from './CancelGameForm.module.css';

type CancelGameFormProps = {
  partnerName: string;
  isResponding: boolean;
  onCancel: (reason: string | undefined) => void;
  onKeep: () => void;
};

/** Confirms cancelling a confirmed game, with an optional short reason for the other player. */
export function CancelGameForm({
  partnerName,
  isResponding,
  onCancel,
  onKeep,
}: CancelGameFormProps) {
  const { control, handleSubmit } = useForm<CancelGameInput>({
    resolver: zodResolver(cancelGameSchema),
    defaultValues: cancelGameDefaults,
    mode: 'onTouched',
  });

  function onSubmit({ reason }: CancelGameInput): void {
    if (isResponding) return;
    const trimmed = reason.trim();
    onCancel(trimmed === '' ? undefined : trimmed);
  }

  return (
    <Form
      className={styles.form}
      onSubmit={handleSubmit(onSubmit)}
      validationBehavior="aria"
      aria-label="Cancel this game"
    >
      <p className={styles.lead}>{partnerName} will be told, and the game leaves both calendars.</p>
      <FormTextField
        control={control}
        name="reason"
        // The button that opened the form is gone, so focus moves into it.
        autoFocus
        label="Reason (optional)"
        maxLength={maxCancelReasonLength}
        placeholder="e.g. I'm ill, sorry"
      />
      <div className={styles.actions}>
        <Button type="submit" variant="outline" className={styles.danger} isPending={isResponding}>
          {isResponding ? 'Cancelling…' : 'Cancel game'}
        </Button>
        <Button variant="outline" isDisabled={isResponding} onPress={onKeep}>
          Keep game
        </Button>
      </div>
    </Form>
  );
}
