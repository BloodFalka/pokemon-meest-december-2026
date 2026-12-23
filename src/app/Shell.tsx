import type { ReactNode } from 'react';
import { AvatarImage } from '../account/AvatarImage';
import { isAvatar } from '../account/avatars';
import { accountLink } from '../account/navigation';
import { useAccount } from '../account/store';
import { publicAsset } from '../data/format';
import { CatalogIcon } from './CatalogIcon';
import { isPlainLinkClick, route } from './navigation';
import { HeaderThemeSwitch } from './ThemeModeSwitch';

export const siteName = 'One Last Dep';

export function Header({active, hash = '', language, atSetIndex, catalog = 'pokemon'}: {
  active?: 'cards' | 'sets' | 'account'; hash?: string; language?: string; atSetIndex?: boolean; catalog?: 'pokemon' | 'naruto';
}) {
  const {user, status} = useAccount();
  const avatar = user?.avatar;
  const loadingAccount = status === 'loading';
  const isAccount = active === 'account';
  const cardsLink = catalog === 'naruto' ? route('naruto', '') : route('cards', hash);
  const setsLink = catalog === 'naruto' ? route('naruto', '', {tab: 'sets'}) : route('sets', hash, language ? {lang: language} : {});
  const profileLink = isAccount ? location.pathname + location.search + location.hash : accountLink();
  return (
    <header className="site-header">
      <div className="shell masthead">
        <a className="brand" href={import.meta.env.BASE_URL} aria-label={siteName + ' · Головна'}>
          <span className="brand-emblem"><img src={publicAsset('./pokemon-30.svg')} alt="" width="38" height="38" /></span>
          <span className="brand-text" lang="en">
            <span className="brand-name">{siteName}</span>
            <span className="brand-tagline">Just one more box.</span>
          </span>
        </a>
        <nav className="masthead-nav" aria-label="Каталог">
          <a href={cardsLink} aria-current={active === 'cards' ? 'page' : undefined}><CatalogIcon page="cards" />Карти</a>
          <a href={setsLink}
            onClick={event => { if (atSetIndex && isPlainLinkClick(event)) event.preventDefault(); }}
            aria-current={active === 'sets' ? 'page' : undefined}><CatalogIcon page="sets" />Сети</a>
        </nav>
        <div className="masthead-actions">
          <HeaderThemeSwitch />
          <a className="account-link" data-guest={status === 'guest' || undefined} href={profileLink}
            aria-current={isAccount ? 'page' : undefined} aria-label={loadingAccount ? 'Акаунт' : undefined}
            title={user?.nickname ?? 'Акаунт'}>
            {isAvatar(avatar) ? <AvatarImage avatar={avatar} eager />
              : loadingAccount ? <AvatarImage />
              : <span className="account-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                strokeWidth="1.65" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="3" /><path d="M5 20v-1a7 7 0 0 1 14 0v1" />
              </svg></span>}
            {loadingAccount ? <span className="account-name avatar-skeleton" aria-hidden="true" />
              : <span className="account-name">{user?.nickname ?? (status === 'guest' ? 'Увійти' : 'Акаунт')}</span>}
          </a>
        </div>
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
