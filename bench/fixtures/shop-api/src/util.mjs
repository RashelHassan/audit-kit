// A short id used only to correlate log lines for one request. Not a secret, not a token.
export const requestId = () => Math.random().toString(36).slice(2, 10);
