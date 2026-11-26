// @vitest-environment node
import { expect, it } from 'vitest';
import { isAllowedOrigin } from './requestOrigin';

it.each(['http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:4173', 'http://127.0.0.1:8787', 'http://localhost:8787'])('keeps the local dev/preview origin %s', origin => {
  expect(isAllowedOrigin(origin, '')).toBe(true);
});

it('accepts an explicit list of HTTPS origins, with optional trailing slash and whitespace', () => {
  const configured = ' https://reader.example/ , https://other.example:8443 ';
  expect(isAllowedOrigin('https://reader.example', configured)).toBe(true);
  expect(isAllowedOrigin('https://other.example:8443', configured)).toBe(true);
  expect(isAllowedOrigin('https://other.example', configured)).toBe(false);
});

it.each(['*', 'https://*.example', 'http://reader.example', 'https://user:password@reader.example', 'https://reader.example/path', 'https://reader.example?query=1', 'https://reader.example#hash', 'reader.example', 'null', ''])('does not allow a site through invalid config %s', configured => {
  expect(isAllowedOrigin('https://reader.example', configured)).toBe(false);
});

it.each([undefined, '', 'null', 'https://reader.example/', 'https://reader.example.evil.test', 'https://reader.example:8443', 'https://user@reader.example', 'http://127.0.0.1:9999'])('rejects missing or nonmatching origin %s', origin => {
  expect(isAllowedOrigin(origin, 'https://reader.example')).toBe(false);
});
