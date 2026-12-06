import { describe, it, expect, beforeAll } from 'vitest';
import supertest from 'supertest';

let app: import('express').Express;

beforeAll(async () => {
  const mod = await import('../src/server');
  app = mod.default;
});

describe('GET /health', () => {
  it('返回 ok', async () => {
    const res = await supertest(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});
