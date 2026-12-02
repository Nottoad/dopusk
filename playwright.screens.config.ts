import config from "./apps/web/playwright.screens.config";

const port = process.env.DOPUSK_STAND_API_PORT;

export default {
  ...config,
  testDir: "./apps/web/screens",
  use: {
    ...config.use,
    baseURL: port === undefined ? config.use?.baseURL : `http://localhost:${port}`,
  },
};
