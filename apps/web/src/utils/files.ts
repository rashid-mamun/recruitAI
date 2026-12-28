export function saveBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

const TYPES: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    txt: 'text/plain',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    webm: 'audio/webm',
};

/** The body every upload endpoint expects. */
export async function toUpload(file: File) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('This file could not be read.'));
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(file);
    });
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    return {
        filename: file.name,
        mimeType: file.type || TYPES[extension] || 'application/octet-stream',
        contentBase64: dataUrl.slice(dataUrl.indexOf(',') + 1),
    };
}

export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}
