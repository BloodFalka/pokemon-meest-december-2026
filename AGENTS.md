# Оновлення Покі Колектора

Основний репозиторій — `BloodFalka/pokemon-meest-december-2026`, гілка `main`. Фронтенд React + TypeScript + Vite лежить у `src/`, код Cloudflare Worker і міграції D1 — у `backend/`.

## Фронтенд

1. Перевір зміни з кореня репозиторію через `npm ci`, `npm run typecheck` і `npm run build`.
2. Пуш у `main` запускає `.github/workflows/pages.yml`. Workflow публікує кореневий `dist/` на GitHub Pages за шляхом `/pokemon-meest-december-2026/`.
3. Дочекайся успішного запуску Actions і перевір змінені сценарії на опублікованій збірці.
4. Довгі списки підвантажуй автоматично під час прокручування за допомогою `useLoadMoreOnScroll` із `src/app/useInfiniteWindow.ts`. Лишай кнопку «Показати ще» як запасний спосіб. Призупиняй автопідвантаження під час запиту, після помилки й коли відкрито модальне вікно.

## Бекенд

1. Розробку веди в `backend/`. З кореня запусти `npm --prefix backend run build` і `npm --prefix backend run validate`. Нові зміни схеми додавай окремою міграцією в `backend/drizzle/` із записом у журналі міграцій.
2. Публікуй окремо через інструкцію Sites. Візьми `project_id` з `backend/.openai/hosting.json`, звір чинний сайт і відкрий його вихідний репозиторій із новими дозволами. Синхронізуй у його корінь вихідні файли з релізного коміту GitHub у `backend/`. Доступ до Git і секрети передавай через підтримувані інструменти Sites.
3. Збери архів через `site-workflow.mjs` з інструкції Sites. Передай архів і SHA коміту в репозиторії Sites до `save_site_version`, потім опублікуй версію через `deploy_site_version` із поточним рівнем доступу.
4. Дочекайся успішного деплою та перевір API на `https://pokemon-meest-shared.abiboblf.chatgpt.site`. Для звичайної перевірки каталогу запит `/catalog/ja/sets/M6a` має повернути 176 карт. База D1 і сховище R2 підключені до чинного Site.

## Імпорт каталогу

`.github/workflows/catalog.yml` запускає `scripts/sync-catalog.mjs` для оновлення чеклістів, історії цін та зображень. Імпортер авторизується в бекенді через GitHub Actions OIDC. Для змін контракту імпорту спочатку опублікуй сумісний Worker, потім перевір успішний запуск імпортера.

Зображення TCGdex обробляються пакетами до 6 000 карткових шляхів за запуск. Для ручного запуску `catalog.yml` можна задати інший `image_batch`. Значення `0` виводить кількість і розмір файлів у R2, покриття двома мініатюрами та залишок черги.

## Окреме сховище Cloudflare R2

1. Створи бакет Standard `one-last-dep-media` у власному акаунті Cloudflare. Збери воркер командою `npm --prefix backend run build:media` і опублікуй через `wrangler deploy --config backend/wrangler.media.jsonc`.
2. Воркера `https://one-last-dep-media.poki-collector.workers.dev` використовує завдання `images` у GitHub Actions. Імпортер копіює фото з `public/photos/`, звіряє розміри й контрольні суми та додає нові зображення TCGdex. Для запису він використовує чинну авторизацію GitHub Actions OIDC. Для нового бакета задай `CATALOG_R2_ORIGIN` з його адресою та `CATALOG_R2_COPY_SOURCE=true` на час копіювання дзеркала зі сховища Sites.
3. GitHub Pages бере зображення з адреси воркера із суфіксом `/media`. Після перенесення в інший бакет прибери `CATALOG_R2_COPY_SOURCE` і онови `VITE_CATALOG_MEDIA_BASE_URL`. Після публікації перевір мініатюри, логотипи сетів та 3D-переглядач. Для повернення до сховища Sites задай `VITE_CATALOG_MEDIA_BASE_URL=https://pokemon-meest-shared.abiboblf.chatgpt.site/media` і повтори збірку.
