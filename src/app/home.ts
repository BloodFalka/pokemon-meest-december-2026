const {search, hash} = location;
const params = new URLSearchParams(search);
const view = params.get('view');
const shared = new URLSearchParams(hash.slice(1));
if (view === 'cards' || view === 'binder' || view === 'lots' || shared.has('shared') || shared.has('розподіл')) {
  location.replace(import.meta.env.BASE_URL + 'purchases.html' + search + hash);
} else if (params.has('set')) {
  location.replace(import.meta.env.BASE_URL + 'sets.html' + search + hash);
} else {
  void import('./cards');
}
