type When = string | number | Date;

/** The browser's time zone, such as Asia/Dhaka. */
export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const format = (options: Intl.DateTimeFormatOptions) => (value: When) =>
    new Intl.DateTimeFormat(undefined, options).format(new Date(value));

export const shortDate = format({ day: 'numeric', month: 'short', year: 'numeric' });
export const time = format({ hour: 'numeric', minute: '2-digit' });
export const dateTime = format({
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
});

/** A day without a time, such as a start date. It is the same day everywhere. */
export const calendarDay = format({
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
});

/** Text for a date field, for the day it is here. */
export const toDay = (value: When) => toZone(value, localTimeZone()).slice(0, 10);

/** The last moment of a chosen day, here. */
export const endOfDay = (day: string) => new Date(`${day}T23:59:59.999`);

/** Whole days since a moment. */
export const daysSince = (value: When) =>
    Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);

const dayKey = (value: When) => new Date(value).toDateString();

export const longDay = format({ weekday: 'long', day: 'numeric', month: 'long' });
export const dayMonth = format({ day: 'numeric', month: 'short' });
export const weekday = format({ weekday: 'short' });
const shortDay = format({ weekday: 'short', day: 'numeric', month: 'short' });

/** Today, Tomorrow or the date. */
export function dayLabel(value: When, length: 'long' | 'short' = 'long'): string {
    const day = dayKey(value);
    const now = new Date();
    const shifted = (days: number) =>
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).toDateString();
    if (day === shifted(0)) return 'Today';
    if (day === shifted(1)) return 'Tomorrow';
    if (day === shifted(-1)) return 'Yesterday';
    return length === 'long' ? longDay(value) : shortDay(value);
}

/** A moment in the days ahead, short enough for a card. */
export const soon = (value: When) =>
    `${daysSince(value) >= -6 ? weekday(value) : shortDay(value)}, ${time(value)}`;

export function timeAgo(value: When): string {
    const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60_000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
    const days = Math.floor(minutes / (24 * 60));
    return days < 30 ? `${days} ${days === 1 ? 'day' : 'days'} ago` : shortDate(value);
}

/**
 * Read a date and time field as a moment in the given time zone.
 * `new Date(text)` would use the browser's zone, which is wrong when scheduling for elsewhere.
 */
export function fromZone(local: string, zone: string): Date {
    const guess = new Date(`${local}:00Z`).getTime();
    const offset = (moment: number) => new Date(`${toZone(moment, zone)}:00Z`).getTime() - moment;
    // Twice, because the first guess can fall on the other side of a clock change.
    const first = guess - offset(guess);
    return new Date(guess - offset(first));
}

/** Text for a date and time field, showing a moment in the given time zone. */
export function toZone(moment: When, zone: string): string {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-CA', {
            timeZone: zone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        })
            .formatToParts(new Date(moment))
            .map((part) => [part.type, part.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
