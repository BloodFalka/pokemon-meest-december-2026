import type { ReactNode } from 'react';
import { publicAsset } from '../data/format';

export function Header() {
  return (
    <header className="site-header">
      <div className="shell masthead">
        <div className="brand">
          <span className="brand-emblem">
            <img src={publicAsset('./pokemon-30.svg')} alt="Pokémon TCG 30 років" />
          </span>
          Останній Додеп Pokémon
        </div>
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
