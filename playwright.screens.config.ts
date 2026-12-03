import config from "./apps/web/playwright.screens.config";

const port = process.env.DOPUSK_STAND_API_PORT?.trim();

export default {
  ...config,
  testDir: "./apps/web/screens",
  use: {
    ...config.use,
    baseURL: port ? `http://localhost:${port}` : config.use?.baseURL,
  },
};
