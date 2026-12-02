import { setupServer } from "msw/node";
import { getMockController } from "./controller";

export const mockServer = setupServer(...getMockController().handlers);
