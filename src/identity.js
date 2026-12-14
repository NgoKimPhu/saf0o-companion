const IDENTITY_STORAGE_KEY = '__frameAppearAsMM__'
const IDENTITIES = ['saf0o', 'metamask', 'both']

// Older versions stored a boolean. An unset or unreadable value injects both.
function toIdentity(value) {
  if (value === true) return 'metamask'
  if (value === false) return 'saf0o'
  return IDENTITIES.includes(value) ? value : 'both'
}

module.exports = { IDENTITY_STORAGE_KEY, IDENTITIES, toIdentity }
