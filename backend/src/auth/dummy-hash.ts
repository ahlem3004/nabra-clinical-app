/**
 * Fixed argon2 hash of a random throwaway value, generated ONCE (not per
 * request) with the same default parameters the app uses for real hashes:
 * argon2id v=19 m=65536 t=3 p=4.
 *
 * Purpose: when a login attempt names an email that does not exist,
 * AuthService verifies the submitted password against THIS hash so every
 * failed login costs exactly one argon2 verification — removing the
 * "unknown email returns faster than wrong password" timing oracle.
 *
 * This string is a hash of a synthetic random value; it is NOT a secret and
 * contains no credential.
 */
export const DUMMY_LOGIN_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$b1lPXYIpugTYfXzf2iWJeg$km2u8fpgiyGiBnRU4iDkQh3h3dUC8Mf8AdBx0xwriU0';
