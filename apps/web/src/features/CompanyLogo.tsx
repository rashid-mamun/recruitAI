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
    const className = `company-logo ${large ? 'company-logo--large' : ''}`;
    return logo ? (
        <img className={className} src={buildApiUrl(logo)} alt="" />
    ) : (
        <span className={`${className} company-logo--letters`} aria-hidden>
            {initials(name)}
        </span>
    );
}
