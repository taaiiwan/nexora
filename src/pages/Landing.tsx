/**
 * The landing page. Hero (headline, call to action, sculpture), then what
 * Nexora is, the problem it solves, how it works (with a working builder),
 * what you can do, how the ecosystem can grow (today versus planned), why it
 * is useful, and a closing call to action.
 * Rules: no invented numbers, quotes or logos; anything not built is labelled "Planned".
 */
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { navigate } from '../app/router.ts';
import { useDocumentTitle } from '../app/hooks.ts';
import { FlowSculpture } from '../components/FlowSculpture.tsx';
import { Sigil } from '../components/Sigil.tsx';
import { Badge, Button, Card, LinkButton, TextArea } from '../components/ui.tsx';
import { IconArrowRight, IconChat, IconCompass, IconEdit, IconLayers, IconLock, IconPlus, IconSliders } from '../components/icons.tsx';
import { STORAGE_KEYS } from '../lib/backend.ts';
import { DESCRIBE_EXAMPLES, DESCRIBE_MAX, DRAFTER_NOTE, describeError } from '../lib/drafter.ts';
import { safeStorage } from '../lib/storage.ts';

const TITLE = 'Nexora: Intelligence, organized.';

function Section(props: { id?: string; tone?: 'plain' | 'raised'; children: ReactNode; label: string }) {
  return (
    <section className={`landing-section landing-section--${props.tone ?? 'plain'}`} aria-labelledby={props.id}>
      <div className="container">{props.children}</div>
    </section>
  );
}

function Heading(props: { id: string; eyebrow: string; children: ReactNode; lead?: ReactNode }) {
  return (
    <header className="landing-heading">
      <p className="eyebrow">{props.eyebrow}</p>
      <h2 id={props.id} className="landing-h2">
        {props.children}
      </h2>
      {props.lead ? <p className="landing-lead">{props.lead}</p> : null}
    </header>
  );
}

function Status({ planned }: { planned?: boolean }) {
  return planned ? <Badge tone="warn">Planned</Badge> : <Badge tone="success">Available</Badge>;
}

// ---------------------------------------------------------------------------
// Hero
// ---------------------------------------------------------------------------

function Hero() {
  return (
    <section className="landing-hero" aria-labelledby="hero-title">
      <div className="container landing-hero__grid">
        <div className="landing-hero__copy">
          <p className="landing-hero__eyebrow">NEXORA</p>
          <h1 id="hero-title" className="landing-hero__title" tabIndex={-1} data-page-title="">
            Intelligence, <span className="landing-hero__accent">organized.</span>
          </h1>
          <p className="landing-hero__lead">All your intelligence. One place.</p>
          <p className="landing-hero__text">Bring your AI assistants, models and workflows together in one organised environment.</p>
          <div className="landing-hero__cta">
            <LinkButton to="/signup" variant="primary" icon={<IconPlus size={18} />}>
              Create your first Nexoran
            </LinkButton>
            <LinkButton to="/explore" variant="ghost" icon={<IconCompass size={18} />}>
              Explore the community
            </LinkButton>
          </div>
          <p className="landing-hero__note muted">
            {__NEXORA_DEMO__
              ? 'Early build, running in demo mode: what you make stays in this browser, and replies are labelled demo replies until a model is connected.'
              : 'Early access: your Nexorans are saved to your Nexora account. Nexora is still being built, and anything not built yet is marked Planned.'}
          </p>
        </div>
        <div className="landing-hero__art">
          <FlowSculpture priority />
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// What it is, and where things stand
// ---------------------------------------------------------------------------

const TODAY: ReadonlyArray<{ text: string; planned?: boolean }> = [
  { text: 'Create a Nexoran by answering six short questions, or by describing it in a few sentences.' },
  { text: 'Review and edit every detail before anything is saved.' },
  { text: 'Chat with your Nexorans and keep the conversation history.' },
  { text: 'Publish a Nexoran to the community, only when you choose to.' },
  { text: 'Real model replies from a provider you connect on the server.', planned: true },
  { text: 'Connected tools and workflows.', planned: true },
];

function WhatItIs() {
  return (
    <Section id="what" label="What Nexora is">
      <div className="landing-split">
        <Heading
          id="what"
          eyebrow="What Nexora is"
          lead="Nexora is a workspace for AI assistants. You say what you need once, and Nexora turns it into a Nexoran: an assistant with a clear role, expertise, tone and rules that you can open, chat with, refine and reuse."
        >
          One place for the AI you actually use.
        </Heading>
        <Card raised padding="lg" className="landing-status">
          <h3 className="landing-h3">Where things stand</h3>
          <ul className="landing-status__list">
            {TODAY.map((row) => (
              <li key={row.text}>
                <span>{row.text}</span>
                <Status planned={row.planned} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// The problem
// ---------------------------------------------------------------------------

function Problem() {
  return (
    <Section id="problem" tone="raised" label="The problem">
      <Heading id="problem" eyebrow="The problem" lead="AI is useful. Keeping it organised is the hard part.">
        Good prompts get lost. Good assistants get rebuilt.
      </Heading>
      <div className="landing-compare">
        <Card className="landing-compare__card">
          <h3 className="landing-h3">Scattered</h3>
          <ul className="landing-list">
            <li>The prompt that worked last week is buried in a chat or a note.</li>
            <li>Each assistant starts from zero, in another tab, with different rules.</li>
            <li>What you set up is hard to see, and harder to share.</li>
          </ul>
        </Card>
        <Card className="landing-compare__card landing-compare__card--accent">
          <h3 className="landing-h3">Organised in Nexora</h3>
          <ul className="landing-list">
            <li>Each Nexoran keeps its role, knowledge, tone and rules in one structured configuration.</li>
            <li>Your Nexorans sit side by side, each with its own conversation history.</li>
            <li>Share one when you decide to. It stays private until then.</li>
          </ul>
        </Card>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// How it works, with a working builder
// ---------------------------------------------------------------------------

const STEPS = [
  { title: 'Describe it', text: 'Answer six short questions, or write a few sentences in your own words.' },
  { title: 'Review it', text: 'Nexora drafts a structured configuration. Change anything you like.' },
  { title: 'Save it', text: 'It goes into My Nexorans, private to you.' },
  { title: 'Use it', text: 'Chat, keep the history, refine it over time, and publish it if you want to.' },
] as const;

function Builder() {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = describeError(text);
    if (problem) {
      setError(problem);
      return;
    }
    safeStorage('session').setItem(STORAGE_KEYS.describeDraft, JSON.stringify({ text: text.trim() }));
    navigate('/app/create/describe');
  };

  return (
    <Card raised padding="lg" className="landing-builder">
      <form onSubmit={submit} noValidate>
        <TextArea
          label="Describe the AI you want"
          hint="Who it helps, what it should do, how it should sound, and anything it must avoid."
          value={text}
          onChange={(v) => {
            setText(v);
            setError(null);
          }}
          rows={5}
          maxLength={DESCRIBE_MAX}
          showCount
          error={error ?? undefined}
        />
        <div className="landing-builder__examples" role="group" aria-label="Examples to start from">
          <span className="muted">Try an example:</span>
          {DESCRIBE_EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              className="landing-chip"
              onClick={() => {
                setText(ex.text);
                setError(null);
              }}
            >
              {ex.label}
            </button>
          ))}
        </div>
        <div className="landing-builder__actions">
          <Button type="submit" variant="primary" icon={<IconArrowRight size={18} />}>
            Create my Nexoran
          </Button>
          <p className="muted landing-builder__note">{DRAFTER_NOTE} You review everything before it is saved.</p>
        </div>
      </form>
    </Card>
  );
}

function HowItWorks() {
  return (
    <Section id="how" label="How it works">
      <Heading id="how" eyebrow="How it works" lead="Four steps from an idea to an assistant you can use. Try the first one now.">
        Describe it. Review it. Use it.
      </Heading>
      <div className="landing-how">
        <ol className="landing-steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="landing-steps__n" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <h3 className="landing-h3">{s.title}</h3>
                <p className="muted">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <Builder />
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// What you can do
// ---------------------------------------------------------------------------

const FEATURES = [
  { Icon: IconPlus, title: 'Guided or free-text creation', text: 'Two routes, one result: the same structured configuration and the same review screen.' },
  { Icon: IconEdit, title: 'Edit every detail', text: 'Role, expertise, tone, reply style, what it should always do and what it must avoid.' },
  { Icon: IconChat, title: 'Chat with history', text: 'Conversations are kept per Nexoran. Rename them, or delete the ones you do not want.' },
  { Icon: IconLayers, title: 'My Nexorans', text: 'All your assistants in one place. Search, open, edit or delete them.' },
  { Icon: IconCompass, title: 'Community', text: 'Browse Nexorans others chose to publish, and save the ones you want to use.' },
  { Icon: IconSliders, title: 'Settings and usage', text: 'Your profile, what you have used, and a way to delete your account and everything in it.' },
] as const;

function Features() {
  return (
    <Section id="features" tone="raised" label="What you can do">
      <Heading id="features" eyebrow="Create and manage" lead={__NEXORA_DEMO__ ? 'Everything here works today in demo mode. Where something is only planned, it says so.' : 'Where something is only planned, it says so.'}>
        Build your own. Keep them tidy.
      </Heading>
      <ul className="landing-features">
        {FEATURES.map(({ Icon, title, text }) => (
          <li key={title}>
            <Card className="landing-feature">
              <span className="landing-feature__icon">
                <Icon size={20} />
              </span>
              <h3 className="landing-h3">{title}</h3>
              <p className="muted">{text}</p>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// The ecosystem
// ---------------------------------------------------------------------------

const STAGES = [
  {
    key: 'now',
    title: 'Today',
    planned: false,
    items: __NEXORA_DEMO__
      ? ['Create, chat with, manage and publish Nexorans in demo mode.', 'Everything stays in your browser. Replies are labelled demo replies.', 'The database rules and the server that calls a model are written and tested, but not connected to this app yet.']
      : ['Create, chat with, manage and publish Nexorans with your own account.', 'Your Nexorans and conversations are kept in a hosted database where each person can only read their own private data.', 'Replies are written by an AI model called from the server. If no model is connected, chat says so instead of pretending.'],
  },
  {
    key: 'next',
    title: 'Next',
    planned: true,
    items: __NEXORA_DEMO__
      ? ['Accounts and storage on a hosted database with row-level security (the schema is written; the app is not connected to it yet).', 'One connected model provider, called from the server only (the server code has not yet been run against a real provider).', 'Streaming replies and clearer usage limits.']
      : ['Streaming replies and clearer usage limits.', 'Tools for reviewing reported community listings.'],
  },
  {
    key: 'later',
    title: 'Later',
    planned: true,
    items: ['Connect tools and workflows to a Nexoran.', 'Richer sharing, with moderation.', 'More than one model provider.'],
  },
] as const;

function Ecosystem() {
  return (
    <Section id="grow" label="How the ecosystem can grow">
      <Heading id="grow" eyebrow="How it can grow" lead="Nexora is built so models, tools and people can be added without rebuilding what you already made.">
        Start small. Connect more over time.
      </Heading>
      <ol className="landing-stages">
        {STAGES.map((s) => (
          <li key={s.key}>
            <Card className="landing-stage">
              <div className="landing-stage__head">
                <h3 className="landing-h3">{s.title}</h3>
                <Status planned={s.planned} />
              </div>
              <ul className="landing-list">
                {s.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </Card>
          </li>
        ))}
      </ol>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Why it is useful
// ---------------------------------------------------------------------------

const WHY = [
  { title: 'Simple by design', text: 'You do not need to write system prompts or tune settings. Say what you need; edit the draft.' },
  { title: 'Private by default', text: 'A Nexoran is only ever public if you publish it. A published listing never contains your instructions or your conversations.' },
  { title: 'Honest about what is real', text: __NEXORA_DEMO__ ? 'Demo replies say they are demo replies. Planned features say they are planned. Nothing pretends to be more than it is.' : 'Planned features say they are planned, and chat says so when no model is connected. Nothing pretends to be more than it is.' },
  { title: 'Built to grow', text: 'The model sits behind one server-side interface, so providers can change without changing your Nexorans.' },
] as const;

function Why() {
  return (
    <Section id="why" tone="raised" label="Why Nexora is useful">
      <Heading id="why" eyebrow="Why Nexora" lead={null}>
        Useful first. Impressive second.
      </Heading>
      <ul className="landing-why">
        {WHY.map((w) => (
          <li key={w.title}>
            <h3 className="landing-h3">{w.title}</h3>
            <p className="muted">{w.text}</p>
          </li>
        ))}
      </ul>
      <p className="landing-privacy">
        <IconLock size={18} /> Private by default. Public only when you say so.
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Closing call to action
// ---------------------------------------------------------------------------

function Closing() {
  return (
    <section className="landing-closing" aria-labelledby="closing-title">
      <div className="container landing-closing__inner">
        <Sigil seed="nexora-closing" size={56} />
        <h2 id="closing-title" className="landing-h2">
          Make your first Nexoran.
        </h2>
        <p className="landing-lead">It takes a couple of minutes, and you review everything before it is saved.</p>
        <div className="landing-hero__cta landing-closing__cta">
          <LinkButton to="/signup" variant="primary" icon={<IconPlus size={18} />}>
            Create your first Nexoran
          </LinkButton>
          <LinkButton to="/explore" variant="ghost">
            Explore the community
          </LinkButton>
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  useDocumentTitle(TITLE);
  return (
    <>
      <Hero />
      <WhatItIs />
      <Problem />
      <HowItWorks />
      <Features />
      <Ecosystem />
      <Why />
      <Closing />
    </>
  );
}
