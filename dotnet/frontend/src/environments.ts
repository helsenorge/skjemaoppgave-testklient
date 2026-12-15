import * as shared from '../../../shared/environments.js';
import type { EnvironmentId, TestEnvironment } from './types';

export const DEFAULT_ENVIRONMENT: EnvironmentId = shared.DEFAULT_ENVIRONMENT;
export const TEST_ENVIRONMENTS = shared.TEST_ENVIRONMENTS as readonly TestEnvironment[];

export function getTestEnvironment(id: string): TestEnvironment {
  const environment = TEST_ENVIRONMENTS.find(e => e.id === id);
  if (!environment) throw new Error('Velg Test01 eller Test02.');
  return environment;
}
