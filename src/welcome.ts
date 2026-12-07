import type { WelcomeView } from './components/welcome/welcome.ts';

export const welcomeOf = (windows: number): WelcomeView => ({ shown: windows === 0 });
