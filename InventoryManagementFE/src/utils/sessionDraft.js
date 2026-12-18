const DRAFT_PREFIX = "pqm_draft";

const getUserScope = () => {
  try {
    const raw = localStorage.getItem("user");
    if (!raw) return "anon";
    const parsed = JSON.parse(raw);
    return parsed?.id || parsed?.email || parsed?.username || "anon";
  } catch {
    return "anon";
  }
};

export const buildDraftKey = (moduleKey) => `${DRAFT_PREFIX}:${getUserScope()}:${moduleKey}`;

export const loadSessionDraft = (moduleKey) => {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(buildDraftKey(moduleKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
};

export const saveSessionDraft = (moduleKey, data) => {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    if (data == null) {
      window.sessionStorage.removeItem(buildDraftKey(moduleKey));
      return;
    }
    window.sessionStorage.setItem(
      buildDraftKey(moduleKey),
      JSON.stringify({ ...data, _savedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota or serialization errors
  }
};

export const clearSessionDraft = (moduleKey) => {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.removeItem(buildDraftKey(moduleKey));
  } catch {
    // Ignore storage errors
  }
};

export const clearAllSessionDrafts = () => {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    const keysToRemove = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(`${DRAFT_PREFIX}:`)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
};
