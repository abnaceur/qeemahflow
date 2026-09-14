'use client';
import { useState } from 'react';
import { PaginatedList } from './collections';
import snapshot from '../../../docs/compliance/cb-directory-snapshot.json';
import contacts from '../../../demo-assets/cb-company-profiles.json';

export function PublishedDirectory({
  locale = 'en',
}: {
  locale?: 'en' | 'ar';
}) {
  const [query, setQuery] = useState('');
  const bodies = snapshot.bodies.filter((b) =>
    (b.name + ' ' + b.email).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section
      className="panel workflow-panel"
      aria-label="Published MoIAT directory"
    >
      <h2>Explore MoIAT-listed certifying bodies</h2>
      <p>
        25 published company contacts · snapshot {snapshot.retrievedAt}.
        Informational listing, pending independent review; verify current
        authorisation directly with MoIAT before engagement.
      </p>
      <p>
        These organisations are separate from the fictional demo CB. Viewing a
        listing does not share your documents or create an engagement.
      </p>
      <a href={snapshot.source} target="_blank" rel="noreferrer">
        Verify the current list on MoIAT
      </a>
      <label>
        Search certifying bodies
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Company or email"
        />
      </label>
      <p>{bodies.length} companies</p>
      <div className="workflow-grid">
        <PaginatedList
          label="Certifying bodies"
          locale={locale}
          searchable={false}
          resetKey={query}
        >
          {bodies.map((b) => (
            <article className="workflow-result" key={b.name}>
              <h3>{b.name}</h3>
              <p>
                Listed by MoIAT for National ICV assessment and certification.
                Contact the company to discuss your sector, audit scope, fees
                and availability.
              </p>
              <p>
                <a href={`mailto:${b.email}`}>{b.email}</a>
              </p>
              <a href={snapshot.source} target="_blank" rel="noreferrer">
                Verify authorisation at MoIAT
              </a>
              <details>
                <summary>Company information</summary>
                <dl>
                  <dt>Organisation</dt>
                  <dd>{b.name}</dd>
                  <dt>Published ICV contact</dt>
                  <dd>{b.email}</dd>
                  <dt>Contact person and position</dt>
                  <dd>
                    {
                      (contacts.profiles as Record<string, any>)[b.name]
                        ?.contact
                    }{' '}
                    ·{' '}
                    {
                      (contacts.profiles as Record<string, any>)[b.name]
                        ?.designation
                    }
                  </dd>
                  <dt>Published telephone</dt>
                  <dd>
                    {(contacts.profiles as Record<string, any>)[
                      b.name
                    ]?.phones.map((phone: string) => (
                      <p key={phone}>
                        <a href={`tel:${phone.replace(/[^+0-9]/g, '')}`}>
                          {phone}
                        </a>
                      </p>
                    ))}
                  </dd>
                  <dt>Service listed</dt>
                  <dd>National ICV technical review and certification</dd>
                  <dt>Profile scope</dt>
                  <dd>
                    Directory-sourced overview only. Locations, sector expertise
                    and commercial terms must be confirmed with the company; not
                    independently verified here.
                  </dd>
                </dl>
              </details>
            </article>
          ))}
        </PaginatedList>
      </div>
    </section>
  );
}
