import type { Messages } from "./types.ts";

export const ru = {
  locale: "ru",
  path: "/ru/",
  ogLocale: "ru_RU",
  languageName: "Русский",
  meta: {
    title: "dopusk\u00a0— self-hosted управление жизненным циклом доступов",
    description:
      "Self-hosted сервис управления жизненным циклом доступов: заявки, согласование, выдача, отзыв по\u00a0сроку, сверка drift и\u00a0неизменяемый audit log.",
  },
  skip: "Перейти к\u00a0содержимому",
  nav: {
    label: "Разделы",
    how: "Как работает",
    screens: "Панель",
    features: "Возможности",
    connectors: "Коннекторы",
    runs: "Архитектура",
    install: "Установка",
    github: "GitHub",
  },
  hero: {
    eyebrow: "Self-hosted · Apache-2.0",
    title: "Доступы, которые выдают и\u00a0отзывают вовремя",
    lead: "Self-hosted управление доступами для инженерных команд: запросить, согласовать, выдать и\u00a0отозвать вовремя, с\u00a0неизменяемым журналом аудита.",
    primary: "Развернуть dopusk",
    secondary: "Открыть на\u00a0GitHub",
    status: "Open source · Apache-2.0 · без телеметрии",
    artLabel:
      "Жизненный цикл доступа dopusk в\u00a0виде циферблата: заявка, согласование, выдача, срок, который заканчивается вовремя, и\u00a0сверка, которая держит подключённые системы в\u00a0согласии с\u00a0каталогом.",
    imageAlt: "Веб-панель dopusk: каталог доступов, согласование заявок и\u00a0сверка drift",
  },
  how: {
    eyebrow: "Жизненный цикл",
    title: "Четыре шага от\u00a0заявки до\u00a0отзыва",
    lead: "Один каталог хранит, у\u00a0кого какой доступ, до\u00a0какого срока и\u00a0кто его согласовал.",
    steps: [
      {
        art: "request",
        title: "Заявка",
        text: "Выберите доступ в\u00a0каталоге, укажите срок и\u00a0причину. В\u00a0одной заявке может быть несколько позиций.",
      },
      {
        art: "approve",
        title: "Согласование",
        text: "Владельцы решают в\u00a0один или два шага. Согласовать свою заявку нельзя.",
      },
      {
        art: "grant",
        title: "Выдача",
        text: "Процесс `worker` автоматически применяет решение в\u00a0целевых системах через идемпотентный коннектор.",
      },
      {
        art: "revoke",
        title: "Отзыв вовремя",
        text: "Временный доступ снимается по\u00a0сроку, а\u00a0при оффбординге\u00a0— одной операцией.",
      },
    ],
  },
  panel: {
    eyebrow: "Веб-панель",
    title: "Все сценарии в\u00a0одном интерфейсе",
    lead: "Переключайте экраны, чтобы посмотреть каталог, согласования, оффбординг, сверку drift и\u00a0журнал аудита.",
    switcherLabel: "Экраны панели",
    screens: [
      {
        id: "catalog",
        icon: "grid",
        label: "Каталог доступов",
        caption:
          "Список доступов с\u00a0владельцами и\u00a0сроками и\u00a0боковая корзина для заявки из\u00a0нескольких позиций.",
        file: "catalog.png",
        alt: "Веб-панель dopusk: каталог доступов с\u00a0фильтрами систем, сроками и\u00a0открытой корзиной заявки",
      },
      {
        id: "approvals",
        icon: "checkSquare",
        label: "Согласования",
        caption:
          "Очередь заявок, сгруппированная по\u00a0автору, с\u00a0пакетным решением и\u00a0запретом согласовать себе.",
        file: "approvals.png",
        alt: "Веб-панель dopusk: очередь согласований с\u00a0позициями, ожидающими решения",
      },
      {
        id: "request",
        icon: "inbox",
        label: "Карточка заявки",
        caption:
          "Статус согласования, прогресс автоматической выдачи и\u00a0хронология событий по\u00a0каждой позиции.",
        file: "request.png",
        alt: "Веб-панель dopusk: карточка заявки с\u00a0шагами согласования, прогрессом и\u00a0лентой событий",
      },
      {
        id: "my-access",
        icon: "key",
        label: "Мои доступы",
        caption:
          "Активные права сотрудника, остаток срока и\u00a0кнопки продления или добровольного отзыва.",
        file: "my-access.png",
        alt: "Веб-панель dopusk: экран «Мои доступы» со\u00a0списком активных прав и\u00a0шкалой срока",
      },
      {
        id: "resource",
        icon: "fileText",
        label: "Карточка доступа",
        caption:
          "Держатели доступа, правила согласования, владельцы и\u00a0режим сверки на\u00a0одном экране.",
        file: "resource.png",
        alt: "Веб-панель dopusk: карточка доступа со\u00a0списком держателей, свойствами и\u00a0владельцами",
      },
      {
        id: "person",
        icon: "users",
        label: "Люди и\u00a0оффбординг",
        caption:
          "Все активные права и\u00a0история сотрудника, плюс запуск оффбординга с\u00a0отключением учёток и\u00a0отзывом прав.",
        file: "person.png",
        alt: "Веб-панель dopusk: карточка сотрудника с\u00a0активными доступами, историей и\u00a0кнопкой оффбординга",
      },
      {
        id: "drift",
        icon: "gitCompare",
        label: "Сверка drift",
        caption:
          "Сравнение целевых систем с\u00a0каталогом: принять, связать с\u00a0сотрудником или привести к\u00a0эталону.",
        file: "drift.png",
        alt: "Веб-панель dopusk: экран сверки drift с\u00a0найденными расхождениями и\u00a0режимом системы",
      },
      {
        id: "audit",
        icon: "fileText",
        label: "Журнал аудита",
        caption:
          "Поиск по\u00a0всем заявкам, решениям, выдачам, отзывам и\u00a0изменениям настроек в\u00a0неизменяемом audit log.",
        file: "audit.png",
        alt: "Веб-панель dopusk: неизменяемый журнал аудита с\u00a0фильтрами по\u00a0действиям и\u00a0участникам",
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
    ],
    link: { label: "Подробная архитектура", path: "docs/ARCHITECTURE.md" },
  },
  install: {
    eyebrow: "Запуск",
    title: "Self-hosted: разверните у\u00a0себя",
    lead: "Выберите способ запуска\u00a0— от\u00a0локального стенда до\u00a0Docker Compose или Kubernetes.",
    switcherLabel: "Способ установки",
    methods: [
      {
        id: "stand",
        icon: "terminal",
        label: "Локальный стенд",
        summary:
          "Полный стенд на\u00a0localhost: PostgreSQL, тестовый IdP, перехватчик почты и\u00a0заглушка коннектора.",
        commands: [
          "git clone https://github.com/Nottoad/dopusk.git",
          "cd dopusk && bun install",
          "bun run stand:up",
          "bun run stand:seed",
        ],
        link: { label: "Быстрый старт", path: "README.md#quick-start" },
      },
      {
        id: "compose",
        icon: "server",
        label: "Docker Compose",
        summary:
          "Один хост: PostgreSQL, `migrate`, `api` и\u00a0`worker` с\u00a0настройкой через один `.env`.",
        commands: [
          "cd deploy/compose/minimal",
          "cp .env.example .env && chmod 600 .env",
          "docker compose config -q",
          "docker compose up -d",
        ],
        link: {
          label: "Руководство по\u00a0Docker Compose",
          path: "deploy/compose/minimal/README.md",
        },
      },
      {
        id: "k8s",
        icon: "settings",
        label: "Kubernetes",
        summary:
          "Helm chart и\u00a0образ в\u00a0GHCR со\u00a0ссылками на\u00a0существующие Kubernetes Secrets и\u00a0NetworkPolicy.",
        commands: [
          "helm upgrade --install dopusk oci://ghcr.io/nottoad/charts/dopusk \\",
          "  --namespace dopusk --create-namespace \\",
          "  -f values.yaml",
        ],
        link: { label: "Установка в\u00a0Kubernetes", path: "docs/INSTALL.md" },
      },
    ],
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
