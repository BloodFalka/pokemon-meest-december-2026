import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AvatarImage } from './AvatarImage';
import { avatars, isAvatar } from './avatars';
import type { AvatarKey } from './avatars';
import { saveAvatar } from './store';
import type { CollectorUser } from './store';

const choices = Object.entries(avatars) as [AvatarKey, typeof avatars[AvatarKey]][];
const title = 'Обрати аватарку';

export function ProfileAvatar({user}: {user: CollectorUser}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = isAvatar(user.avatar) ? user.avatar : undefined;
  const [selected, setSelected] = useState<AvatarKey>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function open() {
    setSelected(current);
    setError('');
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving || selected === current) return;
    setSaving(true);
    setError('');
    try {
      await saveAvatar(selected);
      dialog.current?.close();
    } catch {
      setError('Не вдалося зберегти аватарку. Спробуй ще раз.');
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button type="button" className="profile-avatar" onClick={open} aria-haspopup="dialog"
      aria-label={current ? title + ' · зараз ' + avatars[current].name : title} title={title}>
      {current ? <AvatarImage avatar={current} eager /> : <span aria-hidden="true">{Array.from(user.nickname)[0]?.toLocaleUpperCase('uk')}</span>}
      <span className="avatar-edit-mark" aria-hidden="true">
        <svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 12.5-1 4.5 4.5-1 9-9-3.5-3.5-9 9zm7.8-7.3 3.5 3.5" />
        </svg>
      </span>
    </button>
    <dialog ref={dialog} className="avatar-dialog" aria-labelledby="avatar-dialog-title"
      onCancel={event => { if (saving) event.preventDefault(); }}
      onClick={event => { if (event.target === event.currentTarget && !saving) event.currentTarget.close(); }}>
      <form className="avatar-form" onSubmit={submit} aria-busy={saving}>
        <header>
          <h2 id="avatar-dialog-title">{title}</h2>
          <button type="button" className="avatar-close" aria-label="Закрити вибір аватарки" autoFocus disabled={saving}
            onClick={() => dialog.current?.close()}>×</button>
        </header>
        <fieldset className="avatar-choices" disabled={saving}>
          <legend className="visually-hidden">Покемон для аватарки</legend>
          {choices.map(([key, {name}]) => <label className="avatar-option" key={key}>
            <input type="radio" name="pokemon-avatar" value={key} className="visually-hidden"
              checked={selected === key} onChange={() => setSelected(key)} />
            <AvatarImage avatar={key} />
            <span>{name}</span>
          </label>)}
        </fieldset>
        {error && <p className="account-error" role="alert">{error}</p>}
        <footer>
          <button className="account-primary" type="submit" disabled={saving || !selected || selected === current}>
            {saving ? 'Зберігаю…' : 'Зберегти аватарку'}
          </button>
        </footer>
      </form>
    </dialog>
  </>;
}
