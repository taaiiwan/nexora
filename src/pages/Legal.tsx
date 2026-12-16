/**
 * Privacy notice and Terms. Both are plain-English DRAFTS and say so on the page:
 * they describe what the product does today and what is planned, and must be
 * reviewed by a qualified person before Nexora is offered to the public.
 */
import type { ReactNode } from 'react';
import { Link, Notice, PageHeader } from '../components/ui.tsx';
import { LIMITS } from '../lib/types.ts';

function DraftNotice() {
  return (
    <Notice tone="warn" title="Draft">
      This page is a plain-English draft written alongside an early build. It has not been reviewed by a lawyer and should not be relied on until it has been.
    </Notice>
  );
}

function Section(props: { title: string; children: ReactNode }) {
  return (
    <section className="legal-section">
      <h2>{props.title}</h2>
      {props.children}
    </section>
  );
}

export function Privacy() {
  return (
    <div className="container legal-page">
      <PageHeader title="Privacy" eyebrow="Draft notice" subtitle="What Nexora keeps, where it lives, and who can see it." documentTitle="Privacy" />
      <DraftNotice />

      {__NEXORA_DEMO__ ? (
        <>
      <Section title="Where your data lives today">
        <p>
          This build runs in <strong>demo mode</strong>. Your account, your Nexorans and your conversations are stored in this browser only (local storage). They are not sent to a server, and
          nobody at Nexora can see them. Clearing your browser data, or using another browser or device, means they are not there.
        </p>
        <p>
          Demo mode is not secure storage. Anyone who can use this browser profile, including with its developer tools, can read what is stored. Do not put anything sensitive into it.
        </p>
      </Section>

      <Section title="What we plan to keep once the real backend is connected">
        <ul>
          <li>Your email address and the name you chose to show.</li>
          <li>The Nexorans you create: name, description, role, purpose, instructions and the other settings you write.</li>
          <li>Your conversations and messages with your Nexorans.</li>
          <li>Simple usage counts (messages and characters in the last day), used to apply fair limits.</li>
        </ul>
        <p>
          These will be kept in a database with row-level security so that each person can only read their own private data. That design is written and tested against a local database;
          it is not yet running for real users.
        </p>
      </Section>

        </>
      ) : (
        <>
      <Section title="Where your data lives">
        <p>
          Your account, your Nexorans and your conversations are stored in Nexora&rsquo;s database. The database is hosted by Supabase in South Korea (its Seoul region), and the site and its server
          run on Vercel. Each person can read only their own private data: the database enforces this with row-level security, and the rules have been checked against the real database.
        </p>
        <p>Copies of the database may be kept in backups for a limited time. How long has not been decided yet.</p>
      </Section>

      <Section title="What Nexora keeps">
        <ul>
          <li>Your email address and the name you chose to show. Your password is kept only as a salted hash by the sign-in service, so Nexora cannot read it.</li>
          <li>The Nexorans you create: name, description, role, purpose, instructions and the other settings you write.</li>
          <li>Your conversations and messages with your Nexorans.</li>
          <li>Simple usage counts (messages and characters in the last day), used to apply fair limits.</li>
        </ul>
      </Section>

        </>
      )}

      {__NEXORA_DEMO__ ? (
        <>
      <Section title="AI replies">
        <p>
          In demo mode, replies are written from templates and labelled <strong>Demo reply</strong>. No AI model sees your messages.
        </p>
        <p>
          When a model provider is connected, your messages and the Nexoran&rsquo;s instructions will be sent to that provider from the server so it can write a reply. The provider&rsquo;s own terms
          will apply to that processing. Provider keys stay on the server and never reach your browser.
        </p>
      </Section>

        </>
      ) : (
        <>
      <Section title="AI replies">
        <p>
          When you send a message, Nexora&rsquo;s server sends it, the earlier messages in that conversation and the Nexoran&rsquo;s instructions to an AI model provider, so the provider can write a reply.
          The provider&rsquo;s own terms apply to that processing. Which provider is used, and where it processes data, has not been assessed yet (see <Link to="/trust">Trust</Link>). Provider keys stay on the
          server and never reach your browser.
        </p>
        <p>If no model is connected, chat says so instead of pretending to reply.</p>
      </Section>

        </>
      )}

      <Section title="Publishing to the community">
        <p>A Nexoran is private unless you choose to publish it, and you confirm that choice each time. When you publish, the community sees only:</p>
        <ul>
          <li>its name, description, role, purpose, category, expertise, tone and capabilities;</li>
          <li>the creator name you pick at that moment (it is never your email address).</li>
        </ul>
        <p>
          The instructions, the dos and don&rsquo;ts, the style notes, the knowledge text, your account details and your conversations are never part of a public listing. You can unpublish at any
          time; people who saved it then see it as no longer available.
        </p>
      </Section>

      {__NEXORA_DEMO__ ? (
        <>
      <Section title="Cookies and browser storage">
        <p>
          Nexora uses your browser&rsquo;s local and session storage to keep the demo data, your sign-in session and unfinished drafts. It does not use advertising cookies and has no analytics
          or tracking scripts.
        </p>
      </Section>

      <Section title="What is stored in your browser">
        <p>These keys are needed to run the service. None is used for tracking, and nothing is sent anywhere.</p>
        <ul>
          <li><code>nexora.demo.db.v1</code> and <code>nexora.demo.session.v1</code>: your demo account, Nexorans, conversations and sign-in (local storage).</li>
          <li><code>nexora.draft.*.v1</code>: unfinished drafts while you create a Nexoran (session storage, cleared when you close the tab).</li>
        </ul>
        <p>Nothing is stored until you sign up. When sign-in moves to a real backend, a session token will be stored the same way, and this list will be updated.</p>
      </Section>

        </>
      ) : (
        <>
      <Section title="Cookies and browser storage">
        <p>
          Nexora sets no cookies, uses no advertising and has no analytics or tracking scripts. It uses your browser&rsquo;s storage only to keep you signed in and to keep unfinished drafts.
        </p>
      </Section>

      <Section title="What is stored in your browser">
        <p>These keys are needed to run the service. None is used for tracking.</p>
        <ul>
          <li>
            <code>nexora.auth.v1</code> (local storage): your sign-in session, which is two tokens, your email address and your display name. It stays until you sign out or the session ends. Anyone who can use this browser
            profile could use it, so sign out on shared computers.
          </li>
          <li><code>nexora.draft.*.v1</code> (session storage): unfinished drafts while you create a Nexoran. Cleared when you close the tab.</li>
        </ul>
        <p>
          Your browser talks only to Nexora&rsquo;s own site and to Nexora&rsquo;s database and sign-in service (a <code>supabase.co</code> address). Nothing is stored until you sign up or start a draft.
        </p>
      </Section>

        </>
      )}

      <Section title="Not yet decided">
        <p>Before real accounts are offered, this notice still needs: the name of the organisation responsible for your data, the legal basis for processing, how long data is kept, where it is stored and sent (including to an AI provider), how to ask for a copy or deletion, and what happens after a data breach. See <Link to="/trust">Trust</Link> for the full list.</p>
      </Section>

      <Section title="Deleting your data">
        <p>
          In Settings you can delete your account.{' '}
          {__NEXORA_DEMO__
            ? 'That removes your Nexorans, their conversations, your saved community Nexorans and any listings you published.'
            : 'That removes your sign-in record, your profile, your Nexorans, their conversations, your saved community Nexorans and any listings you published. It cannot be undone. People who had saved one of your listings see it as no longer available. Copies in backups may remain for a limited time.'}
        </p>
      </Section>

      <Section title="Questions">
        <p>
          {__NEXORA_DEMO__
            ? 'Contact details will be added here before Nexora is offered publicly. Until then, there is nobody to contact because nothing leaves your browser.'
            : 'No contact address is published yet. One will be added here before Nexora is offered to the public.'}
        </p>
        <p>
          See also the <Link to="/terms">Terms</Link>.
        </p>
      </Section>
    </div>
  );
}

const DONE_DEMO: readonly string[] = [
  'No cookies are set. Checked in a real browser on the public pages.',
  'No analytics, advertising or tracking code, and no request to any site other than Nexora itself.',
  'Fonts are hosted by Nexora (SIL Open Font Licence).',
  'Sign-up asks only for a name, an email address and a password.',
  'No reviews, ratings or user counts are shown. Sample listings and demo replies are labelled as such.',
  'Main text and call-to-action colours pass the WCAG AA contrast minimum on the dark surfaces.',
];
const DONE_LIVE: readonly string[] = [
  'Nexora’s code sets no cookies (the sign-in session is kept in local storage). Checked on an earlier build; not yet re-checked on the deployed site.',
  'No analytics, advertising or tracking code. The browser talks only to Nexora’s own site and to its database and sign-in service.',
  'Fonts are hosted by Nexora (SIL Open Font Licence).',
  'Sign-up asks only for a name, an email address and a password.',
  'No reviews, ratings or user counts are shown.',
  'Who can read, write or publish what is enforced by row-level security in the database. The rules were checked against the real database as signed-out and signed-in users.',
  'Main text and call-to-action colours pass the WCAG AA contrast minimum on the dark surfaces, except the muted grey noted below.',
];
const OPEN_COMMON: readonly string[] = [
  'Who runs Nexora: no legal entity, licence details or contact address are published yet. They will be added when they exist, not before.',
  'Privacy notice and Terms are drafts, not reviewed by a lawyer, and miss the points listed in the Privacy page.',
  'Sending messages to an AI provider outside the UAE has not been assessed.',
  'Reported community listings are stored but there is no moderation tool to review them yet.',
  'Accessibility has not been tested with an automated scanner or a screen reader. Muted grey text is 4.21:1 on the lightest surface, below the 4.5:1 AA minimum.',
  'No Content-Security-Policy or other security headers are set yet.',
  'The names Nexora and Nexoran have not been checked for trademark conflicts.',
];
const OPEN: readonly string[] = __NEXORA_DEMO__
  ? [OPEN_COMMON[0], OPEN_COMMON[1], 'Deleting an account in the planned real backend does not yet remove the sign-in record itself.', ...OPEN_COMMON.slice(2)]
  : [
      ...OPEN_COMMON.slice(0, 2),
      'User data is stored in South Korea (Supabase region ap-northeast-2) and processed on Vercel. Transfers across borders, and the retention period for backups, have not been assessed.',
      'Account deletion removes the sign-in record through the server. It is tested in code and in the database, not yet on the deployed site.',
      ...OPEN_COMMON.slice(2),
    ];
const DONE: readonly string[] = __NEXORA_DEMO__ ? DONE_DEMO : DONE_LIVE;

export function Trust() {
  return (
    <div className="container legal-page">
      <PageHeader title="Trust" eyebrow="Status, not a certificate" subtitle="What has been checked, what has not, and what is still open." documentTitle="Trust" />
      <Notice tone="warn" title="Not legal advice">
        This is a self-check of an early build, last updated 16 December 2026. It is not a legal review or a certification, and Nexora does not claim to meet any law or standard in full.
      </Notice>
      <Section title="Checked and true today">
        <ul>
          {DONE.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Section>
      <Section title="Not done yet">
        <ul>
          {OPEN.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Section>
      <Section title="Needs a qualified lawyer">
        <p>
          Licensing, data-protection roles and legal bases, sending data abroad, responsibility for what users publish, terms for UAE law, trademarks, and whether Arabic versions or rules for users outside the UAE are required.
          These are not things this page can settle.
        </p>
        <p>
          See the <Link to="/privacy">Privacy notice</Link> and the <Link to="/terms">Terms</Link>.
        </p>
      </Section>
    </div>
  );
}

export function Terms() {
  return (
    <div className="container legal-page">
      <PageHeader title="Terms" eyebrow="Draft terms" subtitle="The basic ground rules for using Nexora." documentTitle="Terms" />
      <DraftNotice />

      <Section title="What Nexora is">
        <p>
          Nexora is a place to create, chat with, manage and optionally share AI assistants, called Nexorans. A Nexoran is a saved configuration (a role, instructions and style) that works through an
          AI model. Nexora does not train a new model for each Nexoran.
        </p>
        <p>This is an early build. Features marked <strong>Planned</strong> do not exist yet, and features that exist may change or be removed.</p>
      </Section>

      <Section title="Using it responsibly">
        <ul>
          <li>Do not use Nexora to break the law, to harass or deceive people, or to create content that targets or exposes a private individual.</li>
          <li>Do not put other people&rsquo;s private information into a Nexoran, a message or a community listing.</li>
          <li>Do not try to get around limits (for example {LIMITS.messagesPerWindow} messages per minute, or {LIMITS.maxAssistants} Nexorans per account) or to reach other people&rsquo;s data.</li>
        </ul>
      </Section>

      <Section title="AI replies can be wrong">
        <p>
          AI models can produce text that is inaccurate, out of date or unsuitable. A Nexoran is not a professional adviser. Check anything important, and do not rely on a reply for medical, legal,
          financial or safety decisions.
        </p>
      </Section>

      <Section title="What you make and what you share">
        <p>
          You own what you write. If you publish a Nexoran, you let Nexora show its public fields to other people, who may save it and chat with it. Publishing is always your choice, and you can
          unpublish at any time.
        </p>
        <p>
          Anyone can report a community listing. Nexora may remove listings that break these terms. Moderation tools beyond reporting are planned, not built.
        </p>
      </Section>

      <Section title="Availability and changes">
        <p>
          Nexora is offered as it is, without promises about uptime{__NEXORA_DEMO__ ? ' or about keeping data in demo mode' : ''}. We may change these terms; the page will say when. Using Nexora after a change means you accept it.
        </p>
        <p>
          See also the <Link to="/privacy">Privacy notice</Link>.
        </p>
      </Section>
    </div>
  );
}
