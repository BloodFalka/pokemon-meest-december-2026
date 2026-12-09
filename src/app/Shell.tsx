import type { ReactNode } from 'react';
import { publicAsset } from '../data/format';
import { route } from './navigation';

type HeaderProps =
  | { page: 'purchases'; hash: string; onJump: () => void }
  | { page: 'sets'; hash: string; language: string };

export function Header(props: HeaderProps) {
  const {page, hash} = props;
  const emblem = <span className="brand-emblem">
    <img src={publicAsset('./pokemon-30.svg')} alt={page === 'sets' ? '' : 'Pokémon TCG 30 років'} />
  </span>;
  return (
    <header className="site-header">
      <div className="shell masthead">
        {page === 'sets' ? <>
          <a className="brand" id="sets-brand" href={route('purchases', hash)}>{emblem} Останній Додеп Pokémon</a>
          <nav className="sets-nav" aria-label="Розділи">
            <a id="sets-purchases" href={route('purchases', hash)}>Покупки</a>
            <a id="sets-home" href={route('sets', hash, {lang: props.language})} aria-current="page">Сети</a>
          </nav>
        </> : <>
          <div className="brand">{emblem} Останній Додеп Pokémon</div>
          <div className="header-actions">
            <a className="catalog-jump" id="sets-link" href={route('sets', hash)}>Сети</a>
            <button className="catalog-jump" id="catalog-jump" type="button" onClick={props.onJump}>До карт</button>
          </div>
        </>}
      </div>
    </header>
  );
}

export function Footer({caption, children, sourcesId}: {caption: string; children: ReactNode; sourcesId?: string}) {
  return <footer className="shell"><span>{caption}</span><div id={sourcesId}>{children}</div></footer>;
}

export function ExternalLink({href, children}: {href: string; children: ReactNode}) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
