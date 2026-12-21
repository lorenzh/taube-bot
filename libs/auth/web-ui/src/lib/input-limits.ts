/**
 * Longest text the forms take; longer input is refused, never cut: the inputs have no
 * `maxlength` (Chrome would cut a paste silently), a hint names the limit and the button stays
 * disabled.
 */
export const PASSKEY_NAME_MAX_LENGTH = 64;
/** Setup tokens are 43 characters; the limit leaves room for a pasted newline or spaces. */
export const SETUP_TOKEN_MAX_LENGTH = 128;
