export function Placeholder({className = ''}: {className?: string}) {
  return <span className={'loading-placeholder avatar-skeleton ' + className} aria-hidden="true" />;
}
