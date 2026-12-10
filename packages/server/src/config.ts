export interface Config {
  port: number;
  dataDir: string;
  nodeEnv: string;
}

/**
 * The only environment reads in production code: PORT, DATA_DIR, NODE_ENV (O-DOCKERFILE),
 * plus QH_TEST_DATA_DIR when NODE_ENV is exactly 'test'.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const dataDir = nodeEnv === 'test' && env.QH_TEST_DATA_DIR ? env.QH_TEST_DATA_DIR : (env.DATA_DIR ?? '/data');
  const port = env.PORT ? Number.parseInt(env.PORT, 10) : 3060;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: ${env.PORT}`);
  }
  return { port, dataDir, nodeEnv };
}

/** Where the server binds: 0.0.0.0 only in production (the container), otherwise loopback. */
export function bindHost(nodeEnv: string): string {
  return nodeEnv === 'production' ? '0.0.0.0' : '127.0.0.1';
}
