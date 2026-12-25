import { describe, it, expect } from 'vitest';
import { CORE_VERSION, placeholder } from '../src/index';
describe('core scaffold', () => {
  it('exports version', () => {
    expect(CORE_VERSION).toBe('0.1.0');
    expect(placeholder()).toBe('0.1.0');
  });
});
