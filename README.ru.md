[English](README.md) | Русский

<div align="center">

<img alt="dopusk" src="docs/design/logo/wordmark.svg#gh-light-mode-only" width="190">
<img alt="dopusk" src="docs/design/logo/wordmark-dark.svg#gh-dark-mode-only" width="190">

**Доступы, которые запрашивают, согласуют, выдают и отзывают вовремя.**

Self-hosted управление жизненным циклом доступов для инженерных команд:
заявка → согласование → автоматическая выдача → истечение срока или продление → отзыв → оффбординг.

<img alt="Жизненный цикл доступа dopusk в виде циферблата: заявка, согласование, выдача, срок, который заканчивается вовремя, сверка" src="docs/screens/readme/dial-ru-light.svg#gh-light-mode-only" width="560">
<img alt="Жизненный цикл доступа dopusk в виде циферблата: заявка, согласование, выдача, срок, который заканчивается вовремя, сверка" src="docs/screens/readme/dial-ru-dark.svg#gh-dark-mode-only" width="560">

[![CI](https://github.com/nottoad/dopusk/actions/workflows/ci.yml/badge.svg)](https://github.com/nottoad/dopusk/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Релиз](https://img.shields.io/github/v/release/Nottoad/dopusk)](https://github.com/nottoad/dopusk/releases)
[![DCO](https://img.shields.io/badge/DCO-required-brightgreen.svg)](https://developercertificate.org/)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-fe5196.svg?logo=conventionalcommits&logoColor=white)](https://www.conventionalcommits.org/)
<br>
[![Bun](https://img.shields.io/badge/Bun-1.4-000000.svg?logo=bun&logoColor=white)](https://bun.sh/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169e1.svg?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg?logo=react&logoColor=black)](https://react.dev/)

[Возможности](#возможности) · [Коннекторы](#коннекторы) · [Архитектура](#архитектура) · [Быстрый старт](#быстрый-старт) · [Документация](#документация) · [Участие](#участие)

[![Открыть в GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/Nottoad/dopusk?quickstart=1)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens/readme/hero-ru-dark.png">
  <img alt="Веб-панель dopusk: заявка на доступ, ожидающая согласования, каталог доступов и отчёт сверки" src="docs/screens/readme/hero-ru-light.png" width="100%">
</picture>

<sub>Скриншоты на русском в <a href="docs/screens/">светлой</a> и <a href="docs/screens/ru/dark/">тёмной</a> темах и на английском в <a href="docs/screens/en/light/">светлой</a> и <a href="docs/screens/en/dark/">тёмной</a> темах. Картинку панели пересобирает <code>bun run screens:readme</code>, циферблат — <code>bun run --cwd apps/site readme-dial</code>.</sub>

</div>

---

## Зачем

В командах из нескольких десятков человек доступы обычно раздают вручную: сообщением в чате, группой в IdP, добавленным участником в проект — и никто не вспоминает их забрать. dopusk хранит один источник правды о том, у кого какой доступ должен быть, до какого срока и кто его согласовал, и приводит целевые системы к этому состоянию через коннекторы.

dopusk никогда не стоит на пути входа в ваши инструменты: если он недоступен, выданные доступы продолжают работать.

## Возможности

- **Главная** — панель запуска рабочих ресурсов из действующих доступов с закреплением плиток в браузере и блоком **«Что сейчас»** для ожидающих согласований и истекающих сроков.
- **Каталог доступов и заявки с несколькими позициями** — системы и доступы с владельцами, тегами, классами согласования, связями покрытия и правилами срока; в одну заявку можно добавить несколько позиций — для себя или другого человека.
- **Согласование и автоодобрение** — один или два шага без согласования своей заявки, с уведомлениями в почте и мессенджере; опциональное автосогласование первого шага, когда владелец системы или позиции запрашивает свой обычный доступ для другого.
- **Сроки, отзыв и оффбординг** — автоматическая выдача и отзыв через коннекторы, строгий срок с напоминаниями и продлением, смена уровня доступа, досрочный отказ, а также онбординг и оффбординг одной операцией.
- **Сверка расхождений** — dopusk — источник правды; лишние, отсутствующие права и настройки групп фиксируются (`observe`) или исправляются (`enforce`).
- **Импорт каталога и участников** — перенос существующих групп, команд, ролей и участников из снимков в черновики каталога без разрыва действующих доступов, с плавным переходом от `observe` к `enforce`.
- **Журнал аудита с хеш-цепочкой** — журнал только для добавления записей, защищённый ролями БД, триггером и хеш-цепочкой с проверкой командой `dopusk audit verify`.
- **MCP-адаптер** — опциональный сервер по stdio и HTTP со scoped-токенами для агентов: чтение доступов, подача заявок, согласование обычных позиций и разбор расхождений с теми же правилами и аудитом ([MCP.md](docs/MCP.md)).
- **Веб-панель** на английском и русском, со светлой и тёмной темой.

## Коннекторы

Коннекторы идемпотентны и изолированы внутри `worker`, поэтому новые целевые системы добавляются через connector kit без изменения логики заявок, согласования и аудита. Для входа по OIDC поддерживаются Keycloak и Google Workspace ([Установка](docs/ru/INSTALL.md)).

- **Keycloak** — группы, роли групп (realm и client), членство, учётные записи, сверка настроек групп и вход по OIDC.
- **GitLab** — членство в группах и проектах с уровнем доступа на выдаче и сроком, импорт дерева групп и управление пользователями.
- **GitHub** — членство в организации и командах через GitHub App, уровни в командах и импорт в каталог.
- **Google Workspace** — вход через Google OIDC и прямое членство в выделенных группах Google через Directory API.
- **PostgreSQL** — членство в настроенных групповых ролях с беспарольными личными или JIT-учётками и завершением сеансов при отзыве.
- **Kubernetes** — `RoleBinding` в выделенных namespace по настроенной лестнице `ClusterRole` для пользователей OIDC, с ограничением через RBAC и `ValidatingAdmissionPolicy`.
- **Tailscale** — членство в выделенных группах политики tailnet через OAuth, с проверкой ETag и импортом связанных пользователей.
- **Headscale** — членство в выделенных группах политики self-hosted Headscale по API-ключу, с проверкой версий и импортом связанных пользователей.
- **SSH-сертификаты** — короткоживущие пользовательские сертификаты OpenSSH, подписанные ключом Ed25519 CA в `worker`, для действующих доступов к группам хостов.
- **WireGuard / AmneziaWG** — управление пирами через отдельный агент на шлюзе, с доставкой `.conf` и QR-кода по почте или одноразовым скачиванием в браузере.
- **Connector kit** — расширяемый интерфейс (`packages/connector-kit`) для добавления других систем.

## Архитектура

Один образ, одна база данных PostgreSQL, одна точка входа `dopusk <command>`:

| Процесс | Ответственность |
|---|---|
| `dopusk api` | HTTP API, вход через OIDC, отдача веб-панели |
| `dopusk worker` | очередь заданий, расписания, сверка, уведомления, вызовы коннекторов |
| `dopusk migrate` | миграции, очереди, первый администратор |
| `dopusk admin` | аварийные команды |

```
 browser ──HTTPS──> api ──SQL──> PostgreSQL <──SQL── worker ──> целевые системы (через коннекторы)
                     │                                 └──────> уведомления (почта, мессенджер)
                     └─OIDC──> IdP (только вход)
```

- `api` и `worker` общаются только через базу.
- Только `worker` достаёт до внешних систем и держит секреты коннекторов; база не хранит секретов.
- Изменение состояния, запись аудита и задание пишутся в одной транзакции (transactional outbox на pg-boss).

Подробности: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Технологический стек

| Слой | Выбор |
|---|---|
| Runtime | Bun, TypeScript, Bun workspaces |
| API | Elysia + Eden Treaty, zod |
| Данные | PostgreSQL 18, Kysely, pg-boss |
| Аутентификация | better-auth (OIDC, плагин admin) |
| Веб | React 19, Vite, TanStack Router / Query / Form / Table, Base UI, Tailwind CSS 4 |
| Наблюдаемость | LogTape, OpenTelemetry, метрики Prometheus |
| Доставка | образ контейнера на GHCR, Helm chart, Docker Compose |

Точные версии: [docs/STACK.md](docs/STACK.md).

## Статус

Релизы выходят регулярно. Версии в формате CalVer `YYYY.M.MICRO` и заметки к релизам опубликованы в [GitHub Releases](https://github.com/nottoad/dopusk/releases).

Текущие задачи — в [GitHub Issues](https://github.com/nottoad/dopusk/issues), крупные идеи — в вехе [Later](https://github.com/nottoad/dopusk/milestone/1).

## Быстрый старт

[Откройте в Codespaces](https://codespaces.new/Nottoad/dopusk?quickstart=1), чтобы запустить последний релиз с демонстрационными данными. Когда откроется панель, пройдите шаги входа и подачи заявки ниже по [перенаправленным адресам](docs/ru/INSTALL.md#попробовать-в-github-codespaces).

Локальный стенд поднимает PostgreSQL, тестовый realm Keycloak, Mailpit, стаб GitLab, `api` и `worker` в Docker Compose. Шаги ниже проведут от клона репозитория до доступа, который dopusk запросил, согласовал и выдал.

**Перед началом**

- Bun 1.4 и Docker с Compose v2 (`docker compose version`); демон Docker запущен.
- Свободные порты на `127.0.0.1` (стенд не публикуется на другие машины): `3000` панель, `8080` Keycloak, `8025` Mailpit, `1025` SMTP, `5432` PostgreSQL, `8089` стаб GitLab, `9464` метрики. Если порт занят, задайте его переменную `DOPUSK_STAND_*_PORT` ([список](deploy/compose/README.md#urls)).
- Браузер, в котором открываются приватные окна.

```sh
git clone https://github.com/nottoad/dopusk.git && cd dopusk
bun install
bun run stand:up     # собирает образ, запускает сервисы, настраивает Keycloak; в конце печатает адреса и тестовые учётные записи
bun run stand:seed   # примерный каталог, владельцы систем и вход для @example.com
```

Первый `stand:up` собирает образ и занимает дольше всего. Запустите и `stand:seed`: до него войти может только администратор.

### Попробуйте: `carol` получает доступ к Dev Team

У каждой тестовой учётной записи пароль `test-user-password`. Выход из dopusk сохраняет сессию Keycloak, а приватные окна одного профиля браузера обычно делят общие cookie, поэтому второе окно снова войдёт как `carol`. Дайте каждой учётной записи свою сессию: другой браузер, отдельный профиль браузера или завершите сессию Keycloak между учётными записями по адресу <http://localhost:8080/realms/dopusk-test/protocol/openid-connect/logout> (подтвердите выход). Адреса ниже используют порты по умолчанию; если вы их переопределили, берите те, что напечатал `stand:up`.

1. В приватном окне первого браузера откройте <http://localhost:3000>, выберите **«Войти через SSO»** и войдите как `carol`.
2. Откройте **«Каталог»**, нажмите **«Запросить»** у *Dev Team*, выберите срок, добавьте обоснование и нажмите **«Отправить заявку»**.
3. Во втором браузере (или профиле) войдите как `alice`, владелец системы. Откройте **«На согласование»** (*«Ждут меня»*) и согласуйте заявку.
4. Вернувшись в окно `carol`, откройте **«Мои доступы»**: *Dev Team* появится как действующий, как только worker его выдаст. Mailpit на <http://localhost:8025> хранит письма, которые dopusk отправил по пути.
5. Откройте консоль Keycloak на <http://localhost:8080/admin/master/console/#/dopusk-test/groups> и войдите как `admin` с паролем `test-bootstrap-admin-password` (администратор Keycloak стенда, а не учётная запись dopusk). В **dev-team** → **Members** теперь есть `carol`, которая в начале была только в `/qa-team`.

Остановите стенд командой `bun run stand:down`; `bun run stand:reset` пересоздаёт его из фикстура. Порты, учётные записи, Mailpit и сдвиг часов: [deploy/compose/README.md](deploy/compose/README.md). Работа с панелью: [Руководство пользователя](docs/ru/USER.md).

Требования: Bun и Docker. О развёртывании — [Установка](docs/ru/INSTALL.md) (Kubernetes, Helm chart), [deploy/compose/minimal/README.md](deploy/compose/minimal/README.md) (Docker Compose на одном хосте) или [deploy/compose/full/README.md](deploy/compose/full/README.md) (весь стек с Keycloak, Mailpit, Prometheus и Grafana на одном хосте: демо, не для продакшена).

## Документация

Полный указатель документации по аудиториям: [docs/README.md](docs/README.md) (англ.) и его карта русских документов [docs/ru/README.md](docs/ru/README.md). Документы без русского перевода ниже помечены «англ.».

**Использование и эксплуатация**

| Документ | Для кого |
|---|---|
| [Руководство пользователя](docs/ru/USER.md) | запрос, продление и согласование доступов; мои доступы; люди |
| [Руководство администратора](docs/ru/ADMIN.md) | роли, настройки, каталог, импорт, drift, ротация секретов |
| [Adoption](docs/ADOPTION.md) (англ.) | блоки `removed` Terraform, импорт и постепенный переход `observe` → `enforce` |
| [Установка](docs/ru/INSTALL.md) | Kubernetes, values Helm chart, секреты, проверка коннекторов; [Docker Compose на одном хосте](deploy/compose/minimal/README.md); [весь стек на одном хосте](deploy/compose/full/README.md) (демо) |
| [Runbooks](docs/runbooks/) (англ.) | сбои, ошибки коннекторов, компрометация учётных данных, восстановление |
| [Локальный стенд](deploy/compose/README.md) (англ.) | стенд в Docker Compose, тестовые учётные записи, сдвиг часов |

**Разработка**

| Документ | Содержание |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) (англ.) | архитектура системы, модель данных, машины состояний, надёжность, коннекторы, риски |
| [adr/](docs/adr/) (англ.) | записи архитектурных решений |
| [API.md](docs/API.md) (англ.) | канонические HTTP-маршруты и конверт ошибок |
| [MCP.md](docs/MCP.md) (англ.) | опциональный MCP-адаптер по stdio и HTTP, scoped-токены и инструменты |
| [STACK.md](docs/STACK.md) (англ.) | стек и зафиксированные версии |
| [TESTING.md](docs/TESTING.md) (англ.) | политика тестирования и минимальный объём автоматических тестов |
| [UI.md](docs/UI.md) (англ.) | токены веб-панели, поверхности, компоненты, шаблоны страниц, поведение экранов, графика |
| [apps/site/](apps/site/README.md) (англ.) | лендинг `dopusk.dev`: статичные страницы на английском и русском в стилях панели |
| [apps/telemetry/](apps/telemetry/README.md) (англ.) | приёмник отчётов об использовании, хранение данных, локальные тесты и развёртывание |
| [WRITING.md](docs/WRITING.md) (англ.) | правила текстов интерфейса, шаблоны, каталог причин и таблица терминов RU → EN |
| [design/logo/](docs/design/logo/README.md) (англ.) | словесный знак и логотипы dopusk |

**Стенд:** [Быстрый старт](#быстрый-старт) · **Участие:** [CONTRIBUTING.md](CONTRIBUTING.md) · [AGENTS.md](AGENTS.md)

## Участие

Issues и pull requests приветствуются; мейнтейнер проверяет и вливает каждое изменение.
Начните с [CONTRIBUTING.md](CONTRIBUTING.md): правила, локальные проверки, Conventional Commits и
sign-off DCO (`git commit -s`, без CLA). Чтобы поднять рабочее окружение, следуйте [Быстрому старту](#быстрый-старт).
Правила для людей и AI-агентов: [AGENTS.md](AGENTS.md).

Участие регулируется [Кодексом поведения](CODE_OF_CONDUCT.md). Об уязвимостях безопасности
сообщайте приватно через GitHub private vulnerability reporting, как описано в
[SECURITY.md](SECURITY.md); не открывайте по ним публичный issue.

## Лицензия

[Apache License 2.0](LICENSE).
