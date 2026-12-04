import { describe, expect, it } from 'vitest';
import { isSmsCapableDevice } from './smsService';
describe('isSmsCapableDevice', () => {
  it('is true for Android and iPhone user agents', () => {
    expect(isSmsCapableDevice('Mozilla/5.0 (Linux; Android 13; Pixel 7) Mobile Safari', 5)).toBe(true);
    expect(isSmsCapableDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5)).toBe(true);
  });
  it('is true for iPadOS (Mac user agent with touch) and false for desktops', () => {
    expect(isSmsCapableDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isSmsCapableDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isSmsCapableDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120', 0)).toBe(false);
  });
});
