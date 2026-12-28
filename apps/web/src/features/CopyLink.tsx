import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button, Field, Input, toast } from '@/ui';
import { copyText } from '@/utils/files';

/** A link to share by hand, with a button that copies it. */
export function CopyLink({ label, hint, url }: { label: string; hint?: string; url: string }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        const done = await copyText(url);
        setCopied(done);
        if (!done) toast.error('Could not copy. Select the link instead.');
    };
    return (
        <div className="copy-link">
            <Field label={label} hint={hint}>
                <Input readOnly value={url} onFocus={(event) => event.target.select()} />
            </Field>
            <Button icon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copy}>
                {copied ? 'Copied' : 'Copy'}
            </Button>
        </div>
    );
}
