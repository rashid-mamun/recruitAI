export interface CalendarEvent {
    uid: string;
    title: string;
    start: Date;
    end: Date;
    description: string;
    location: string;
    organizer: { name: string; email: string };
    attendees: Array<{ name: string; email: string }>;
    /** Raised each time the invitation changes, so calendars replace the old entry. */
    sequence: number;
    cancelled?: boolean;
}

export function googleCalendarUrl(event: CalendarEvent): string {
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.title,
        dates: `${stamp(event.start)}/${stamp(event.end)}`,
        details: event.description,
        location: event.location,
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function calendarFile(event: CalendarEvent): string {
    const name = (value: string) => value.replace(/["\r\n:;,]/g, ' ').trim();
    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//RecruitAI//Interview//EN',
        `METHOD:${event.cancelled ? 'CANCEL' : 'REQUEST'}`,
        'BEGIN:VEVENT',
        `UID:${event.uid}@recruitai`,
        `SEQUENCE:${event.sequence}`,
        `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
        `DTSTAMP:${stamp(new Date())}`,
        `DTSTART:${stamp(event.start)}`,
        `DTEND:${stamp(event.end)}`,
        `SUMMARY:${text(event.title)}`,
        `DESCRIPTION:${text(event.description)}`,
        ...(event.location ? [`LOCATION:${text(event.location)}`] : []),
        `ORGANIZER;CN="${name(event.organizer.name)}":mailto:${event.organizer.email}`,
        ...event.attendees.map(
            person => `ATTENDEE;CN="${name(person.name)}";RSVP=TRUE:mailto:${person.email}`
        ),
        'END:VEVENT',
        'END:VCALENDAR',
    ]
        .map(fold)
        .join('\r\n');
}

/** "Monday, 4 January 2027 at 15:30 (Asia/Dhaka)", so nobody has to work out the zone. */
export function readableTime(date: Date, timeZone: string): string {
    const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone }).format(date);
    const time = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone }).format(date);
    return `${day} at ${time} (${timeZone})`;
}

const stamp = (value: Date) =>
    value
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}/, '');

const text = (value: string) =>
    value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');

/** Calendar files allow 75 bytes a line. Longer lines go on after a line break and a space. */
function fold(line: string): string {
    const parts: string[] = [];
    let part = '';
    for (const character of line) {
        if (Buffer.byteLength(part + character) > (parts.length ? 74 : 75)) {
            parts.push(part);
            part = '';
        }
        part += character;
    }
    return [...parts, part].join('\r\n ');
}
