const CHUNK = 0x8000;

export const toBase64Url = (text: string): string => {
    const bytes = new TextEncoder().encode(text);
    const binary = Array.from({ length: Math.ceil(bytes.length / CHUNK) }, (_, index) =>
        String.fromCharCode(...bytes.subarray(index * CHUNK, (index + 1) * CHUNK)),
    ).join('');

    return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};

export const fromBase64Url = (text: string): string | null => {
    try {
        const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));

        return new TextDecoder('utf-8', { fatal: true }).decode(
            Uint8Array.from(binary, char => char.charCodeAt(0)),
        );
    } catch {
        return null;
    }
};
