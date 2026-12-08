import type { Formula } from './formula.ts';
import source from './donut.wgsl?raw';

export const donut: Formula = {
    label: 'Donut',
    summary:
        'A plain torus tumbling about two axes, once and twice a loop, its tint the light it catches from a lamp above and in front, as the spinning ASCII doughnut of old computed it. Feed it to the ASCII shader for the original.',
    source,
};
