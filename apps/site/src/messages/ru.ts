import type { Messages } from "./types.ts";

const publicStatistics = {
  label: "Публичная статистика",
  href: "https://telemetry.dopusk.dev/ru/",
};

export const ru = {
  locale: "ru",
  path: "/ru/",
  ogLocale: "ru_RU",
  ogImage: "og-ru.png",
  languageName: "Русский",
  meta: {
    title: "dopusk\u00a0— self-hosted управление доступами (open source IGA)",
    description:
      "Self-hosted жизненный цикл доступов в\u00a0Keycloak и\u00a0GitLab: заявки и\u00a0согласование, выдача, отзыв по\u00a0сроку, сверка drift и\u00a0неизменяемый audit log.",
  },
  skip: "Перейти к\u00a0содержимому",
  theme: { label: "Тема", system: "Системная тема", light: "Светлая тема", dark: "Тёмная тема" },
  nav: {
    label: "Разделы",
    screens: "Панель",
    features: "Возможности",
    connectors: "Коннекторы",
    runs: "Архитектура",
    install: "Установка",
    setup: "Настройка",
    star: "Поставить звезду на\u00a0GitHub",
  },
  hero: {
    eyebrow: "Self-hosted · Apache-2.0",
    title: "Доступы, которые выдают и\u00a0отзывают вовремя",
    lead: "Self-hosted управление доступами для инженерных команд: запросить, согласовать, выдать и\u00a0отозвать вовремя, с\u00a0неизменяемым журналом аудита.",
    primary: "Развернуть dopusk",
    secondary: "Открыть на\u00a0GitHub",
    demo: "Демо",
    status: "Open source · Apache-2.0 · анонимную статистику можно отключить",
    artLabel:
      "Жизненный цикл доступа dopusk в\u00a0виде циферблата: заявка, согласование, выдача, срок, который заканчивается вовремя, и\u00a0сверка, которая держит подключённые системы в\u00a0согласии с\u00a0каталогом.",
    imageAlt:
      "dopusk: Доступы, которые выдают и\u00a0отзывают вовремя. Веб-панель: заявка на\u00a0два доступа ждёт согласования",
    stations: ["Заявка", "Согласование", "Выдача", "Отзыв", "Сверка"],
  },
  panel: {
    eyebrow: "Веб-панель",
    title: "Все сценарии в\u00a0одном интерфейсе",
    lead: "Переключайте экраны, чтобы посмотреть каталог, согласования, оффбординг, сверку drift и\u00a0журнал аудита.",
    switcherLabel: "Кто работает в\u00a0панели",
    groups: [
      {
        id: "employees",
        icon: "key",
        label: "Сотрудники",
        hint: "Запросить доступ и\u00a0следить за\u00a0сроком",
        screens: [
          {
            id: "catalog",
            label: "Каталог доступов",
            caption:
              "Доступы с\u00a0владельцами и\u00a0сроками; в\u00a0одной заявке\u00a0— несколько позиций.",
            file: "catalog.png",
            alt: "Веб-панель dopusk: каталог доступов с\u00a0фильтрами систем и\u00a0списком доступов",
          },
          {
            id: "my-access",
            label: "Мои доступы",
            caption:
              "Активные права и\u00a0их\u00a0сроки: продлить или отказаться до\u00a0окончания.",
            file: "my-access.png",
            alt: "Веб-панель dopusk: экран «Мои доступы» со\u00a0списком активных прав и\u00a0шкалой срока",
          },
        ],
      },
      {
        id: "owners",
        icon: "checkSquare",
        label: "Владельцы",
        hint: "Согласовать заявки и\u00a0видеть держателей",
        screens: [
          {
            id: "approvals",
            label: "Согласования",
            caption: "Очередь по\u00a0авторам, пакетное решение и\u00a0запрет согласовать себе.",
            file: "approvals.png",
            alt: "Веб-панель dopusk: очередь согласований с\u00a0позициями, ожидающими решения",
          },
          {
            id: "request",
            label: "Карточка заявки",
            caption: "Шаг согласования, ход выдачи и\u00a0события по\u00a0каждой позиции.",
            file: "request.png",
            alt: "Веб-панель dopusk: карточка заявки с\u00a0шагами согласования, прогрессом и\u00a0лентой событий",
          },
          {
            id: "resource",
            label: "Карточка доступа",
            caption: "Держатели, правила согласования, владельцы и\u00a0режим сверки.",
            file: "resource.png",
            alt: "Веб-панель dopusk: карточка доступа со\u00a0списком держателей, свойствами и\u00a0владельцами",
          },
        ],
      },
      {
        id: "admins",
        icon: "settings",
        label: "Админы",
        hint: "Сверка, аудит и\u00a0оффбординг",
        screens: [
          {
            id: "drift",
            label: "Сверка drift",
            caption:
              "Лишние и\u00a0недостающие права в\u00a0системах: принять, связать или привести.",
            file: "drift.png",
            alt: "Веб-панель dopusk: экран сверки drift с\u00a0найденными расхождениями и\u00a0режимом системы",
          },
          {
            id: "audit",
            label: "Журнал аудита",
            caption:
              "Заявки, решения, выдачи, отзывы и\u00a0настройки в\u00a0неизменяемом audit log.",
            file: "audit.png",
            alt: "Веб-панель dopusk: неизменяемый журнал аудита с\u00a0фильтрами по\u00a0действиям и\u00a0участникам",
          },
          {
            id: "person",
            label: "Люди и\u00a0оффбординг",
            caption: "Права и\u00a0история сотрудника; оффбординг отзывает всё одним действием.",
            file: "person.png",
            alt: "Веб-панель dopusk: карточка сотрудника с\u00a0активными доступами, историей и\u00a0кнопкой оффбординга",
          },
        ],
      },
    ],
  },
  features: {
    eyebrow: "Возможности",
    title: "Сделано для ежедневной эксплуатации",
    lead: "Держит целевые системы в\u00a0порядке и\u00a0не\u00a0стоит на\u00a0пути SSO в\u00a0ваши инструменты.",
    cards: [
      {
        art: "catalog",
        title: "Каталог доступов",
        text: "Системы, владельцы, классы согласования и\u00a0правила срока в\u00a0одном месте. Заявки\u00a0— для себя или коллеги.",
      },
      {
        art: "approvals",
        title: "Согласование в\u00a01–2\u00a0шага",
        text: "Привилегированный доступ может требовать два решения от\u00a0разных людей, с\u00a0уведомлениями в\u00a0почте и\u00a0мессенджере.",
      },
      {
        art: "expiry",
        title: "Сроки и\u00a0оффбординг",
        text: "Напоминания позволяют продлить или сдать доступ до\u00a0окончания срока. Оффбординг снимает все права одной операцией.",
      },
      {
        art: "drift",
        title: "Сверка drift",
        text: "Регулярная проверка сравнивает системы с\u00a0dopusk: фиксирует drift в\u00a0режиме `observe` или исправляет в\u00a0`enforce`.",
      },
      {
        art: "audit",
        title: "Неизменяемый audit log",
        text: "Решения, выдачи и\u00a0отзывы пишутся в\u00a0одной транзакции с\u00a0изменением и\u00a0защищены ролями БД и\u00a0триггером.",
      },
      {
        art: "isolated",
        title: "Вне контура SSO",
        text: "Если dopusk недоступен, выданные доступы продолжают работать. Секреты коннекторов изолированы в\u00a0`worker`.",
      },
    ],
  },
  connectors: {
    eyebrow: "Коннекторы",
    title: "Готовые интеграции и\u00a0connector kit",
    lead: "Сейчас доступны два коннектора, а\u00a0connector kit позволяет подключать новые системы без правки ядра.",
    items: [
      {
        kind: "keycloak",
        title: "Keycloak",
        badge: "Доступен",
        text: "Группы, роли групп, членство, учётные записи и\u00a0вход по\u00a0OIDC.",
      },
      {
        kind: "gitlab",
        title: "GitLab",
        badge: "Доступен",
        text: "Участники проектов и\u00a0групп со\u00a0сроком действия, управление пользователями.",
      },
      {
        kind: "kit",
        title: "Connector kit",
        badge: "Расширяемый",
        text: "Идемпотентный интерфейс для новых систем: логика заявок, согласований и\u00a0аудита остаётся общей.",
      },
    ],
  },
  runs: {
    eyebrow: "Архитектура",
    title: "Один образ, одна база PostgreSQL",
    lead: "Процессы `api`, `worker` и\u00a0`migrate` запускаются из\u00a0одного образа со\u00a0строгой изоляцией секретов.",
    arch: {
      ariaLabel:
        "Схема архитектуры: браузер обращается к\u00a0dopusk api по\u00a0HTTPS. dopusk api использует IdP по\u00a0OIDC только для SSO и\u00a0подключается к\u00a0PostgreSQL по\u00a0SQL. dopusk worker подключается к\u00a0PostgreSQL по\u00a0SQL, хранит секреты коннекторов, управляет целевыми системами через коннекторы (например, Keycloak и\u00a0GitLab) и\u00a0отправляет уведомления в\u00a0почту и\u00a0мессенджер.",
      https: "HTTPS",
      sql: "SQL",
      oidc: "OIDC",
      browser: "Браузер",
      browserSub: "веб-панель",
      api: "dopusk api",
      apiSub: "API и\u00a0панель",
      idp: "IdP",
      idpSub: "только SSO",
      db: "PostgreSQL",
      dbSub: "данные · audit · очередь",
      dbNote: "без секретов",
      worker: "dopusk worker",
      workerSub: "хранит секреты",
      systems: "Целевые системы",
      systemsSub: "через коннекторы",
      systemsExamples: "напр. Keycloak, GitLab",
      notify: "Уведомления",
      notifySub: "почта, мессенджер",
    },
    facts: [
      "`api` и\u00a0`worker` общаются только через PostgreSQL.",
      "Во\u00a0внешние системы ходит только `worker`, и\u00a0только у\u00a0него есть секреты; в\u00a0базе секретов нет.",
      "Изменение состояния, запись в\u00a0audit log и\u00a0задача в\u00a0очереди фиксируются в\u00a0одной транзакции.",
      {
        text: "По умолчанию `worker` раз в\u00a0сутки отправляет анонимный отчёт с\u00a0версией и\u00a0диапазонами размеров. Отправку можно отключить в\u00a0настройках или переменной `DOPUSK_TELEMETRY=off`.",
        link: publicStatistics,
      },
    ],
    link: { label: "Подробная архитектура", path: "docs/ARCHITECTURE.md" },
  },
  install: {
    eyebrow: "Запуск",
    title: "Попробуйте dopusk или разверните у\u00a0себя",
    lead: "Откройте демо в\u00a0браузере или выберите, где запустить dopusk.",
    switcherLabel: "Варианты быстрого старта",
    methods: [
      {
        id: "demo",
        icon: "browser",
        label: "Демо",
        summary:
          "Посмотрите заявки и\u00a0согласования в\u00a0браузере на\u00a0демонстрационных данных",
        link: { label: "Открыть демо", href: "/demo/" },
      },
      {
        id: "codespaces",
        icon: "terminal",
        label: "Codespaces",
        summary:
          "Запустите последний релиз с\u00a0демонстрационными данными в\u00a0GitHub Codespaces",
        link: {
          label: "Открыть в\u00a0Codespaces",
          href: "https://codespaces.new/Nottoad/dopusk?quickstart=1",
        },
      },
      {
        id: "compose",
        icon: "server",
        label: "Docker Compose",
        summary: "Запустите демо на\u00a0одном хосте с\u00a0PostgreSQL, Keycloak и\u00a0Mailpit",
        commands: [
          "git clone https://github.com/nottoad/dopusk.git",
          "cd dopusk/deploy/compose/full",
          "[ -e .env ] || install -m 600 .env.example .env",
          "# Укажите в .env тег релиза без v в DOPUSK_VERSION",
          "docker compose config -q && docker compose up -d",
        ],
        link: {
          label: "Смотреть руководство",
          path: "deploy/compose/full/README.md",
        },
      },
      {
        id: "k8s",
        icon: "settings",
        label: "Kubernetes",
        summary: "Разверните через Helm со\u00a0своей базой PostgreSQL и\u00a0realm Keycloak",
        commands: [
          "helm upgrade --install dopusk oci://ghcr.io/nottoad/charts/dopusk \\",
          "  --namespace dopusk --create-namespace \\",
          "  --version <version> \\",
          "  -f values.yaml",
        ],
        link: { label: "Установка в\u00a0Kubernetes", path: "docs/ru/INSTALL.md" },
      },
    ],
  },
  setup: {
    eyebrow: "Первая настройка",
    title: "Четыре шага от\u00a0установки до\u00a0первой заявки",
    lead: "Мастер в\u00a0панели проводит первого админа по\u00a0настройке. Любой шаг можно пропустить и\u00a0вернуться к\u00a0нему позже.",
    steps: [
      {
        title: "Вход и\u00a0язык",
        text: "Кто может войти впервые и\u00a0какой язык по\u00a0умолчанию.",
      },
      {
        title: "Системы",
        text: "Проверка подключения и\u00a0первый снимок каждой системы. Сами системы не\u00a0меняются.",
      },
      {
        title: "Импорт",
        text: "Группы из\u00a0снимка становятся доступами в\u00a0каталоге, их\u00a0участники входят по\u00a0приглашению.",
      },
      {
        title: "Люди и\u00a0владельцы",
        text: "Второй админ, чтобы никто не\u00a0согласовал свою заявку, и\u00a0владельцы систем.",
      },
    ],
    result: {
      title: "Дальше\u00a0— первая заявка",
      text: "Итог показывает, что ещё не\u00a0сделано. Сотрудник выбирает доступ в\u00a0каталоге, владелец согласует, dopusk выдаёт доступ в\u00a0системе и\u00a0снимает по\u00a0сроку.",
    },
    screen: {
      label: "Первая настройка",
      alt: "Веб-панель dopusk: мастер первой настройки с\u00a0четырьмя пройденными шагами и\u00a0итогом",
    },
    link: { label: "Первая настройка в\u00a0руководстве", path: "docs/ADMIN.md#initial-setup" },
  },
  docs: {
    title: "Документация",
    note: "Документация пока на\u00a0английском.",
    groups: [
      {
        title: "Пользователям",
        links: [{ label: "Руководство пользователя", path: "docs/USER.md" }],
      },
      {
        title: "Эксплуатация",
        links: [
          { label: "Руководство администратора", path: "docs/ADMIN.md" },
          { label: "Установка", path: "docs/INSTALL.md" },
          { label: "Статистика использования", path: "docs/TELEMETRY.md" },
          publicStatistics,
          { label: "Внедрение", path: "docs/ADOPTION.md" },
          { label: "Runbooks", path: "docs/runbooks/" },
        ],
      },
      {
        title: "Разработка",
        links: [
          { label: "Архитектура", path: "docs/ARCHITECTURE.md" },
          { label: "API", path: "docs/API.md" },
          { label: "Как участвовать", path: "CONTRIBUTING.md" },
        ],
      },
    ],
  },
  footer: {
    license: "Apache License 2.0",
    copyright: "©\u00a0{year}\u00a0Nikolai Markov, участники и\u00a0Nottoad",
    github: "GitHub",
    security: "Безопасность",
    privacy: "Без cookies, аналитики и\u00a0сторонних запросов",
  },
  notFound: {
    title: "Страница не\u00a0найдена",
    text: "По\u00a0этому адресу ничего нет.",
    home: "На\u00a0главную",
  },
} satisfies Messages;
