'use strict';
(() => {
    const ask = globalThis.__ask;
    const commands = JSON.parse(globalThis.__commands);
    delete globalThis.__ask;
    delete globalThis.__commands;

    const request = value => JSON.parse(ask(JSON.stringify(value)));
    const word = value => {
        if (value === true) return 'on';
        if (value === false) return 'off';
        const text = String(value);
        if (!/[\s"']/.test(text)) return text;
        return text.includes('"') ? `'${text}'` : `"${text}"`;
    };
    const line = (name, ...values) => [name, ...values.map(word)].join(' ');
    const define = (name, value) =>
        Object.defineProperty(globalThis, name, { value, enumerable: true });
    const cmd = text => request({ kind: 'say', line: String(text) });
    const dotted = (name, target, part, rest) =>
        cmd([`${name} ${word(target)}.${word(part)}`, ...rest.map(word)].join(' '));
    const windows = (program = null) => request({ kind: 'windows', program });
    const print = (...values) => {
        const texts = values.map(value =>
            typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value)),
        );
        request({ kind: 'print', text: texts.join('  ') });
    };

    for (const name of commands) define(name, (...values) => cmd(line(name, ...values)));
    define('cmd', cmd);
    define('set', (target, setting, ...rest) =>
        rest.length === 0
            ? cmd(line('set', target, setting))
            : dotted('set', target, setting, rest),
    );
    define('link', (state, input, ...rest) =>
        rest.length === 0 ? cmd(line('link', state, input)) : dotted('link', state, input, rest),
    );
    define('windows', windows);
    define('states', (program = null) => request({ kind: 'states', program }));
    define('open', (program, options = {}) => {
        const reply = cmd(
            options.as === undefined
                ? line('open', program)
                : line('open', program, 'as', options.as),
        );
        if (!reply.ok) return null;
        return options.as ?? windows(program).at(-1)?.name ?? null;
    });
    define('print', print);
    define('console', Object.freeze({ log: print }));
    define('wait', seconds => {
        request({ kind: 'wait', seconds: Number(seconds) || 0 });
    });
    define('sync', time => request({ kind: 'sync', time: String(time) }));
    define('__seed', () => {
        let state = 1;
        Math.random = () => {
            state = (state + 0x6d2b79f5) | 0;
            let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
            mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
            return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
        };
    });
    define('__sampled', (level, { count, inputs }) => {
        if (level === null) {
            throw new Error('this script defines no level(t, inputs)');
        }
        return Array.from({ length: count }, (_, index) => {
            const at = Object.fromEntries(
                Object.entries(inputs).map(([name, column]) => [name, column[index]]),
            );
            const value = Number(level(index / count, at));
            if (!Number.isFinite(value)) throw new Error(`level(${index / count}) gave no number`);
            return value;
        });
    });
    define('when', (target, condition, within) =>
        request({
            kind: 'when',
            target: String(target),
            condition: String(condition),
            within: typeof within === 'number' ? within : null,
        }),
    );
})();
