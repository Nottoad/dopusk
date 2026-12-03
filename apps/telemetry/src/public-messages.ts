export type Locale = keyof typeof publicMessages;

const productNames: Record<string, string> = {
  compose: "Docker Compose",
  helm: "Helm",
  github: "GitHub",
  gitlab: "GitLab",
  "google-workspace": "Google Workspace",
  keycloak: "Keycloak",
  kubernetes: "Kubernetes",
  postgres: "PostgreSQL",
};

export const publicMessages = {
  en: {
    brand: "dopusk",
    language: "Русский",
    title: "Usage statistics",
    utc: "UTC",
    reporting: "Reporting installations",
    unavailable: "Usage statistics are temporarily unavailable",
    noSummary: "Usage statistics will appear after the first daily update",
    noGroups: "No data reported",
    count: "Installations",
    belowThreshold: (minimum: string) => `Fewer than ${minimum}`,
    privacy: (minimum: string) =>
      `Groups with fewer than ${minimum} installations are combined under Other. We also combine groups when the total would reveal a small count. Counts below ${minimum} are withheld.`,
    other: "Other",
    withheld: "Withheld",
    unknown: "Unknown",
    sections: {
      version: { heading: "Versions", label: "Version" },
      deployment: { heading: "Deployment", label: "Method" },
      country: { heading: "Countries", label: "Country" },
      connector: { heading: "Connectors", label: "Type" },
    },
    productNames,
  },
  ru: {
    brand: "dopusk",
    language: "English",
    title: "Статистика использования",
    utc: "UTC",
    reporting: "Установки, приславшие отчёт",
    unavailable: "Статистика использования временно недоступна",
    noSummary: "Статистика появится после первого ежедневного обновления",
    noGroups: "Нет данных",
    count: "Установки",
    belowThreshold: (minimum: string) => `Меньше ${minimum}`,
    privacy: (minimum: string) =>
      `Группы с числом установок меньше ${minimum} объединяем в «Другое». Также объединяем группы, если по общему итогу можно вычислить малое число. Значения меньше ${minimum} скрыты.`,
    other: "Другое",
    withheld: "Скрыто",
    unknown: "Неизвестно",
    sections: {
      version: { heading: "Версии", label: "Версия" },
      deployment: { heading: "Развёртывание", label: "Способ" },
      country: { heading: "Страны", label: "Страна" },
      connector: { heading: "Коннекторы", label: "Тип" },
    },
    productNames,
  },
};
