# Оновлення Покі Колектора

Основний репозиторій — `BloodFalka/pokemon-meest-december-2026`, гілка `main`. Фронтенд React + TypeScript + Vite лежить у `src/`, API та міграції SQLite — у `backend/`.

## Робота в паралельних сесіях

Перед змінами звір актуальний `origin/main` і прочитай його `AGENTS.md`. Якщо основна тека має незбережені зміни, створи окремий worktree від актуального `origin/main`. Звір задачі, над якими працюють інші сесії, і включай у коміт лише свої зміни. Перед релізом ще раз звір вершину `origin/main` та врахуй уже опубліковані зміни.

## Фронтенд

1. Перевір зміни з кореня репозиторію через `npm ci`, `npm run typecheck` і `npm run build`.
2. Пуш у `main` запускає `.github/workflows/pages.yml`. Workflow публікує кореневий `dist/` на GitHub Pages за шляхом `/pokemon-meest-december-2026/`.
3. Дочекайся успішного запуску Actions і перевір змінені сценарії на опублікованій збірці.
4. Довгі списки підвантажуй автоматично під час прокручування за допомогою `useLoadMoreOnScroll` із `src/app/useInfiniteWindow.ts`. Лишай кнопку «Показати ще» як запасний спосіб. Призупиняй автопідвантаження під час запиту, після помилки й коли відкрито модальне вікно.

## Бекенд

1. Розробку веди в `backend/`. З кореня запусти `npm --prefix backend run build`, `npm --prefix backend run validate` і `node backend/railway/verify.mjs`. Нові зміни схеми додавай окремою міграцією в `backend/drizzle/` із записом у журналі міграцій.
2. Продакшен працює в Railway, проєкт `one-last-dep` у персональному workspace поруч із `bisyky`, сервіс `api`, середовище `production`. Корінь розгортання — `backend/` з його Dockerfile. Звір проєкт, середовище й сервіс перед змінами. Для CLI використовуй окрему авторизацію цього проєкту.
3. SQLite зберігається на диску Railway, змонтованому в `/data`. Шлях задає `COLLECTOR_DB_PATH`. API запускається одним інстансом. Перед зміною схеми перевір резервну копію й застосуй міграцію до окремої копії до заміни активного файлу.
4. Після деплою перевір `https://api-production-aa2e4444.up.railway.app/healthz` і `/catalog/ja/sets/M6a`. SQLite на диску Railway є єдиним робочим сховищем структурованих даних. Імпорт, API та його релізи працюють через Railway. Деталі розгортання є в `backend/README.md`. Зображення обслуговує R2.

Cloudflare D1 повністю виведено з експлуатації. Використовуй SQLite на Railway для продакшену, імпортів, міграцій і резервного копіювання бази.

## Імпорт каталогу

`.github/workflows/catalog.yml` запускає `scripts/sync-catalog.mjs` для оновлення чеклістів, історії цін та зображень. Імпортер авторизується в бекенді через GitHub Actions OIDC. Для змін контракту імпорту спочатку опублікуй сумісний API в Railway, потім перевір успішний запуск імпортера.

CardCorpus постачає нові сети, картки, варіанти, скани та ціни. Чеклісти зберігаються в SQLite. Сканами TCGdex і CardCorpus займається R2. Імпортер поповнює мініатюри CardCorpus пакетами, Worker зберігає більші скани під час першого запиту. Railway передає їх клієнтам, які користуються його API. Для ручної інвентаризації сховища запусти `catalog.yml` зі значенням `image_batch: 0`.

## Окреме сховище Cloudflare R2

1. Створи бакет Standard `one-last-dep-media` у власному акаунті Cloudflare. Збери воркер командою `npm --prefix backend run build:media` і опублікуй через `wrangler deploy --config backend/wrangler.media.jsonc`.
2. Воркера `https://one-last-dep-media.poki-collector.workers.dev` використовує завдання `images` у GitHub Actions. Імпортер копіює фото з `public/photos/` та звіряє розміри й контрольні суми. Для запису він використовує чинну авторизацію GitHub Actions OIDC. Для нового бакета задай `CATALOG_R2_ORIGIN` з його адресою та `CATALOG_R2_COPY_SOURCE=true` і `CATALOG_R2_COPY_ORIGIN` з HTTPS-адресою попереднього власного R2-воркера.
3. GitHub Pages бере зображення з адреси воркера із суфіксом `/media`. Після перенесення в інший бакет прибери `CATALOG_R2_COPY_SOURCE` і онови `VITE_CATALOG_MEDIA_BASE_URL`. Після публікації перевір мініатюри, логотипи сетів та 3D-переглядач.
