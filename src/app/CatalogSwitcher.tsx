import { publicAsset } from '../data/format';
import { route } from './navigation';
import '../styles/catalog-switcher.css';

export function CatalogSwitcher({current, section}: {current: 'pokemon' | 'naruto'; section: 'cards' | 'sets'}) {
  return <nav className="catalog-switcher" aria-label="Гра">
    <a href={route(section, '')} aria-current={current === 'pokemon' ? 'page' : undefined}><img src={publicAsset('./pokemon-30.svg')} width="22" height="22" alt="" />Pokémon</a>
    <a href={route('naruto', '', section === 'sets' ? {tab: 'sets'} : {})}
      aria-current={current === 'naruto' ? 'page' : undefined}><span className="naruto-switch-icon" aria-hidden="true"><i /></span>Naruto</a>
  </nav>;
}
