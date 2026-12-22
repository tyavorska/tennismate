import Link from 'next/link';
import { legalDetails, routes } from '@/shared/config';
import { LegalDocument } from './LegalDocument';

export function TermsPage() {
  return (
    <LegalDocument title="Terms of use" updatedOn="2026-12-22">
      <p>
        These terms are an agreement between you and {legalDetails.operatorName}, who runs Let. You
        accept them when you create an account. The{' '}
        <Link href={routes.privacy}>privacy policy</Link> explains what happens to your data.
      </p>

      <h2>What Let. does</h2>
      <p>
        Let. helps tennis players in the same city find each other, offer and join games, and chat.
        It is free to use.
      </p>
      <p>
        Agreeing a game in Let. does not book a court. Book and pay for the court yourself, with the
        place that runs it. Court names and locations come from public sources and can be wrong or
        out of date.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must be at least {legalDetails.minimumAge} years old.</li>
        <li>Use your own email address, and keep your password to yourself.</li>
        <li>Keep your name and level honest, so other players know who they are meeting.</li>
        <li>You can delete your account at any time on your account page.</li>
      </ul>

      <h2>What is not allowed</h2>
      <ul>
        <li>Harassing, threatening or discriminating against other players.</li>
        <li>Pretending to be someone else.</li>
        <li>Sending spam or advertising.</li>
        <li>Sharing another person&apos;s private information without their agreement.</li>
        <li>Posting anything illegal.</li>
        <li>
          Collecting other players&apos; data, breaking into accounts or disrupting the service.
        </li>
      </ul>
      <p>We may remove content or close an account that breaks these rules.</p>

      <h2>What you write</h2>
      <p>
        Your messages, game notes and calendar notes stay yours. You allow us to store them, and to
        show your messages and game notes to the players they are meant for, which is needed to run
        Let. No other player sees your calendar notes.
      </p>

      <h2>Meeting other players</h2>
      <p>
        We do not check who players are, how well they play or whether they are fit to play. You
        decide who you meet and you play at your own responsibility. Meet at a public court, and
        tell someone where you are going.
      </p>

      <h2>Changes and interruptions</h2>
      <p>
        Let. can change, be unavailable for a while or close. We may also change these terms. The
        date at the top shows when they last changed. If you do not agree with a change, you can
        delete your account.
      </p>
      <p>
        Nothing in these terms takes away the rights the law gives you as a consumer, or limits our
        responsibility where the law does not allow it.
      </p>

      <h2>Contact</h2>
      <p>
        {legalDetails.operatorName}, {legalDetails.operatorAddress}, {legalDetails.contactEmail}
      </p>
    </LegalDocument>
  );
}
