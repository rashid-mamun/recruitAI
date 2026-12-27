/** Value for a datetime-local input, in the viewer's own time zone. */
export function toDateTimeLocal(value: string | number | Date): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (part: number) => String(part).padStart(2, '0');
    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
}

export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
