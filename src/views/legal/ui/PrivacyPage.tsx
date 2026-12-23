import Link from 'next/link';
import { legalDetails, routes } from '@/shared/config';
import { LegalDocument } from './LegalDocument';

export function PrivacyPage() {
  return (
    <LegalDocument title="Privacy policy" updatedOn="2026-12-23">
      <p>
        This page explains what Let. stores about you, who can see it and how to have it removed.
        The <Link href={routes.terms}>terms of use</Link> cover the rest.
      </p>

      <h2>Who is responsible</h2>
      <p>
        {legalDetails.operatorName}, {legalDetails.operatorAddress}, runs Let. and is the controller
        of your data. For anything about your data, write to {legalDetails.contactEmail}.
      </p>

      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Account:</strong> your email address, a salted hash of your password (never the
          password itself) and the date you signed up.
        </li>
        <li>
          <strong>Profile:</strong> your name, city, district, level and the formats you play. Your
          name starts as the part of your email address before the @. You can change it on your
          account page.
        </li>
        <li>
          <strong>Games:</strong> the games you offer, join or cancel, with the court, time, length,
          level and note.
        </li>
        <li>
          <strong>Chats:</strong> your messages and game invites, when they were sent, the answers
          and the last message you read. Messages are not end-to-end encrypted, so whoever runs the
          server is technically able to read them.
        </li>
        <li>
          <strong>Saved players:</strong> the players you saved.
        </li>
        <li>
          <strong>Calendar notes:</strong> the notes you save in your calendar, the day each one is
          for and when you last changed it. No other player sees them.
        </li>
        <li>
          <strong>Logins:</strong> a hash of each login, with the time it started and the time it
          ends.
        </li>
        <li>
          <strong>IP address:</strong> held in the server&apos;s memory, at login together with your
          email address, to stop repeated sign-up and login attempts. It is not saved in the
          database.
        </li>
        <li>
          <strong>Error reports:</strong> when something fails, the server logs the error with a
          reference number. Error reports can also go to Sentry, as described below.
        </li>
      </ul>
      <p>
        We do not ask for your device&apos;s location. The distance to another player is worked out
        between your two districts.
      </p>

      <h2>What other players see</h2>
      <ul>
        <li>
          Players in your city see your name, level, district, the formats you play, roughly how far
          away you are, whether you are new, and the open games you offer.
        </li>
        <li>
          The host and the other players in a game you join see that you joined, with your name,
          level and district.
        </li>
        <li>Players you chat with also see your messages and whether you are online.</li>
        <li>
          When you join or leave a game, or cancel one that others joined, Let. sends them a chat
          message in your name. The same happens for your coming games when you delete your account.
        </li>
        <li>
          No other player sees your email address, but your name may be based on it until you edit
          it.
        </li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>
          <strong>To run your account, games, chats and calendar.</strong> We need this data to
          provide the service you signed up for (Article 6(1)(b) GDPR).
        </li>
        <li>
          <strong>To keep Let. safe and working.</strong> Limiting login attempts and looking into
          errors is our legitimate interest (Article 6(1)(f) GDPR).
        </li>
      </ul>
      <p>We do not sell your data, show ads or make automated decisions about you.</p>

      <h2>Cookies and browser storage</h2>
      <ul>
        <li>
          <strong>The session cookie</strong> keeps you logged in. It lasts up to 30 days and is
          removed when you log out.
        </li>
        <li>
          <strong>The theme setting</strong> stays in your browser&apos;s local storage if you
          switch between light and dark.
        </li>
      </ul>
      <p>There are no advertising or analytics cookies.</p>

      <h2>Who else handles your data</h2>
      <ul>
        <li>
          <strong>Hosting:</strong> the server and its database run at {legalDetails.hosting}.
        </li>
        <li>
          <strong>Sentry</strong> (Functional Software, Inc., a company in the United States)
          receives error reports, basic visit counts and a sample of loading times. They can include
          the page address, what was clicked just before the error, and your browser&apos;s language
          and time zone. We do not send it cookies or what you type into forms, and we have told it
          not to record your IP address.
        </li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        We keep your data for as long as you have an account. A login stops working after 30 days.
        Its record is removed when you log out or delete your account, and changing your password
        removes the records of your other devices.
      </p>

      <h2>Deleting your account</h2>
      <p>You can delete your account on your account page. This happens straight away.</p>
      <ul>
        <li>
          <strong>Removed:</strong> your email address, password, profile, saved players, calendar
          notes, logins, the games you hosted and your place in other games.
        </li>
        <li>
          <strong>Kept:</strong> the messages and invites you sent, because they are part of the
          other player&apos;s chat. They are shown as coming from &ldquo;Deleted player&rdquo;. An
          account record without your name or email address also stays: a random ID, the dates you
          joined and left, and notices of games that were cancelled, with their court and time.
        </li>
      </ul>
      <p>
        If a message you sent contains something you want removed, write to{' '}
        {legalDetails.contactEmail}.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask us for a copy of your data, in a format you can take elsewhere. You can also ask
        us to correct it, delete it or limit how we use it, and you can object to uses based on our
        legitimate interest. Write to {legalDetails.contactEmail}.
      </p>
      <p>You can also complain to the data protection authority in your country.</p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes with it.</p>
    </LegalDocument>
  );
}
