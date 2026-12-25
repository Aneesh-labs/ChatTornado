/**
 * Manages the 5 distinct ChatTornado login page variants:
 *   1. Terminal Grid   (LoginDesktop)
 *   2. Signal Field    (LoginDesktop2)
 *   3. Monolith Studio (LoginDesktop3)
 *   4. Orbital Console (LoginDesktop4)
 *   5. Pocket Studio   (LoginMobile)
 *
 * Behavior:
 * - If a visitor pins a variant ("Use only this login page"), it is persisted
 *   in localStorage and always shown on future visits.
 * - Otherwise, unpinned visitors automatically rotate to the next variant on
 *   each new visit.
 * - URL override `?v=1..5` (or `?desktop=1..5`) previews a specific variant
 *   without altering the visitor's pin unless they explicitly pin it.
 */

export const LOGIN_VARIANTS = [
  {
    id: 1,
    key: "terminal",
    name: "Terminal Grid",
    tagline: "Interactive mesh & tilt card",
    kind: "desktop",
  },
  {
    id: 2,
    key: "signal",
    name: "Signal Field",
    tagline: "Editorial split & ambient drift",
    kind: "desktop",
  },
  {
    id: 3,
    key: "monolith",
    name: "Monolith Studio",
    tagline: "Minimal architectural focus",
    kind: "desktop",
  },
  {
    id: 4,
    key: "orbital",
    name: "Orbital Console",
    tagline: "Sleek telemetry & boot sequence",
    kind: "desktop",
  },
  {
    id: 5,
    key: "pocket",
    name: "Pocket Studio",
    tagline: "Compact mobile-first experience",
    kind: "mobile",
  },
];

const PINNED_KEY = "chattornado_login_pinned";
const ROTATION_KEY = "chattornado_login_rotation_idx";

export function getPinnedVariantId() {
  try {
    const raw = localStorage.getItem(PINNED_KEY);
    if (!raw) return null;
    const id = parseInt(raw, 10);
    if (LOGIN_VARIANTS.some((v) => v.id === id)) return id;
    return null;
  } catch {
    return null;
  }
}

export function setPinnedVariantId(id) {
  try {
    if (id == null) {
      localStorage.removeItem(PINNED_KEY);
    } else if (LOGIN_VARIANTS.some((v) => v.id === Number(id))) {
      localStorage.setItem(PINNED_KEY, String(id));
    }
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

/**
 * Resolves which login variant (1..5) to display on initial mount.
 * Respects:
 *   1. URL param `?v=1..5` or `?desktop=1..5`
 *   2. User's pinned favorite variant in localStorage
 *   3. Auto-rotation across all 5 variants (advancing on each unpinned visit)
 */
export function resolveInitialVariantId(isMobileViewport = false) {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const override = parseInt(params.get("v") || params.get("desktop") || "", 10);
    if (!Number.isNaN(override) && LOGIN_VARIANTS.some((v) => v.id === override)) {
      return override;
    }
  }

  const pinned = getPinnedVariantId();
  if (pinned !== null) {
    return pinned;
  }

  // On small mobile screens, still prefer Pocket Studio on very first visit,
  // or rotate through all 5 on subsequent visits.
  try {
    const rawIdx = localStorage.getItem(ROTATION_KEY);
    if (rawIdx === null) {
      const initialId = isMobileViewport ? 5 : 1;
      localStorage.setItem(ROTATION_KEY, String(initialId % LOGIN_VARIANTS.length));
      return initialId;
    }
    const idx = parseInt(rawIdx, 10);
    const safeIdx = Number.isFinite(idx) && idx >= 0 ? idx % LOGIN_VARIANTS.length : 0;
    const nextIdx = (safeIdx + 1) % LOGIN_VARIANTS.length;
    localStorage.setItem(ROTATION_KEY, String(nextIdx));
    return LOGIN_VARIANTS[safeIdx].id;
  } catch {
    return isMobileViewport ? 5 : 1;
  }
}
