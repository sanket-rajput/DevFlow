import { InMemoryRepository } from './inMemoryRepository.js';
import { PostgresRepository } from './postgresRepository.js';
import type { CreateRepositoryOptions, DevFlowRepository } from './types.js';

export function createRepository(options: CreateRepositoryOptions = {}): DevFlowRepository {
  if (options.useInMemory) {
    return new InMemoryRepository();
  }

  if (!options.databaseUrl || options.databaseUrl.trim().length === 0) {
    throw new Error('DATABASE_URL is required when useInMemory is false.');
  }

  return new PostgresRepository(options.databaseUrl);
}

export * from './types.js';
export * from './oauthStore.js';
export { InMemoryRepository } from './inMemoryRepository.js';
export { PostgresRepository } from './postgresRepository.js';
