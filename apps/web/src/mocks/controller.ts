import {
  type ContractMockController,
  type ContractMockOptions,
  createContractMocks,
  type MockScenario,
} from "@dopusk/contract/testing";
import { assertAllRoutesMocked } from "./verify";

export type { MockScenario };

export const MOCK_SCENARIOS: readonly MockScenario[] = [
  "default",
  "empty",
  "error",
  "forbidden",
  "conflict",
  "snapshotMissing",
];

const SCENARIO_STORAGE_KEY = "dopusk.mockScenario";

function isMockScenario(value: unknown): value is MockScenario {
  return typeof value === "string" && (MOCK_SCENARIOS as readonly string[]).includes(value);
}

function readStoredScenario(): MockScenario {
  if (typeof window === "undefined") {
    return "default";
  }
  try {
    const raw = window.sessionStorage.getItem(SCENARIO_STORAGE_KEY);
    return isMockScenario(raw) ? raw : "default";
  } catch {
    return "default";
  }
}

function writeStoredScenario(scenario: MockScenario): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(SCENARIO_STORAGE_KEY, scenario);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function createWebMocks(options: ContractMockOptions = {}): ContractMockController {
  const controller = createContractMocks(options);
  assertAllRoutesMocked(controller.handlerMap);
  return controller;
}

const listeners = new Set<() => void>();
const sharedMocks = createWebMocks({
  scenario: readStoredScenario(),
});

export function getMockController(): ContractMockController {
  return sharedMocks;
}

export function getMockScenario(): MockScenario {
  return sharedMocks.getScenario();
}

export function setMockScenario(scenario: MockScenario): void {
  sharedMocks.setScenario(scenario);
  writeStoredScenario(scenario);
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeMockScenario(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetMockState(): void {
  sharedMocks.setScenario("default");
  sharedMocks.resetTaskPolls();
  writeStoredScenario("default");
  for (const listener of listeners) {
    listener();
  }
}
