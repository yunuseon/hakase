import { declarations } from '../declarations.ts';
import { merge } from 'rxjs';
import { distinctUntilChanged, ignoreElements, map, mergeMap, shareReplay } from 'rxjs/operators';
import { rollSection, voiceCommandOf, voiceSections } from '../components/voice/voice-controls.ts';
import { notesOf, type Heard } from '../model/voice.ts';
import type { Program, Surfaced } from '../program.ts';
import type { AppInput } from '../protocol.ts';

export const voiceProgram = {
    ...declarations.voice,
    size: { width: 400, height: 480 },
    minimum: { width: 220, height: 180 },
    launch: async () => {
        const [{ HksVoice }, { HksProperties }, { HksRoll }] = await Promise.all([
            import('../components/voice/voice.component.ts'),
            import('../shared/ui/properties.component.ts'),
            import('../components/roll/roll.component.ts'),
        ]);
        const voice = new HksVoice();
        const roll = new HksRoll();
        roll.slot = 'roll';
        voice.append(roll);
        const properties = new HksProperties();
        properties.slot = 'controls';
        voice.append(properties);

        return {
            element: voice,
            run$: ({ sounding$, playhead$, listening$ }, { told$ }) => {
                // Together: notes derived beside the sounding would reach the connect below by two paths.
                const heard$ = sounding$.pipe(
                    map((sounding): Heard => ({ sounding, notes: notesOf(sounding) })),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const sections$ = sounding$.pipe(
                    map(({ voice: document }) => document),
                    distinctUntilChanged(),
                    map(voiceSections),
                    shareReplay({ bufferSize: 1, refCount: true }),
                );

                const rolled$ = sounding$.pipe(
                    map(({ voice: { roll: drawn, root } }) => ({ roll: drawn, root })),
                    distinctUntilChanged((a, b) => a.roll === b.roll && a.root === b.root),
                );

                return merge(
                    voice.connect$(heard$, playhead$, listening$).pipe(ignoreElements()),
                    roll.connect$(rolled$, playhead$).pipe(ignoreElements()),
                    roll.changes$.pipe(
                        map(({ command, start }): AppInput => ({
                            kind: 'voice',
                            command: { kind: 'roll', command, start },
                        })),
                    ),
                    properties.connect$(sections$).pipe(ignoreElements()),
                    sounding$.pipe(
                        map(({ voice: document }) => document),
                        distinctUntilChanged(),
                        map((document): Surfaced => ({
                            kind: 'surface',
                            sections: [...voiceSections(document), rollSection(document)],
                        })),
                    ),
                    merge(properties.changes$, told$).pipe(
                        mergeMap(change =>
                            voiceCommandOf(change).map((command): AppInput => ({
                                kind: 'voice',
                                command,
                            })),
                        ),
                    ),
                    voice.changes$.pipe(
                        map((event): AppInput =>
                            event.kind === 'listen'
                                ? { kind: 'listen' }
                                : { kind: 'voice', command: event.command },
                        ),
                    ),
                );
            },
        };
    },
} satisfies Program;
