import en from '@/locales/en';

/* `$t` as the English catalogue answers it, for a test that reads what is on the screen. */
export const enText = (key, params = {}, count = params?.count) => {
    const text = key.split('.').reduce((node, part) => node?.[part], en);
    if (typeof text !== 'string') return key;
    const forms = text.split(' | ');
    const form = forms.length > 1 && count !== undefined ? forms[Number(count) === 1 ? 0 : 1] : text;
    return form.replace(/\{(\w+)\}/g, (_, name) => params?.[name] ?? '');
};
