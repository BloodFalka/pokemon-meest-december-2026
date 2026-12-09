const {search, hash} = location;
const view = new URLSearchParams(search).get('view');
const shared = new URLSearchParams(hash.slice(1));
if (view === 'cards' || view === 'binder' || view === 'lots' || shared.has('shared') || shared.has('розподіл')) {
  location.replace(import.meta.env.BASE_URL + 'purchases.html' + search + hash);
} else {
  void import('./sets');
}
