import { extractExperience, extractSkills } from '@/modules/sourcing/providers/profile-text';

export interface ResumeDraft {
    name: string;
    email: string;
    phone: string;
    currentTitle: string;
    linkedinUrl: string;
    githubUrl: string;
    experience: string;
    skills: string[];
}

const HEADINGS = /^(resume|curriculum vitae|cv|profile|summary|contact|about( me)?|objective)$/i;

/**
 * A first guess at the details in a resume. The recruiter checks and corrects
 * it before saving, so a field stays empty when the text is not clear.
 */
export function parseResume(text: string): ResumeDraft {
    const lines = text
        .split(/\r?\n/)
        .map(line => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
    const email = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] ?? '';
    const phone =
        text
            .match(/\+?\d[\d\s().-]{7,18}\d/g)
            ?.map(value => value.trim())
            .find(isPhone) ?? '';
    const profile = (host: string) => {
        const match = text.match(new RegExp(`(?:https?://)?(?:[a-z]+\\.)?${host}/[\\w%-]+`, 'i'));
        return match ? `https://${match[0].replace(/^https?:\/\//i, '')}` : '';
    };

    const nameIndex = lines.slice(0, 8).findIndex(isName);
    const nextLine = nameIndex >= 0 ? (lines[nameIndex + 1] ?? '') : '';
    const looksLikeTitle =
        nextLine.length > 2 && nextLine.length <= 80 && !/[@\d]|https?:|:$/.test(nextLine);

    return {
        name: nameIndex >= 0 ? tidyName(lines[nameIndex]) : '',
        email: email.toLowerCase(),
        phone,
        currentTitle: looksLikeTitle && !HEADINGS.test(nextLine) ? nextLine : '',
        linkedinUrl: profile('linkedin\\.com/in'),
        githubUrl: profile('github\\.com'),
        experience: extractExperience(text),
        skills: extractSkills(text),
    };
}

function isPhone(value: string): boolean {
    const digits = value.replace(/\D/g, '');
    // "2018 - 2022" has the shape of a phone number but is a date range.
    return (
        digits.length >= 9 && digits.length <= 15 && !/^(19|20)\d{2}\D+(19|20)\d{2}$/.test(value)
    );
}

function isName(line: string): boolean {
    const words = line.split(' ');
    return (
        words.length >= 2 &&
        words.length <= 5 &&
        !HEADINGS.test(line) &&
        words.every(word => /^\p{L}[\p{L}\p{M}.'’-]*$/u.test(word))
    );
}

function tidyName(line: string): string {
    if (line !== line.toUpperCase()) return line;
    return line.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, match => match.toUpperCase());
}
