import { afterEach, describe, expect, it } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import HeaderDropdown from '../HeaderDropdown.vue';

enableAutoUnmount(afterEach);

const open = () =>
    mount(HeaderDropdown, {
        attachTo: document.body,
        props: { panelId: 'things', panelClass: 'lg:w-44' },
        slots: { button: 'Things', default: '<a href="#a">A thing</a>' },
    });

describe('HeaderDropdown', () => {
    it('is a closed menu that its button opens', async () => {
        const button = open().get('button');
        expect(button.attributes('aria-controls')).toBe('things');
        expect(button.attributes('aria-expanded')).toBe('false');

        await button.trigger('click');

        expect(button.attributes('aria-expanded')).toBe('true');
    });

    it('stops listening to the page once it is taken away', async () => {
        const wrapper = open();
        const button = wrapper.get('button');
        await button.trigger('click');

        wrapper.unmount();
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));

        expect(button.attributes('aria-expanded')).toBe('true');
    });
});
