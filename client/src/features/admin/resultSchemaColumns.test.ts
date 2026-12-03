import { describe, expect, it } from 'vitest';
import badmintonRecordSchema from '@/features/session/recordSchema/badminton-record-schema-v1.json';
import { hasScoreboardColumns } from './resultSchemaColumns';

describe('hasScoreboardColumns (SPORT-19)', () => {
  it('is true for a record schema that lists scoreboard columns', () => {
    expect(hasScoreboardColumns(badmintonRecordSchema)).toBe(true);
    expect(hasScoreboardColumns({ record: { scoreboard: { columns: ['games'] } } })).toBe(true);
  });

  it('is false for a sport with no schema at all', () => {
    expect(hasScoreboardColumns(null)).toBe(false);
    expect(hasScoreboardColumns(undefined)).toBe(false);
  });

  it('is false when any step is missing or the wrong shape', () => {
    expect(hasScoreboardColumns({})).toBe(false);
    expect(hasScoreboardColumns({ record: null })).toBe(false);
    expect(hasScoreboardColumns({ record: {} })).toBe(false);
    expect(hasScoreboardColumns({ record: { scoreboard: null } })).toBe(false);
    expect(hasScoreboardColumns({ record: { scoreboard: {} } })).toBe(false);
    expect(hasScoreboardColumns({ record: { scoreboard: { columns: 'games' } } })).toBe(false);
    expect(hasScoreboardColumns('record')).toBe(false);
  });

  it('is false when the columns list is empty', () => {
    expect(hasScoreboardColumns({ record: { scoreboard: { columns: [] } } })).toBe(false);
  });
});
