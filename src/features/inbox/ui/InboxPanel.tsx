'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Input, Label, TextField } from 'react-aria-components';
import {
  formatInviteDay,
  formatListTime,
  formatMessageTime,
  type ChatPartner,
  type Conversation,
  type InviteResponseRequest,
  type Message,
  type NewInvite,
  type Plan,
} from '@/entities/conversation';
import { toApiError, type ApiError } from '@/shared/api';
import { defaultGameDuration, gameDurationSchema } from '@/shared/config';
import { formatTimeRange, isoDateSchema } from '@/shared/lib';
import {
  Avatar,
  Banner,
  Button,
  ErrorState,
  FormAlert,
  Icon,
  SelectField,
  VisuallyHidden,
} from '@/shared/ui';
import { courtQueries } from '@/entities/court';
import {
  defaultInviteTime,
  inviteDays,
  inviteDurations,
  inviteEndTime,
  inviteTimes,
} from '../model/inviteOptions';
import { useMarkRead } from '../model/useMarkRead';
import { useRespondToInvite } from '../model/useRespondToInvite';
import { useIsOnline, useThreadMessages } from '../model/useConversations';
import { useSendMessage } from '../model/useSendMessage';
import { ClashWarning } from './ClashWarning';
import { InviteCard } from './InviteCard';
import styles from './InboxPanel.module.css';

type Viewer = Readonly<{ id: string; timezone: string }>;

const quickReplies = ['Sounds good', 'What time works?', "Let's play"] as const;

type CloseButtonProps = { onClose: () => void };

function CloseButton({ onClose }: CloseButtonProps) {
  return (
    <Button variant="outline" className={styles.round} onPress={onClose} aria-label="Close">
      <Icon name="close" strokeWidth={2.4} />
    </Button>
  );
}

type ConversationListProps = {
  viewer: Viewer;
  conversations: UseQueryResult<readonly Conversation[]>;
  onOpen: (partner: ChatPartner) => void;
  onClose: () => void;
};

function ConversationItem({
  viewer,
  conversation,
  onOpen,
}: {
  viewer: Viewer;
  conversation: Conversation;
  onOpen: (partner: ChatPartner) => void;
}) {
  const isOnline = useIsOnline(conversation.partner.id);
  const isUnread = conversation.unreadCount > 0;
  const { lastMessage } = conversation;

  return (
    <li>
      <button type="button" className={styles.item} onClick={() => onOpen(conversation.partner)}>
        <Avatar
          initials={conversation.partner.initials}
          online={isOnline}
          className={styles.avatar}
        />
        <span className={styles.itemText}>
          <span className={styles.itemTop}>
            <strong className={styles.name}>{conversation.partner.name}</strong>
            <span className={styles.time}>
              {formatListTime(lastMessage.sentAt, viewer.timezone, new Date())}
            </span>
          </span>
          <span className={isUnread ? styles.previewUnread : styles.preview}>
            {lastMessage.senderId === viewer.id ? 'You: ' : ''}
            {lastMessage.text}
          </span>
        </span>
        {isOnline && <VisuallyHidden>Online</VisuallyHidden>}
        {isUnread && (
          <span className={styles.dot}>
            <VisuallyHidden>Unread</VisuallyHidden>
          </span>
        )}
      </button>
    </li>
  );
}

function ConversationList({ viewer, conversations, onOpen, onClose }: ConversationListProps) {
  const { data, error, isPending, isRefetchError, refetch } = conversations;

  return (
    <>
      <header className={styles.header}>
        <h2 className={styles.title}>Messages</h2>
        <CloseButton onClose={onClose} />
      </header>
      {isPending && <p className={styles.status}>Loading your messages…</p>}
      {error !== null && data === undefined && (
        <ErrorState
          title="Your messages did not load"
          error={toApiError(error)}
          onRetry={() => void refetch()}
        />
      )}
      {isRefetchError && <Banner error={toApiError(error)} onRetry={() => void refetch()} />}
      {data?.length === 0 && (
        <p className={styles.status}>
          No messages yet. Press &quot;Let&apos;s play&quot; on a player to say hi.
        </p>
      )}
      <ul className={styles.list}>
        {data?.map((conversation) => (
          <ConversationItem
            key={conversation.id}
            viewer={viewer}
            conversation={conversation}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </>
  );
}

type InviteFormProps = {
  timeZone: string;
  onSend: (invite: NewInvite) => void;
};

function InviteForm({ timeZone, onSend }: InviteFormProps) {
  const courts = useQuery(courtQueries.list());
  const days = inviteDays(new Date(), timeZone);
  const courtOptions = (courts.data ?? []).map(({ name }) => ({ id: name, label: name }));
  const [chosenCourt, setCourt] = useState<string | undefined>(undefined);
  const [chosenDate, setDate] = useState<string | undefined>(undefined);
  const [time, setTime] = useState(defaultInviteTime);
  const [chosenDuration, setDuration] = useState(String(defaultGameDuration));
  const court = chosenCourt ?? courtOptions[0]?.id;
  const date = chosenDate ?? days[1]?.id ?? days[0]?.id;
  const durationMinutes = gameDurationSchema
    .catch(defaultGameDuration)
    .parse(Number(chosenDuration));
  const isoDate = isoDateSchema.safeParse(date);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (court !== undefined && date !== undefined) onSend({ court, date, time, durationMinutes });
  }

  if (courts.isPending) return <p className={styles.status}>Loading courts…</p>;
  if (courts.error !== null || court === undefined || date === undefined) {
    return (
      <div className={styles.status}>
        {courts.error === null ? (
          <p>Your city has no courts to propose yet.</p>
        ) : (
          <FormAlert referenceId={toApiError(courts.error).requestId}>
            {toApiError(courts.error).message}
          </FormAlert>
        )}
        <Button variant="outline" onPress={() => void courts.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <form className={styles.invite} onSubmit={submit} aria-label="Propose a court">
      <SelectField
        variant="wide"
        label="Court"
        hideLabel
        options={courtOptions}
        value={court}
        onChange={setCourt}
      />
      <SelectField
        variant="wide"
        label="Day"
        hideLabel
        options={days}
        value={date}
        onChange={setDate}
      />
      <div className={styles.when}>
        <SelectField
          variant="wide"
          label="Time"
          hideLabel
          options={inviteTimes}
          value={time}
          onChange={setTime}
        />
        <SelectField
          variant="wide"
          label="Length"
          hideLabel
          options={inviteDurations}
          value={chosenDuration}
          onChange={setDuration}
        />
      </div>
      {isoDate.success && (
        <ClashWarning check={{ date: isoDate.data, time, durationMinutes }} timeZone={timeZone} />
      )}
      <Button type="submit" variant="solid" className={styles.sendInvite}>
        Send &quot;let&apos;s play&quot; invite
      </Button>
    </form>
  );
}

type ThreadProps = {
  viewer: Viewer;
  partner: ChatPartner;
  conversation: Conversation | undefined;
  plan: Plan | undefined;
  isInviting: boolean;
  onInvitingChange: (isInviting: boolean) => void;
  onBack: () => void;
  onClose: () => void;
};

type Attempt = Readonly<{ text: string; clientMessageId: string }>;

type BubbleProps = {
  viewer: Viewer;
  partner: ChatPartner;
  message: Message;
  isResponding: boolean;
  /** The failed answer to this message's invite, shown on its card. */
  respondError: ApiError | undefined;
  onRespond: (inviteId: string, action: InviteResponseRequest['action'], reason?: string) => void;
};

function Bubble({ viewer, partner, message, isResponding, respondError, onRespond }: BubbleProps) {
  if (message.invite !== undefined) {
    const { id } = message.invite;
    return (
      <InviteCard
        invite={message.invite}
        sentAt={message.sentAt}
        viewerId={viewer.id}
        partnerName={firstWord(partner.name)}
        timeZone={viewer.timezone}
        isResponding={isResponding}
        error={respondError}
        onRespond={(action, reason) => onRespond(id, action, reason)}
      />
    );
  }

  return (
    <li className={message.senderId === viewer.id ? styles.bubbleMine : styles.bubbleTheirs}>
      <p>{message.text}</p>
      <time className={styles.bubbleTime} dateTime={message.sentAt}>
        {formatMessageTime(message.sentAt, viewer.timezone)}
      </time>
    </li>
  );
}

function Thread({
  viewer,
  partner,
  conversation,
  plan,
  isInviting,
  onInvitingChange,
  onBack,
  onClose,
}: ThreadProps) {
  const [draft, setDraft] = useState('');
  const attempt = useRef<Attempt | undefined>(undefined);
  const listRef = useRef<HTMLUListElement>(null);
  const messages = useThreadMessages(conversation?.id);
  const send = useSendMessage();
  const respond = useRespondToInvite();
  const markRead = useMarkRead();
  const isOnline = useIsOnline(partner.id);
  const isDeleted = (conversation?.partner ?? partner).isDeleted === true;
  const loaded = messages.data ?? [];
  const unreadCount = conversation?.unreadCount ?? 0;
  const conversationId = conversation?.id;

  useEffect(() => {
    if (conversationId !== undefined && unreadCount > 0) markRead(conversationId);
  }, [conversationId, unreadCount, markRead]);

  useEffect(() => {
    const list = listRef.current;
    if (list !== null) list.scrollTop = list.scrollHeight;
  }, [loaded.length]);

  // A repeat of a failed send keeps its id, so the server never saves it twice.
  function submit(text: string, onSent: () => void, invite?: NewInvite): void {
    const trimmed = text.trim();
    if (trimmed === '' || isDeleted) return;
    const clientMessageId =
      attempt.current?.text === trimmed ? attempt.current.clientMessageId : crypto.randomUUID();
    attempt.current = { text: trimmed, clientMessageId };
    send.mutate(
      { recipientId: partner.id, clientMessageId, text: trimmed, invite },
      {
        onSuccess: () => {
          attempt.current = undefined;
          onSent();
        },
      },
    );
  }

  function submitDraft(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    submit(draft, () => setDraft(''));
  }

  return (
    <>
      <header className={styles.header}>
        <Button
          variant="outline"
          className={styles.round}
          onPress={onBack}
          aria-label="Back to messages"
        >
          <Icon name="arrowLeft" strokeWidth={2.4} />
        </Button>
        <Avatar
          initials={(conversation?.partner ?? partner).initials}
          online={isOnline}
          className={styles.threadAvatar}
        />
        <div className={styles.who}>
          <h2 className={styles.whoName}>{(conversation?.partner ?? partner).name}</h2>
          <p className={styles.whoSub}>
            {(conversation?.partner ?? partner).subtitle}
            {isOnline && ' · Online'}
          </p>
        </div>
        <CloseButton onClose={onClose} />
      </header>

      <div className={styles.plan}>
        <p className={styles.planText}>
          {plan === undefined
            ? 'No game agreed yet'
            : `${formatInviteDay(plan.date)} · ${formatTimeRange(plan.time, plan.endsAt, viewer.timezone)} · ${plan.court}`}
        </p>
        <Button
          variant="solid"
          className={styles.propose}
          aria-expanded={isInviting}
          isDisabled={isDeleted}
          onPress={() => onInvitingChange(!isInviting)}
        >
          Propose a court
        </Button>
      </div>
      {isInviting && !isDeleted && (
        <InviteForm
          timeZone={viewer.timezone}
          onSend={(invite) =>
            submit(
              `Let's play at ${invite.court}, ${formatInviteDay(invite.date)} · ${invite.time}–${inviteEndTime(isoDateSchema.parse(invite.date), invite.time, invite.durationMinutes, viewer.timezone)}`,
              () => onInvitingChange(false),
              invite,
            )
          }
        />
      )}

      {messages.isRefetchError && (
        <Banner error={toApiError(messages.error)} onRetry={() => void messages.refetch()} />
      )}
      <ul
        ref={listRef}
        className={styles.messages}
        aria-label={`Conversation with ${partner.name}`}
      >
        {conversation === undefined && (
          <li className={styles.hint}>Say hi to {firstWord(partner.name)}.</li>
        )}
        {messages.isPending && conversation !== undefined && (
          <li className={styles.hint}>Loading…</li>
        )}
        {messages.error !== null && loaded.length === 0 && (
          <li>
            <ErrorState
              title="This conversation did not load"
              error={toApiError(messages.error)}
              onRetry={() => void messages.refetch()}
            />
          </li>
        )}
        {loaded.map((message) => (
          <Bubble
            key={message.id}
            viewer={viewer}
            partner={partner}
            message={message}
            isResponding={respond.isPending}
            respondError={
              respond.error !== null && respond.variables?.inviteId === message.invite?.id
                ? respond.error
                : undefined
            }
            onRespond={(inviteId, action, reason) => respond.mutate({ inviteId, action, reason })}
          />
        ))}
      </ul>

      {((send.isPending && send.failureCount > 0) ||
        (respond.isPending && respond.failureCount > 0)) && (
        <p role="status" className={styles.retrying}>
          Trying again…
        </p>
      )}
      {send.error !== null && (
        <div className={styles.sendError}>
          <FormAlert referenceId={send.error.requestId}>
            {send.error.message} Your message is still in the box.
          </FormAlert>
        </div>
      )}

      <ul className={styles.quick} aria-label="Quick replies">
        {quickReplies.map((reply) => (
          <li key={reply}>
            <Button
              variant="outline"
              className={styles.chip}
              isDisabled={send.isPending || isDeleted}
              onPress={() => submit(reply, () => undefined)}
            >
              {reply}
            </Button>
          </li>
        ))}
      </ul>

      {isDeleted && (
        <p role="status" className={styles.deletedNotice}>
          This account was deleted. You can read the conversation, but you can no longer send
          messages.
        </p>
      )}

      <form className={styles.compose} onSubmit={submitDraft}>
        <TextField
          value={draft}
          onChange={setDraft}
          autoComplete="off"
          isDisabled={isDeleted}
          className={styles.composeField}
        >
          <Label>
            <VisuallyHidden>Message</VisuallyHidden>
          </Label>
          <Input
            className={styles.composeInput}
            placeholder={isDeleted ? 'Messaging is turned off' : 'Write a message…'}
          />
        </TextField>
        <Button
          type="submit"
          className={styles.send}
          aria-label="Send"
          isDisabled={send.isPending || isDeleted}
        >
          <Icon name="send" strokeWidth={2.4} />
        </Button>
      </form>
    </>
  );
}

function firstWord(name: string): string {
  return name.split(' ')[0] ?? name;
}

type InboxPanelProps = {
  viewer: Viewer;
  conversations: UseQueryResult<readonly Conversation[]>;
  /** The player the open chat is with, if a chat is open. */
  active: ChatPartner | undefined;
  /** The next game with that player, from whoever opened the chat. */
  plan: Plan | undefined;
  isInviting: boolean;
  onInvitingChange: (isInviting: boolean) => void;
  onOpenConversation: (partner: ChatPartner) => void;
  onBack: () => void;
  onClose: () => void;
};

export function InboxPanel({
  viewer,
  conversations,
  active,
  plan,
  isInviting,
  onInvitingChange,
  onOpenConversation,
  onBack,
  onClose,
}: InboxPanelProps) {
  if (active === undefined) {
    return (
      <ConversationList
        viewer={viewer}
        conversations={conversations}
        onOpen={onOpenConversation}
        onClose={onClose}
      />
    );
  }

  const conversation = conversations.data?.find(({ partner }) => partner.id === active.id);

  return (
    <Thread
      key={active.id}
      viewer={viewer}
      partner={active}
      conversation={conversation}
      // A conversation knows when its game was cancelled, so what the chat was opened with is dropped.
      plan={conversation === undefined ? plan : conversation.plan}
      isInviting={isInviting}
      onInvitingChange={onInvitingChange}
      onBack={onBack}
      onClose={onClose}
    />
  );
}
