# Media CDN frontend

Nuxt frontend for the CDN media service. It supports uploading images and videos, browsing company libraries, and previewing or playing selected media.

## Setup

Install dependencies:

```bash
npm install
```

Configure the backend URL and, if enabled, its API key:

```powershell
$env:CDN_API_URL = "http://127.0.0.1:8000"
$env:CDN_API_KEY = "your-api-key"
```

The API key is sent only by the Nuxt server-side proxy and is not exposed to the browser. The backend must allow the Nuxt origin in its CORS configuration for direct media URLs returned in metadata; media content served through the frontend proxy does not require browser-to-backend CORS.

## Development

```bash
npm run dev
```

Open `http://localhost:3000`. Upload images at `/upload/image` and videos at `/upload/video`. Fixed-company upload pages at `/upload/acme/image` and `/upload/acme/video` always target company code `acme`. The standard libraries at `/media/images` and `/media/videos` require a company code to browse the CDN. Fixed-company saved lists at `/media/acme/images` and `/media/acme/videos` read upload metadata from this browser's local storage, stored separately for images and videos; these local lists are not shared across browsers or devices. Selected images and videos open at `/media/images/<company-code>/<media-id>` and `/media/videos/<company-code>/<media-id>`.

When the CDN accepts an upload for background processing, the upload page polls its task until completion and remains locked while processing. It shows a success message when the task finishes or an error if processing fails.

Video previews use Video.js for HLS and common browser-supported formats. If native playback fails, the page tries a browser-compatible WebM/MP4 conversion; this fallback requires `FORMAT_TRANSFORMATION=true` and FFmpeg on the CDN backend. Actual codec support still depends on the browser.

## Production

```bash
npm run build
npm run preview
```

## Lint

```bash
npm run lint
npm run lint:fix
```
