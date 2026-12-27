import { extractSkills } from '@/modules/sourcing/providers/profile-text';

describe('extractSkills', () => {
    it.each([
        ['Senior JavaScript engineer at Google', ['JavaScript']],
        ['Good at Go and Java, plus Node.js.', ['Node.js', 'Go', 'Java']],
        ['Ready to go and express ideas', []],
        ['typescript, REACT', ['TypeScript', 'React']],
    ])('reads "%s"', (text, skills) => {
        expect(extractSkills(text)).toEqual(skills);
    });
});
