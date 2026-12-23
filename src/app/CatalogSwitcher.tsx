import { publicAsset } from '../data/format';
import { isPlainLinkClick, route } from './navigation';
import '../styles/catalog-switcher.css';

export type Catalog = 'pokemon' | 'naruto';

type Props = {current: Catalog} & (
  {section: 'cards' | 'sets'}
  | {href: (catalog: Catalog) => string; onSelect: (catalog: Catalog) => void}
);

const options = [['pokemon', 'Pokémon'], ['naruto', 'Naruto']] as const;

function catalogHref(catalog: Catalog, section: 'cards' | 'sets') {
  const revision = import.meta.env.VITE_CATALOG_REVISION;
  const query: Record<string, string> = revision ? {v: revision} : {};
  return catalog === 'pokemon' ? route(section, '', query)
    : route('naruto', '', section === 'sets' ? {...query, tab: 'sets'} : query);
}

export function CatalogSwitcher(props: Props) {
  return <nav className="catalog-switcher" aria-label="Гра">
    {options.map(([catalog, name]) => {
      const href = 'section' in props ? catalogHref(catalog, props.section) : props.href(catalog);
      return <a key={catalog} href={href} aria-current={props.current === catalog ? 'page' : undefined}
        onClick={'onSelect' in props ? event => {
          if (!isPlainLinkClick(event)) return;
          event.preventDefault();
          props.onSelect(catalog);
        } : undefined}>
        {catalog === 'pokemon' ? <img src={publicAsset('./pokemon-30.svg')} width="22" height="22" alt="" />
          : <span className="naruto-switch-icon" aria-hidden="true"><i /></span>}
        {name}
      </a>;
    })}
  </nav>;
}
