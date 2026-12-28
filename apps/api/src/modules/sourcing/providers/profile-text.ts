/** Pull structured details out of a search result's snippet. Shared by every live provider. */
const TECH_KEYWORDS = [
    'JavaScript',
    'TypeScript',
    'Node.js',
    'React',
    'MongoDB',
    'Express',
    'Python',
    'AWS',
    'Docker',
    'Redis',
    'GraphQL',
    'PostgreSQL',
    'MySQL',
    'Kubernetes',
    'Go',
    'Java',
    'Next.js',
    'Vue',
    'Angular',
    'Rust',
    'Swift',
];
// Plain English words as well as languages, so these only count when capitalised.
const CASE_SENSITIVE = new Set(['Go', 'Rust', 'Swift', 'Express']);

const PATTERNS = TECH_KEYWORDS.map(keyword => ({
    keyword,
    // Whole words only: "Java" must not match "JavaScript", or "Go" match "Google".
    pattern: new RegExp(
        `(?<![\\w.])${keyword.replace(/\./g, '\\.')}(?![\\w+#])`,
        CASE_SENSITIVE.has(keyword) ? '' : 'i'
    ),
}));

export function extractSkills(text: string): string[] {
    return PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ keyword }) => keyword);
}

export function extractExperience(text: string): string {
    const match = text.match(/(\d+)\+?\s*years?/i);
    return match ? `${match[1]} years` : '';
}

export function extractLocation(text: string): string {
    const match = text.match(/(?:in|at|from)\s+([A-Za-z\s,]+?)(?:\.|,|\s{2}|$)/i);
    return match ? match[1].trim() : '';
}
