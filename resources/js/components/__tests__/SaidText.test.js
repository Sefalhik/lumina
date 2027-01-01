import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SaidText from '../SaidText.vue';

// The twin of <x-said>, which DecorationComponentsTest holds to the same promises (LUMN-254).
describe('SaidText', () => {
    const spans = (props, attrs = {}) => mount(SaidText, { props, attrs }).findAll('.two-texts > span');

    it('draws a text hidden from a screen reader, and says the same one, out of capitals', () => {
        const [drawn, said] = spans({ text: 'Thème' });

        expect(drawn.text()).toBe('Thème');
        expect(drawn.attributes('aria-hidden')).toBe('true');
        expect(said.text()).toBe('Thème');
        expect(said.attributes('aria-hidden')).toBeUndefined();
        expect(said.classes()).toEqual(['sr-only', 'said']);
    });

    it('holds the two in one box, the text for the ear over the one that is drawn', () => {
        const { element } = mount(SaidText, { props: { text: 'Thème' }, attrs: { class: 'uppercase' } });

        expect(element.className).toBe('two-texts');
        // No space between them: it would be said, and drawn.
        expect([...element.childNodes].map(({ nodeName }) => nodeName)).toEqual(['SPAN', 'SPAN']);
    });

    it('says something else when it is told what', () => {
        expect(spans({ text: 'FR', as: 'FR, Changer de langue' }).map((span) => span.text())).toEqual([
            'FR',
            'FR, Changer de langue',
        ]);
    });

    it.each([
        ['missing', undefined],
        ['empty', ''],
        ['only spaces', '  '],
    ])('says what it draws when the other words are %s: never silence', (_, as) => {
        expect(spans({ text: 'Thème', as }).map((span) => span.text())).toEqual(['Thème', 'Thème']);
    });

    it('says a nought when it is told to', () => {
        expect(spans({ text: 'Aucun', as: '0' })[1].text()).toBe('0');
    });

    it('follows a text that changes, drawn and said', async () => {
        const said = mount(SaidText, { props: { text: 'FR', as: 'FR, Changer de langue' } });

        await said.setProps({ text: 'DE', as: 'DE, Sprache wechseln' });

        expect(said.findAll('.two-texts > span').map((span) => span.text())).toEqual(['DE', 'DE, Sprache wechseln']);
    });

    it('gives its class and its attributes to what is drawn alone', () => {
        const [drawn, said] = spans({ text: 'Thème' }, { class: 'uppercase', 'data-text': 'x' });

        expect(drawn.classes()).toEqual(['uppercase']);
        expect(drawn.attributes('data-text')).toBe('x');
        expect(said.attributes('data-text')).toBeUndefined();
        expect(said.classes()).not.toContain('uppercase');
    });

    it('shows a text as a text, never as markup', () => {
        const [drawn, said] = spans({ text: '<b>x</b>' });

        expect([drawn.text(), said.text()]).toEqual(['<b>x</b>', '<b>x</b>']);
        expect(drawn.find('b').exists()).toBe(false);
    });
});
