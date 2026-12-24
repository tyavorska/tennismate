'use client';

import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FieldError, Form, TextArea, TextField } from 'react-aria-components';
import { noteQueries, noteTextSchema } from '@/entities/note';
import { toApiError } from '@/shared/api';
import type { IsoDate } from '@/shared/lib';
import { Banner, Button, Disclosure, ErrorState, FormAlert } from '@/shared/ui';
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isAdding = useRef(false);
  // Undefined until the player opens or closes it: then only a note that is not saved yet is open.
  const [isOpen, setIsOpen] = useState<boolean>();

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
  const isUnsaved = isChanged && !saveNote.isPending;
  const isExpanded = isOpen ?? isChanged;

  function changeOpen(open: boolean): void {
    isAdding.current = open && value === '';
    // The field must be on screen before the press ends, or it cannot take focus.
    flushSync(() => setIsOpen(open));
  }

  function focusNewNote(): void {
    if (isAdding.current) inputRef.current?.focus();
  }

  function changeText(typed: string): void {
    setIsOpen(true);
    onDraftChange(typed === saved ? undefined : typed);
  }

  function save(): void {
    if (saveNote.isPending || !text.success) return;
    saveNote.mutate(
      { date, text: text.data },
      {
        onSuccess: () => {
          onDraftChange(undefined);
          setIsOpen(false);
          // The pressed button is hidden with the form, so keyboard focus needs a new place.
          triggerRef.current?.focus();
        },
        // The message is inside the form, which may have been closed while saving.
        onError: () => setIsOpen(true),
      },
    );
  }

  return (
    <div>
      {notes.isRefetchError && (
        <Banner error={toApiError(notes.error)} onRetry={() => void notes.refetch()} />
      )}

      <Disclosure
        isExpanded={isExpanded}
        onExpandedChange={changeOpen}
        onTriggerPress={focusNewNote}
        triggerRef={triggerRef}
        trigger={
          <>
            <span className={styles.label}>
              {isExpanded || value !== '' || saved !== '' ? 'My note' : 'Add a note'}
            </span>{' '}
            {!isExpanded && value !== '' && <span className={styles.preview}>{value}</span>}{' '}
            {!isExpanded && isUnsaved && <span className={styles.unsaved}>Not saved yet</span>}
          </>
        }
      >
        <Form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <TextField
            aria-label="My note"
            value={value}
            onChange={changeText}
            isReadOnly={saveNote.isPending}
            isInvalid={!text.success}
            validationBehavior="aria"
            className={styles.field}
          >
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
            {isUnsaved && <span className={styles.hint}>Not saved yet</span>}
          </div>
        </Form>
      </Disclosure>

      <p className={styles.hint} role="status">
        {saveNote.isSuccess && !isChanged && (saved === '' ? 'Note removed.' : 'Note saved.')}
      </p>
    </div>
  );
}
