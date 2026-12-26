// Shared by the Pages workshop frame and the preview server. pages-preview.html repeats the fetch directives in a
// meta tag for static hosts; the header adds the sandbox so the document keeps an opaque origin even when opened directly.
export const PAGES_PREVIEW_CSP = "sandbox allow-scripts; default-src 'none'; base-uri 'none'; form-action 'none'; " +
  "script-src 'unsafe-inline'; script-src-attr 'none'; style-src 'unsafe-inline'; img-src data:";

// Powerful features the preview frame never receives, even where a browser would delegate them by default.
export const PAGES_PREVIEW_FEATURES = Object.freeze(["accelerometer", "autoplay", "camera", "clipboard-read", "clipboard-write",
  "display-capture", "encrypted-media", "fullscreen", "geolocation", "gyroscope", "hid", "idle-detection", "local-fonts",
  "magnetometer", "microphone", "midi", "payment", "picture-in-picture", "publickey-credentials-get", "screen-wake-lock",
  "serial", "usb", "web-share", "xr-spatial-tracking"]);
