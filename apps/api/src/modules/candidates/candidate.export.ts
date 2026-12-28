import { listAllCandidates } from './candidate.service';
import { Job } from '@/modules/jobs/job.model';
import type { GlobalCandidateQueryDto } from './candidate.schema';

/** Quote a value for CSV. A leading =, +, - or @ would run as a formula in a spreadsheet. */
export function csvCell(value: unknown): string {
    const text = value == null ? '' : String(value);
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}

/** Every candidate that matches the filters, not only the page on screen. */
export async function candidatesCsv(query: GlobalCandidateQueryDto, organizationId: string) {
    const jobs = await Job.find({ organizationId }).select('title').lean();
    const titles = new Map(jobs.map(job => [job._id.toString(), job.title]));
    const lines = [
        ['Name', 'Email', 'Phone', 'Role', 'Stage', 'Score', 'Title', 'Company', 'Location']
            .concat('Skills', 'Source', 'Added')
            .map(csvCell)
            .join(','),
    ];
    for (let page = 1, pages = 1; page <= pages; page += 1) {
        const result = await listAllCandidates({ ...query, page, limit: 500 }, organizationId);
        pages = result.pagination.totalPages;
        for (const person of result.data) {
            lines.push(
                [
                    person.name,
                    person.email,
                    person.phone,
                    titles.get(String(person.jobId)),
                    person.status,
                    person.score?.value,
                    person.currentTitle,
                    person.currentCompany,
                    person.location,
                    (person.skills ?? []).join('; '),
                    person.source,
                    person.createdAt && new Date(person.createdAt).toISOString().slice(0, 10),
                ]
                    .map(csvCell)
                    .join(',')
            );
        }
    }
    // The mark tells Excel the file is UTF-8, so Bangla names open correctly.
    return `\uFEFF${lines.join('\r\n')}`;
}
