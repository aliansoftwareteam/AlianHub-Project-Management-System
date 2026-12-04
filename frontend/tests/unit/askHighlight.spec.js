import { describe, expect, it } from 'vitest';
import { namedParts, withNeighbours } from '@/views/Ai/askHighlight';

const marked = (question, chips) => namedParts(question, chips).filter((part) => part.named).map((part) => part.text);

describe('the names a question carries', () => {
    it('marks each chip name as a whole word, whatever its case, and keeps the question whole', () => {
        const chips = [{ title: 'Notion' }, { title: 'Budget review' }];
        const question = 'Add budget review to notion, not Notions';
        expect(marked(question, chips)).toEqual(['budget review', 'notion']);
        expect(namedParts(question, chips).map((part) => part.text).join('')).toBe(question);
    });

    it('says what lies beside each side of a name: another name, a word, or nothing to run into', () => {
        const chips = [{ title: 'Canva' }, { title: 'Notion' }];
        const sides = (question) => withNeighbours(namedParts(question, chips)).filter((part) => part.named).map((part) => [part.text, part.joinedBefore, part.joinedAfter]);
        expect(sides('Canva notion create new')).toEqual([['Canva', '', 'n1'], ['notion', 'n1', 'w1']]);
        expect(sides('Canva  notion')).toEqual([['Canva', '', 'n2'], ['notion', 'n2', '']]);
        expect(sides('Canva and notion')).toEqual([['Canva', '', 'w1'], ['notion', 'w1', '']]);
        expect(sides('Canva   notion')).toEqual([['Canva', '', ''], ['notion', '', '']]);
        expect(sides('Canva\nnotion')).toEqual([['Canva', '', ''], ['notion', '', '']]);
        expect(sides('read data from notion page')).toEqual([['notion', 'w1', 'w1']]);
        expect(sides('read data  from  notion  page')).toEqual([['notion', '', '']]);
        expect(sides('ask (notion) now')).toEqual([['notion', 'w0', 'w0']]);
        expect(sides('notion')).toEqual([['notion', '', '']]);
    });

    it('reads a name with symbols as text, and leaves a question with no chips alone', () => {
        expect(marked('ask C++ (core) now', [{ title: 'C++ (core)' }])).toEqual(['C++ (core)']);
        expect(namedParts('what is late', [])).toEqual([{ text: 'what is late', named: false }]);
    });
});
