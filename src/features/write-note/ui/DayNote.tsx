'use client';

import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { FieldError, Form, Label, TextArea, TextField } from 'react-aria-components';
import { noteQueries, noteTextSchema } from '@/entities/note';
import { toApiError } from '@/shared/api';
import type { IsoDate } from '@/shared/lib';
import { Banner, Button, ErrorState, FormAlert } from '@/shared/ui';
import { useSaveNote } from '../model/useSaveNote';
import styles from './DayNote.module.css';

type DayNoteProps = {
  date: IsoDate;
  /** Text typed but not saved. The calendar keeps it, so it survives choosing another day. */
  draft: string | undefined;
  onDraftChange: (draft: string | undefined) => void;
};

export function DayNote({ date, draft, onDraftChange }: DayNoteProps) {
  const notes = useQuery(noteQueries.list());
  const saveNote = useSaveNote();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // No field until the notes are here, or an existing note could be overwritten unseen.
  if (notes.isPending) return <p className={styles.hint}>Loading your note…</p>;
  if (notes.data === undefined) {
    return (
      <ErrorState
        title="Your notes did not load"
        error={toApiError(notes.error)}
        onRetry={() => void notes.refetch()}
      />
    );
  }

  const saved = notes.data.find((note) => note.date === date)?.text ?? '';
  const value = draft ?? saved;
  const text = noteTextSchema.safeParse(value);
  const isChanged = value.trim() !== saved;

  function save(): void {
    if (saveNote.isPending || !text.success) return;
    saveNote.mutate(
      { date, text: text.data },
      {
        onSuccess: () => {
          onDraftChange(undefined);
          // With no note left the button is disabled, so keyboard focus goes back to the text.
          if (text.data === '') inputRef.current?.focus();
        },
      },
    );
  }

  return (
    <Form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {notes.isRefetchError && (
        <Banner error={toApiError(notes.error)} onRetry={() => void notes.refetch()} />
      )}
      <TextField
        value={value}
        onChange={(typed) => onDraftChange(typed === saved ? undefined : typed)}
        isReadOnly={saveNote.isPending}
        isInvalid={!text.success}
        validationBehavior="aria"
        className={styles.field}
      >
        <Label className={styles.label}>My note</Label>
        <TextArea
          ref={inputRef}
          className={styles.input}
          placeholder="e.g. Ask Ola about Saturday, restring racket"
          rows={2}
        />
        <FieldError className={styles.error}>{text.error?.issues[0]?.message}</FieldError>
      </TextField>

      {saveNote.error !== null && (
        <FormAlert
          referenceId={saveNote.error.kind === 'server' ? saveNote.error.requestId : undefined}
        >
          {`Your note was not saved. ${saveNote.error.message}`}
        </FormAlert>
      )}

      <div className={styles.foot}>
        <Button
          type="submit"
          variant="outline"
          className={styles.save}
          isPending={saveNote.isPending}
          isDisabled={value.trim() === '' && saved === ''}
        >
          {saveNote.isPending ? 'Saving…' : 'Save note'}
        </Button>
        {isChanged && !saveNote.isPending && <span className={styles.hint}>Not saved yet</span>}
        <p className={styles.hint} role="status">
          {saveNote.isSuccess && !isChanged && (saved === '' ? 'Note removed.' : 'Note saved.')}
        </p>
      </div>
    </Form>
  );
}
