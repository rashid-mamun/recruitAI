import { classifyReplyLocally } from '@/modules/candidates/reply-intent';
import { stageAfterReply } from '@/modules/candidates/candidate.stage';

describe('classifyReplyLocally', () => {
    it.each([
        ["Yes, I'm interested! Let's schedule a call.", 'interested'],
        ['I know React well and would love to talk', 'interested'],
        ['No problem, that sounds great', 'interested'],
        ["Monday won't work but I am interested", 'interested'],
        ["Thanks, but I'm not looking right now.", 'not_interested'],
        ['I am not interested', 'not_interested'],
        ['I am not really interested in this', 'not_interested'],
        ['No, thanks', 'not_interested'],
        ['No', 'not_interested'],
        ['Sounds great, but I\u2019ll pass', 'not_interested'],
        ["I'm not sure yet", 'maybe'],
        ['Can you share more details about the role?', 'maybe'],
        ['Is this available now?', 'maybe'],
    ])('reads "%s" as %s', (message, intent) => {
        expect(classifyReplyLocally(message).intent).toBe(intent);
    });
});

describe('stageAfterReply', () => {
    it.each([
        ['contacted', 'interested', 'interested'],
        ['contacted', 'not_interested', 'not_interested'],
        ['contacted', 'maybe', 'responded'],
        ['not_interested', 'interested', 'interested'],
        ['scheduling', 'interested', 'scheduling'],
        ['interested', 'maybe', 'interested'],
        ['hired', 'interested', 'hired'],
        ['hired', 'not_interested', 'hired'],
        ['rejected', 'interested', 'rejected'],
    ] as const)('%s with a %s reply becomes %s', (current, intent, next) => {
        expect(stageAfterReply(current, intent)).toBe(next);
    });
});
