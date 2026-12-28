import { logger } from '@/config/logger';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_TEXT = 200_000;
const MAX_PAGES = 30;

/** Readable text of an uploaded document, or '' for scans, old .doc files and damaged files. */
export async function extractDocumentText(mimeType: string, buffer: Buffer): Promise<string> {
    try {
        if (mimeType === 'text/plain') return buffer.toString('utf8').slice(0, MAX_TEXT);
        if (mimeType === 'application/pdf') {
            const { PDFParse } = await import('pdf-parse');
            const pdf = new PDFParse({ data: new Uint8Array(buffer) });
            try {
                const { pages } = await pdf.getText({ first: MAX_PAGES });
                return pages
                    .map(page => page.text)
                    .join('\n')
                    .slice(0, MAX_TEXT);
            } finally {
                await pdf.destroy();
            }
        }
        if (mimeType === DOCX) {
            const { extractRawText } = await import('mammoth');
            return (await extractRawText({ buffer })).value.slice(0, MAX_TEXT);
        }
    } catch (error) {
        logger.warn('Could not read text from document', {
            mimeType,
            error: error instanceof Error ? error.message : String(error),
        });
    }
    return '';
}
