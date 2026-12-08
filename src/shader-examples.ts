import swirl from './shader-examples/swirl.wgsl?raw';
import edges from './shader-examples/edges.wgsl?raw';
import plasma from './shader-examples/plasma.wgsl?raw';
import split from './shader-examples/split.wgsl?raw';
import trails from './shader-examples/trails.wgsl?raw';
import wipe from './shader-examples/wipe.wgsl?raw';
import tunnel from './shader-examples/tunnel.wgsl?raw';
import prism from './shader-examples/prism.wgsl?raw';
import bloom from './shader-examples/bloom.wgsl?raw';
import crt from './shader-examples/crt.wgsl?raw';
import ascii from './shader-examples/ascii.wgsl?raw';
import glitch from './shader-examples/glitch.wgsl?raw';
import dither from './shader-examples/dither.wgsl?raw';
import scroller from './shader-examples/scroller.wgsl?raw';

export const SHADER_EXAMPLES = {
    swirl: { label: 'Swirl', code: swirl },
    trails: { label: 'Trails', code: trails },
    split: { label: 'Colour split', code: split },
    wipe: { label: 'Wipe', code: wipe },
    edges: { label: 'Edges', code: edges },
    plasma: { label: 'Plasma', code: plasma },
    tunnel: { label: 'Tunnel', code: tunnel },
    prism: { label: 'Prism trails', code: prism },
    bloom: { label: 'Bloom', code: bloom },
    crt: { label: 'CRT', code: crt },
    ascii: { label: 'ASCII', code: ascii },
    glitch: { label: 'Glitch', code: glitch },
    dither: { label: 'Dither', code: dither },
    scroller: { label: 'Scroller', code: scroller },
} as const;

export type ShaderExample = keyof typeof SHADER_EXAMPLES;

export const SHADER_EXAMPLE_NAMES = [
    'swirl',
    'trails',
    'split',
    'wipe',
    'edges',
    'plasma',
    'tunnel',
    'prism',
    'bloom',
    'crt',
    'ascii',
    'glitch',
    'dither',
    'scroller',
] as const satisfies readonly ShaderExample[];

export const isShaderExample = (name: unknown): name is ShaderExample =>
    SHADER_EXAMPLE_NAMES.some(each => each === name);
