import { describe, expect, it } from 'vitest';
import { bindHost, loadConfig } from './config.js';

describe('config', () => {
  it('defaults to port 3060 and /data', () => {
    const c = loadConfig({});
    expect(c).toEqual({ port: 3060, dataDir: '/data', nodeEnv: 'development' });
  });

  it('reads PORT, DATA_DIR and NODE_ENV', () => {
    const c = loadConfig({ PORT: '3160', DATA_DIR: '/tmp/qh', NODE_ENV: 'production' });
    expect(c).toEqual({ port: 3160, dataDir: '/tmp/qh', nodeEnv: 'production' });
  });

  it('maps QH_TEST_DATA_DIR to DATA_DIR only in NODE_ENV=test', () => {
    expect(loadConfig({ NODE_ENV: 'test', QH_TEST_DATA_DIR: '/tmp/t' }).dataDir).toBe('/tmp/t');
    expect(loadConfig({ NODE_ENV: 'production', QH_TEST_DATA_DIR: '/tmp/t', DATA_DIR: '/data' }).dataDir).toBe('/data');
  });

  it('rejects a bad port', () => {
    expect(() => loadConfig({ PORT: 'nope' })).toThrow();
    expect(() => loadConfig({ PORT: '70000' })).toThrow();
  });

  it('binds 0.0.0.0 only in production', () => {
    expect(bindHost('production')).toBe('0.0.0.0');
    expect(bindHost('development')).toBe('127.0.0.1');
    expect(bindHost('test')).toBe('127.0.0.1');
  });
});
