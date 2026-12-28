const LABELS: Record<string, string> = {
    manual: 'Added by hand',
    careers: 'Careers page',
    import: 'CSV file',
    mock: 'Sample people',
    serper: 'Web search',
    duckduckgo: 'Web search (backup)',
    unknown: 'Not recorded',
};

/** Where a candidate came from. A source the team typed itself is shown as it is. */
export const sourceLabel = (source: string) => LABELS[source] ?? source;
