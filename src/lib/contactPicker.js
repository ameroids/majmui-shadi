/**
 * Utility to pick a contact number using the native Contact Picker API or Android bridge.
 * Formats:
 * - If contains a country code (like +971, +1, +44) or > 10 digits: returns clean international string (e.g. +971501234567)
 * - If 10 digits without country code: returns clean 10-digit string (e.g. 9820123456)
 */
export async function pickContactNumber() {
  // 1. Android WebView bridge if implemented
  if (window.Android && typeof window.Android.pickContact === 'function') {
    try {
      const res = await window.Android.pickContact()
      if (res) {
        return cleanPhone(res)
      }
    } catch (e) {
      console.warn('Android.pickContact error:', e)
    }
  }

  // 2. Standard Web Contact Picker API (Chrome / Edge / Samsung Internet on Android)
  if ('contacts' in navigator && 'ContactsManager' in window) {
    try {
      const props = ['tel']
      const opts = { multiple: false }
      const contacts = await navigator.contacts.select(props, opts)
      if (contacts && contacts.length > 0 && contacts[0].tel && contacts[0].tel.length > 0) {
        const raw = contacts[0].tel[0]
        return cleanPhone(raw)
      }
    } catch (e) {
      // User cancelled or permission denied
      if (e.name !== 'AbortError') {
        console.warn('Contact picker error:', e)
      }
    }
  }

  return null
}

export function isContactPickerSupported() {
  return (
    (typeof window !== 'undefined' && window.Android && typeof window.Android.pickContact === 'function') ||
    (typeof navigator !== 'undefined' && 'contacts' in navigator && 'ContactsManager' in window)
  )
}

export function cleanPhone(raw) {
  if (!raw) return ''
  const trimmed = raw.trim()
  const isExplicitPlus = trimmed.startsWith('+')
  const digits = trimmed.replace(/\D/g, '')

  // If number starts with + and has digits, preserve +
  if (isExplicitPlus && digits.length >= 7) {
    return `+${digits}`
  }

  // If 10 digits, it's an Indian local mobile
  if (digits.length === 10) {
    return digits
  }

  // If starts with 91 and has 12 digits (Indian with 91 code)
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2) // return standard 10 digit local
  }

  // If more than 10 digits, treat as international with country code
  if (digits.length > 10) {
    return `+${digits}`
  }

  return digits
}

/**
 * Validates a mobile number according to its mode:
 * - Local (isInternational = false): exactly 10 digits
 * - International (isInternational = true): between 7 and 15 digits (ITU-T E.164 standard)
 */
export function isValidPhone(phone, isInternational = false) {
  if (!phone) return false
  const digits = phone.replace(/\D/g, '')
  if (isInternational) {
    return digits.length >= 7 && digits.length <= 15
  }
  return digits.length === 10
}
