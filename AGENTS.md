# Оновлення Покі Колектора

Основний репозиторій — `BloodFalka/pokemon-meest-december-2026`, гілка `main`. Фронтенд React + TypeScript + Vite лежить у `src/`, код Cloudflare Worker і міграції D1 — у `backend/`.

## Фронтенд

1. Перевір зміни з кореня репозиторію через `npm ci`, `npm run typecheck` і `npm run build`.
2. Пуш у `main` запускає `.github/workflows/pages.yml`. Workflow публікує кореневий `dist/` на GitHub Pages за шляхом `/pokemon-meest-december-2026/`.
3. Дочекайся успішного запуску Actions і перевір змінені сценарії на опублікованій збірці.

## Бекенд

1. Розробку веди в `backend/`. З кореня запусти `npm --prefix backend run build` і `npm --prefix backend run validate`. Нові зміни схеми додавай окремою міграцією в `backend/drizzle/` із записом у журналі міграцій.
2. Публікуй окремо через інструкцію Sites. Візьми `project_id` з `backend/.openai/hosting.json`, звір чинний сайт і відкрий його вихідний репозиторій із новими дозволами. Синхронізуй у його корінь вихідні файли з релізного коміту GitHub у `backend/`. Доступ до Git і секрети передавай через підтримувані інструменти Sites.
3. Збери архів через `site-workflow.mjs` з інструкції Sites. Передай архів і SHA коміту в репозиторії Sites до `save_site_version`, потім опублікуй версію через `deploy_site_version` із поточним рівнем доступу.
4. Дочекайся успішного деплою та перевір API на `https://pokemon-meest-shared.abiboblf.chatgpt.site`. Для звичайної перевірки каталогу запит `/catalog/ja/sets/M6a` має повернути 176 карт. База D1 і сховище R2 підключені до чинного Site.

## Імпорт каталогу

`.github/workflows/catalog.yml` запускає `scripts/sync-catalog.mjs` для оновлення чеклістів, історії цін та зображень. Імпортер авторизується в бекенді через GitHub Actions OIDC. Для змін контракту імпорту спочатку опублікуй сумісний Worker, потім перевір успішний запуск імпортера.
