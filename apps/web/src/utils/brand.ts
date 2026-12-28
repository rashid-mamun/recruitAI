import type { CSSProperties } from 'react';

const DARK_TEXT = '#161a2b';

export const DEFAULT_COLOUR = '#0f6b4f';
export const isColour = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

/** How bright a colour looks, from 0 to 1, as the contrast rules count it. */
function brightness(colour: string) {
    const [red, green, blue] = [1, 3, 5].map((at) => {
        const part = parseInt(colour.slice(at, at + 2), 16) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const contrast = (one: number, two: number) =>
    (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);

/** White or dark text, whichever is easier to read on this colour. */
export function textOn(colour: string) {
    const light = brightness(colour);
    return contrast(light, 1) >= contrast(light, brightness(DARK_TEXT)) ? '#ffffff' : DARK_TEXT;
}

export const brandStyle = (colour: string) =>
    ({ '--brand': colour, '--on-brand': textOn(colour) }) as CSSProperties;
