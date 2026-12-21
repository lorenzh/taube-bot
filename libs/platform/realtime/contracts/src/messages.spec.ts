import { describe, expect, it } from 'bun:test';
import { ResumeQuery } from './messages';

const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';

// The query is text on the wire. It is parsed without `z.coerce`, which would keep the schemas
// for bigint and date in the initial bundle of the app (the client imports this file).
describe('§11.5: ResumeQuery', () => {
  it('accepts no parameters on the first connect', () => {
    expect(ResumeQuery.parse({})).toEqual({});
  });

  it('turns the last sequence number of a resume into a number', () => {
    expect(ResumeQuery.parse({ stream: STREAM, lastSeq: '12' })).toEqual({
      stream: STREAM,
      lastSeq: 12,
    });
  });

  it.each(['', '-1', '1.5', '1e3', ' 5', 'abc'])('refuses the last sequence number %p', (text) => {
    expect(ResumeQuery.safeParse({ stream: STREAM, lastSeq: text }).success).toBe(false);
  });

  it('refuses a resume without the other half', () => {
    expect(ResumeQuery.safeParse({ stream: STREAM }).success).toBe(false);
  });
});
