import { describe, expect, it } from 'vitest';
import { allSettings } from '../src/content/settings';
import { bodyLengths } from '../src/content/settings/bodySize';

describe('bodyLengths', () => {
  it('only names settings that exist', () => {
    for (const [groupId, keys] of Object.entries(bodyLengths)) {
      const group = allSettings.find((candidate) => candidate.id === groupId);
      expect(group, `settings group ${groupId}`).toBeDefined();
      for (const key of keys) {
        expect(Object.keys(group?.settings ?? {}), `${groupId}.${key}`).toContain(key);
      }
    }
  });
});
