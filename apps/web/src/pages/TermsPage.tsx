import { LegalPage, type LegalSection } from '@/app/LegalPage';

const SECTIONS: LegalSection[] = [
    {
        id: 'service',
        title: 'Using RecruitAI',
        content: (
            <p>
                RecruitAI provides tools for sourcing, outreach, interview analysis, structured
                evaluation, reporting, and team review. You may use the service only for lawful
                recruiting activities and must keep your account information accurate and secure.
            </p>
        ),
    },
    {
        id: 'responsibilities',
        title: 'Your responsibilities',
        content: (
            <>
                <p>You are responsible for the data submitted through your workspace and for:</p>
                <ul>
                    <li>having permission to process candidate and interview information;</li>
                    <li>following employment, privacy, and anti-discrimination laws;</li>
                    <li>protecting credentials, API keys, exports, and generated reports;</li>
                    <li>reviewing access when teammates join, change roles, or leave.</li>
                </ul>
            </>
        ),
    },
    {
        id: 'ai',
        title: 'AI-assisted decisions',
        content: (
            <p>
                Scores, summaries, and recommendations are decision-support outputs. They may be
                incomplete or inaccurate and must not be treated as final employment decisions.
                Meaningful human review is required before taking action on a candidate.
            </p>
        ),
    },
    {
        id: 'acceptable-use',
        title: 'Acceptable use',
        content: (
            <p>
                Do not misuse the service, attempt unauthorized access, upload malicious content,
                scrape prohibited sources, or process sensitive data without a valid legal basis. We
                may restrict access when use creates a security, legal, or operational risk.
            </p>
        ),
    },
    {
        id: 'availability',
        title: 'Availability and changes',
        content: (
            <p>
                Features may change as the product evolves. Integrations and AI providers can have
                their own availability and terms. Material updates to these terms will be reflected
                by the effective date shown on this page.
            </p>
        ),
    },
];

export default function TermsPage() {
    return (
        <LegalPage
            title="Terms of use"
            summary="The ground rules for using RecruitAI responsibly, securely and with people in charge of decisions."
            sections={SECTIONS}
        />
    );
}
