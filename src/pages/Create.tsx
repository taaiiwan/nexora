/**
 * The start of creating a Nexoran: pick guided questions or a written description.
 * Both end at the same review screen.
 */
import { useApp } from '../app/context.tsx';
import { useAsync } from '../app/hooks.ts';
import { DRAFTER_NOTE } from '../lib/drafter.ts';
import { guidedDraftHasProgress, readGuidedDraft } from '../lib/drafts.ts';
import { safeStorage } from '../lib/storage.ts';
import { Card, LinkButton, Notice, PageHeader } from '../components/ui.tsx';
import { IconEdit, IconSliders } from '../components/icons.tsx';

export function CreateHub() {
  const { backend } = useApp();
  const usage = useAsync(() => backend.getUsage(), [backend]);
  const resume = guidedDraftHasProgress(readGuidedDraft(safeStorage('session')));
  const atLimit = !!usage.data && usage.data.assistants >= usage.data.maxAssistants;

  return (
    <div className="create">
      <PageHeader title="Create a Nexoran" subtitle="Choose how to start. Both routes end at the same review screen, where you can change anything before saving." />

      {atLimit && usage.data ? (
        <Notice tone="warn" title={`You have reached the limit of ${usage.data.maxAssistants} Nexorans`}>
          Delete one you no longer need to make room. <LinkButton to="/app/nexorans" variant="ghost" size="sm">Go to My Nexorans</LinkButton>
        </Notice>
      ) : (
        <div className="create-options">
          <Card as="section" padding="lg" className="create-option" aria-labelledby="create-guided">
            <span className="create-option__icon" aria-hidden="true">
              <IconSliders size={22} />
            </span>
            <h2 id="create-guided">Answer six short questions</h2>
            <p className="muted">What it helps with, who it is for, what it knows, how it talks, what to do and avoid, and a name. You can go back and change an answer at any point.</p>
            <p className="create-option__meta muted">About three minutes. Progress is saved as you go.</p>
            <LinkButton to="/app/create/guided" variant="primary">
              {resume ? 'Continue where you left off' : 'Start the questions'}
            </LinkButton>
          </Card>

          <Card as="section" padding="lg" className="create-option" aria-labelledby="create-describe">
            <span className="create-option__icon" aria-hidden="true">
              <IconEdit size={22} />
            </span>
            <h2 id="create-describe">Describe it in your own words</h2>
            <p className="muted">Write what you want in ordinary language. Nexora turns it into the same structured set-up the questions produce.</p>
            <p className="create-option__meta muted">One text box. Good if you already know what you want.</p>
            <LinkButton to="/app/create/describe" variant="secondary">
              Write a description
            </LinkButton>
          </Card>
        </div>
      )}

      <Notice tone="info" title="How the first draft is made">
        {DRAFTER_NOTE} Nothing is sent to an AI model while you create a Nexoran.
      </Notice>
    </div>
  );
}
