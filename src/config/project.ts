/**
 * Project links. Leave a value empty and the app shows nothing for it:
 * ChessLab never invents a repository, sponsor or donation account.
 * Set these before publishing a fork. They are mirrored in .github/FUNDING.yml.
 */
export const PROJECT = {
  name: 'ChessLab',
  /** e.g. "https://github.com/you/chesslab" */
  repositoryUrl: 'https://github.com/m-3ff1/chesslab',
  /** e.g. "https://github.com/you/chesslab/issues" */
  issuesUrl: 'https://github.com/m-3ff1/chesslab/issues',
  funding: {
    githubSponsors: '', // e.g. "https://github.com/sponsors/you"
    openCollective: '', // e.g. "https://opencollective.com/chesslab"
    liberapay: '', // e.g. "https://liberapay.com/you"
    kofi: '', // e.g. "https://ko-fi.com/you"
  },
} as const;

export function fundingLinks(): { label: string; url: string }[] {
  const f = PROJECT.funding;
  return [
    { label: 'GitHub Sponsors', url: f.githubSponsors },
    { label: 'Open Collective', url: f.openCollective },
    { label: 'Liberapay', url: f.liberapay },
    { label: 'Ko-fi', url: f.kofi },
  ].filter((l) => /^https:\/\//.test(l.url));
}
