/**
 * Settings → About this software.
 *
 * The one place inside the dashboard that names its maker. Everywhere else
 * carries AICTiG's own identity; an administrator should still be able to find
 * out what they are running, who built it and on what terms, for example when
 * a partner or an auditor asks what AICTiG owns and what it licenses.
 */
import type { ReactNode } from 'react';
import { Card, PageHeader } from '../ui';
import { RELEASE, releaseLabel } from '../release';
import { formatDate } from '../format';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-neutral-100 pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-medium uppercase tracking-wider text-neutral-500">{title}</h3>
      {children}
    </section>
  );
}

export default function AboutPage() {
  return (
    <>
      <PageHeader title="About this software" description="What this platform is, who built it, and the terms it is used under." />

      <Card
        title="AICTiG website and dashboard"
        actions={<span className="shrink-0 text-xs text-neutral-500 tabular-nums">{releaseLabel(RELEASE)}</span>}
      >
        <div className="max-w-2xl space-y-5 text-sm leading-relaxed text-neutral-800">
          <Section title="What it is">
            <p>
              The public website of AICTiG, in seven languages, and this dashboard, where AICTiG staff keep it up to date:
              page texts, news, publications, the policy repository, the team, contact details and the messages sent
              through the contact form. English texts are translated into the other six languages automatically, and every
              change is recorded in the change history.
            </p>
          </Section>

          <Section title="Who built it">
            <p>
              Developed by <span className="font-medium">Toko Technologies</span>, a division of Toko Academy Ltd. Made in
              Nigeria.
            </p>
            <p className="text-neutral-500">Secure, Fast and Reliable Software.</p>
          </Section>

          <Section title="Ownership and licence">
            <p>
              The software, its source code and its design remain the intellectual property of Toko Technologies. AICTiG
              holds a licence to use it.
            </p>
            <p>
              The data belongs to AICTiG and nobody else: the texts, articles, documents, photos, messages and accounts
              entered here, and everything else the platform holds.
            </p>
          </Section>

          <Section title="This version">
            <p className="text-neutral-600">
              {RELEASE.version ? (
                <>
                  Release <span className="tabular-nums">{RELEASE.version}</span>
                  {RELEASE.changesSince > 0 && (
                    <>, with {RELEASE.changesSince} change{RELEASE.changesSince === 1 ? '' : 's'} made since</>
                  )}
                  .
                </>
              ) : (
                'The release number could not be read when this version was built.'
              )}{' '}
              {RELEASE.commit && (
                <>
                  Build <span className="font-mono text-xs">{RELEASE.commit}</span>
                  {RELEASE.date && <>, {formatDate(RELEASE.date)}</>}.
                </>
              )}
            </p>
          </Section>
        </div>
      </Card>
    </>
  );
}
