import { useState } from 'react';
import { buildApiUrl } from '@/services/api';
import { initials } from '@/ui';

/** The logo of a company, or its first letters while there is none. */
export function CompanyLogo({
    name,
    logo,
    large,
}: {
    name: string;
    logo?: string | null;
    large?: boolean;
}) {
    // A picture that does not load must not leave an empty box.
    const [broken, setBroken] = useState<string>();
    const className = `company-logo ${large ? 'company-logo--large' : ''}`;
    return logo && logo !== broken ? (
        <img className={className} src={buildApiUrl(logo)} alt="" onError={() => setBroken(logo)} />
    ) : (
        <span className={`${className} company-logo--letters`} aria-hidden>
            {initials(name)}
        </span>
    );
}
