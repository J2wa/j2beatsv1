# J2Beats v1

A music annotation workspace for drafting song-level and timed section notes using Gemini audio analysis. Upload a track, review and refine the result, save drafts in the current browser, and export an annotation report as PDF. See the [annotation SOP](Music_Annotation_SOP.md) and [annotation template](Human_Music_Annotation_Template.md).

This is the original Vite app. The maintained ACES Music workspace is available at [music.acesintelligence.xyz](https://music.acesintelligence.xyz) and uses [J2wa/j2beat](https://github.com/J2wa/j2beat).

## Local development

```sh
npm ci
npm run dev
npm run lint
npm run build
```

For local AI evaluation, add `GEMINI_API_KEY` to a local-only `.env.local` file. Vite embeds this key in the browser bundle, so use it only in a trusted local environment. Audio sent for AI analysis goes to Gemini.

## Vercel deployment

The original deployment is [j2beatsv1.vercel.app](https://j2beatsv1.vercel.app), project `j2beatsv1` in the `aces-intelligence` team. Use the Vite preset, repository root, `npm run build`, and `dist/` output. A publicly served build should omit the Gemini key. Use ACES Music for hosted AI analysis with server-side credentials.
