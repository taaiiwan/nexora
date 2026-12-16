/**
 * Pieces shared by Explore and the listing page. They only ever receive a
 * PublicListing, which has no instructions, notes, knowledge or owner id.
 */
import { SAMPLE_CREATOR_NAME } from '../lib/types.ts';
import type { PublicListing } from '../lib/types.ts';
import { plural } from '../lib/format.ts';
import { Avatar, Badge } from './ui.tsx';

export const isSample = (l: PublicListing): boolean => l.sample || l.creatorName === SAMPLE_CREATOR_NAME;

/** "Nexora sample" for the team's examples, otherwise "by <creator name>". */
export function CreatorLine({ listing }: { listing: PublicListing }) {
  return isSample(listing) ? (
    <span className="listing-creator">
      <Badge tone="blue" title="Written by the Nexora team as an example, not by a community member.">
        Nexora sample
      </Badge>
    </span>
  ) : (
    <span className="listing-creator muted">by {listing.creatorName}</span>
  );
}

/** Real save counts only. Says nothing when nobody has saved it. */
export function saveLabel(count: number): string | null {
  return count > 0 ? `Saved ${plural(count, 'time')}` : null;
}

export function ListingCard({ listing, href }: { listing: PublicListing; href: string }) {
  const saved = saveLabel(listing.saveCount);
  return (
    <article className="listing-card" aria-labelledby={`lc-${listing.id}`}>
      <div className="listing-card__top">
        <Avatar name={listing.name} size={40} />
        <div className="listing-card__titles">
          <h3 id={`lc-${listing.id}`} className="listing-card__name">
            <a href={href} className="listing-card__link">
              {listing.name}
            </a>
          </h3>
          <p className="listing-card__role muted">{listing.role}</p>
        </div>
        <Badge tone="accent">{listing.category}</Badge>
      </div>
      <p className="listing-card__desc">{listing.description}</p>
      {listing.expertise.length ? (
        <ul className="listing-tags" aria-label="Strong in">
          {listing.expertise.slice(0, 4).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      ) : null}
      <p className="listing-card__foot">
        <CreatorLine listing={listing} />
        {saved ? <span className="muted">{saved}</span> : null}
      </p>
    </article>
  );
}
