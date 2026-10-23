/** The `email`, `phone` and `url` grammars of §4.8; the specification fixes none, so these are this implementation's choice. */
export const FORMAT_PATTERNS: Readonly<Record<'email' | 'phone' | 'url', RegExp>> = {
  email: /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/,
  phone: /^\+?[0-9](?:[0-9 ()-]*[0-9])?$/,
  url: /^[A-Za-z][A-Za-z0-9+.-]*:(?:\/\/)?[^\s]+$/,
};

/** Whether a string has between 7 and 15 digits, the E.164 count. */
export function hasE164DigitCount(text: string): boolean {
  const digits = text.replace(/[^0-9]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}
