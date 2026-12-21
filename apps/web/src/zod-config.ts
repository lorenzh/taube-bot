import * as z from 'zod';

// Zod probes for `new Function`, which the Content Security Policy refuses (and reports) without
// `unsafe-eval`; its validators run without the probe. This file is a polyfill entry of the build
// (`apps/web/project.json`) because the schemas of the libraries ask for the probe as soon as
// their chunk loads, which is before any code of `main.ts` runs; polyfills load first.
z.config({ jitless: true });
