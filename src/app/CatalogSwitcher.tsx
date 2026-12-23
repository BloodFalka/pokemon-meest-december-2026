import { route } from './navigation';
import '../styles/catalog-switcher.css';

export function CatalogSwitcher({current, section}: {current: 'pokemon' | 'naruto'; section: 'cards' | 'sets'}) {
  return <nav className="catalog-switcher" aria-label="Гра">
    <a href={route(section, '')} aria-current={current === 'pokemon' ? 'page' : undefined}>Pokémon</a>
    <a href={route('naruto', '', section === 'sets' ? {tab: 'sets'} : {})}
      aria-current={current === 'naruto' ? 'page' : undefined}>Naruto</a>
  </nav>;
}
