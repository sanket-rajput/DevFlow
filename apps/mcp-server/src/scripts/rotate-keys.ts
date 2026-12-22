import { createOAuthStore } from '@devflow/shared';
import { type EncryptionKeyring, JiraCredentialVault, parseEncryptionKey } from '../auth/index.js';
import { loadMcpConfig } from '../config.js';

/**
 * Zero-downtime AES-256-GCM key rotation CLI.
 * Usage:
 *   node dist/scripts/rotate-keys.js --dry-run --batch-size=100
 *   node dist/scripts/rotate-keys.js --apply --batch-size=100
 */
async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = !args.has('--apply');
  const batchArg = process.argv.find((a) => a.startsWith('--batch-size='));
  const batchSize = batchArg ? Number(batchArg.split('=')[1]) : 100;

  const config = loadMcpConfig();
  if (!config.credentialEncryptionKey || !config.credentialEncryptionPreviousKey) {
    throw new Error(
      'Both CREDENTIAL_ENCRYPTION_KEY and CREDENTIAL_ENCRYPTION_PREVIOUS_KEY must be set to rotate keys.',
    );
  }

  const keyring: EncryptionKeyring = {
    current: {
      kid: config.credentialEncryptionKeyVersion,
      key: parseEncryptionKey(config.credentialEncryptionKey),
    },
    previous: {
      kid: config.credentialEncryptionPreviousKeyVersion,
      key: parseEncryptionKey(config.credentialEncryptionPreviousKey),
    },
  };

  const store = createOAuthStore({
    databaseUrl: config.databaseUrl,
    useInMemory: config.useInMemoryDb,
  });

  try {
    const vault = new JiraCredentialVault(store, keyring);
    const result = await vault.reencryptConnections({
      sourceKeyVersion: keyring.previous?.kid,
      batchSize: Number.isFinite(batchSize) ? batchSize : 100,
      dryRun,
    });
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (result.failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await store.close();
  }
}

void main();
