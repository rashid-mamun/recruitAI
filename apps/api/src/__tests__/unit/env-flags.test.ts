import { booleanFlag } from '@/config/env';

describe('booleanFlag', () => {
    it.each([
        ['true', true],
        ['1', true],
        [' TRUE ', true],
        ['false', false],
        ['0', false],
        ['', undefined],
        [undefined, undefined],
    ])('parses %p as %p', (value, expected) => {
        expect(booleanFlag.parse(value)).toBe(expected);
    });

    it('rejects a value that is neither true nor false', () => {
        expect(booleanFlag.safeParse('maybe').success).toBe(false);
    });
});
