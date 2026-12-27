export interface ReplyIntent {
    intent: 'interested' | 'not_interested' | 'maybe';
    confidence: number;
    reason: string;
}

// Refusals are checked first because they usually contain the positive word
// too ("not interested", "I would love to, but I'll pass").
const REFUSALS = [
    /\b(?:not|no longer|never|isn't|aren't|wasn't)\s+(?:\w+\s+){0,2}(?:interested|looking|keen|open to)\b/,
    /^\W*no(?:pe)?\b(?!\s+(?:problem|worries|doubt|issue|question))/,
    /\bno,?\s+(?:thanks|thank you)\b/,
    /^\W*pass\b/,
    /\b(?:i'll|i will|i'd|going to|gonna|have to|must)\s+(?:\w+\s+)?pass\b/,
    /\bpass on (?:this|it)\b/,
    /\b(?:decline|unsubscribe|remove me|stop (?:messaging|contacting|emailing))\b/,
    /\bhappy (?:where i am|(?:in|with|at) my current)\b/,
];
const UNSURE = [/\b(?:not|n't)\s+(?:\w+\s+)?sure\b/, /\bunsure\b/];
const ACCEPTANCES = [/\b(?:yes|yeah|yep|interested|sure|great|love)\b/];

/** Keyword rules used when no AI provider is available. */
export function classifyReplyLocally(message: string): ReplyIntent {
    const text = message.toLowerCase().replace(/[\u2018\u2019]/g, "'");
    const matches = (patterns: RegExp[]) => patterns.some(pattern => pattern.test(text));

    if (matches(REFUSALS)) {
        return {
            intent: 'not_interested',
            confidence: 0.8,
            reason: 'Keyword-based fallback classified the reply as not interested.',
        };
    }
    if (!matches(UNSURE) && matches(ACCEPTANCES)) {
        return {
            intent: 'interested',
            confidence: 0.82,
            reason: 'Keyword-based fallback classified the reply as interested.',
        };
    }
    return {
        intent: 'maybe',
        confidence: 0.5,
        reason: 'Keyword-based fallback could not determine a strong intent.',
    };
}
