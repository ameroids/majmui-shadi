/**
 * User quota limits helper
 * Default quota is 280 seats.
 * Specific partially participating couples/users have a custom limit of 40 seats.
 */

// IDs of partially participating users:
// - Taha Raipuriawala (groom): 60434889 -> 526e4b61-6332-40c0-907d-27b879947826
// - Ummehani Saify (bride): 30900503 -> f46a5967-fa18-4c76-bab0-265a0bcdf95a
// - Insiya Indorewala (bride): 40420527 -> 507f5407-5b98-471f-af23-4e0de5944c51
// - Ummehani Patrawala (bride): 60432680 -> 6aefd5bc-bffb-43c3-a5e0-9482de790f65

export const PARTIAL_USERS = {
  '526e4b61-6332-40c0-907d-27b879947826': 40, // Taha Raipuriawala
  'f46a5967-fa18-4c76-bab0-265a0bcdf95a': 40, // Ummehani Saify
  '507f5407-5b98-471f-af23-4e0de5944c51': 40, // Insiya Indorewala
  '6aefd5bc-bffb-43c3-a5e0-9482de790f65': 40, // Ummehani Patrawala
  // Also match by username for robustness
  '60434889': 40,
  '30900503': 40,
  '40420527': 40,
  '60432680': 40,
}

export function getUserBaseSeatLimit(userOrId) {
  if (!userOrId) return 280
  if (typeof userOrId === 'string') {
    return PARTIAL_USERS[userOrId] || 280
  }
  const id = userOrId.id
  const username = userOrId.username
  if (id && PARTIAL_USERS[id]) return PARTIAL_USERS[id]
  if (username && PARTIAL_USERS[username]) return PARTIAL_USERS[username]
  return 280
}

export function getUserTotalSeatLimit(userOrId, extraThaals = 0) {
  const base = getUserBaseSeatLimit(userOrId)
  return base + ((extraThaals || 0) * 8)
}
