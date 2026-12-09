import type { ReactNode } from 'react';
import { accountLink } from '../account/navigation';
import { useAccount } from '../account/store';
import { publicAsset } from '../data/format';

export const siteName = 'One Last Dep';

export function Header({account = true}: {account?: boolean}) {
  const {user, status} = useAccount();
  return (
    <header className="site-header">
      <div className="shell masthead flex items-center justify-between">
        <div className="brand flex min-w-0 items-center">
          <span className="brand-emblem">
            <img src={publicAsset('./pokemon-30.svg')} alt="Pokémon TCG 30 років" />
          </span>
          <span lang="en" className="min-w-0">
            <span className="block leading-tight">{siteName}</span>
            <span className="mt-0.5 block text-[.72rem] leading-tight font-semibold tracking-normal text-muted">Just one more box.</span>
          </span>
        </div>
        {account && <a className="account-link" href={accountLink()} title={user?.nickname ?? 'Акаунт'}>
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3" /><path d="M5 20v-1a7 7 0 0 1 14 0v1" /></svg>
          <span>{user?.nickname ?? (status === 'guest' ? 'Увійти' : 'Акаунт')}</span>
        </a>}
      </div>
    </header>
  );
}

export function Footer({caption, children, sourcesId}: {caption: string; children: ReactNode; sourcesId?: string}) {
  return <footer className="shell flex flex-wrap justify-between gap-x-5 gap-y-2 text-muted">
    <span>{caption}</span><div id={sourcesId} className="flex flex-wrap gap-x-4 gap-y-1">{children}</div>
  </footer>;
}

export function ExternalLink({href, children}: {href: string; children: ReactNode}) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
