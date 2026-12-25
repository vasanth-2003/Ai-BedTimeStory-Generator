// Frontend configuration. Loaded before index.js (see index.html).

// After deploying the backend folder on Vercel, paste its URL here
// (no trailing slash), e.g. "https://my-story-backend.vercel.app"
const PRODUCTION_API_BASE = "https://ai-bed-time-story-generator.vercel.app";

(function () {
    const isLocal = ["localhost", "127.0.0.1", ""].includes(location.hostname);

    window.APP_CONFIG = {
        // Local dev: Flask on :5000. Deployed: the backend's Vercel URL.
        API_BASE: isLocal ? "http://127.0.0.1:5000" : PRODUCTION_API_BASE,
    };
})();
