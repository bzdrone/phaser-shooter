// Which experience the simulator page should load. The built-in examples (public/examples, built by tools/build-examples.mjs) run
// everywhere; a creator's own prepared experience (local/portal-preview, served by the development server only) runs in development.
// Kept apart from the page so it can be tested.

const NAME = /^[a-z0-9-]+$/;

/**
 * @param {{params: URLSearchParams, examples: {id: string}[], dev: boolean}} options
 * @returns {{source: 'example' | 'preview', id: string, fallback?: string} | {error: string}}
 *   `fallback` is a built-in example to show instead when a prepared experience that was not asked for by name is missing.
 */
export function chooseExperience({ params, examples, dev }) {
    const ids = examples.map(example => example.id);
    const requested = params.get('example') ?? params.get('experience');
    if (requested !== null) {
        if (!NAME.test(requested)) return { error: 'the experience name must be lowercase letters, digits and hyphens' };
        if (ids.includes(requested)) return { source: 'example', id: requested };
        if (dev) return { source: 'preview', id: requested };
        return { error: `there is no built-in example named "${requested}"` };
    }
    if (dev) return { source: 'preview', id: 'experience', ...(ids.length && { fallback: ids[0] }) };
    if (ids.length) return { source: 'example', id: ids[0] };
    return { error: 'there are no built-in examples' };
}
