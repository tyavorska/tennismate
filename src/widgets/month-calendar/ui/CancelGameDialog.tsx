import { Button, Modal } from '@/shared/ui';
import { formatDay, type YourGame } from '../model/calendar';
import styles from './CancelGameDialog.module.css';

type CancelGameDialogProps = {
  game: YourGame;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onCancelGame: () => void;
};

const listFormat = new Intl.ListFormat('en', { type: 'conjunction' });

/** Asks before a game that others joined is cancelled, because each of them gets a message. */
export function CancelGameDialog({
  game,
  isOpen,
  onOpenChange,
  onCancelGame,
}: CancelGameDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      eyebrow={`${formatDay(game.date)} · ${game.time}`}
      title="Cancel this game?"
      size="narrow"
    >
      <p>
        {listFormat.format(game.players.map((player) => player.name))} joined your game at{' '}
        {game.court}. They will get a message that it is cancelled.
      </p>
      <div className={styles.actions}>
        <Button variant="outline" onPress={() => onOpenChange(false)}>
          Keep game
        </Button>
        <Button
          variant="solid"
          onPress={() => {
            onOpenChange(false);
            onCancelGame();
          }}
        >
          Cancel game
        </Button>
      </div>
    </Modal>
  );
}
