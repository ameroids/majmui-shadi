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
  'f46a5967-fa18-4c76-bab0-265a0bcdf95a': 64, // Ummehani Saify
  '507f5407-5b98-471f-af23-4e0de5944c51': 40, // Insiya Indorewala
  '6aefd5bc-bffb-43c3-a5e0-9482de790f65': 40, // Ummehani Patrawala
  // Also match by username for robustness
  '60434889': 40,
  '30900503': 64,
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

// VIP (Vevaan) limits in PEOPLE (1 thaal = 8 people)
// Groom VIP event = Paan Gulaab (Groom's VIP guests)
// Bride VIP event = Walima (Bride's VIP guests)
export const GROOM_VIP_LIMITS = {
  '60434889': 80,   // 1 M Taha Raipuri (10 thaals)
  '8717960121': 80,
  '30348528': 80,   // 2 M Hatim Dhari (10 thaals)
  '8770025575': 80,
  '40419844': 136,  // 3 Husain pipariya (17 thaals)
  '9425475483': 136,
  '9425956003': 160, // 4 Ibrahim Salim (20 thaals)
  '60461686': 112,  // 5 Taikhum charwa (14 thaals)
  '7089131154': 112,
  '30347583': 96,   // 6 mohammed lokmanji (12 thaals)
  '7581881953': 96,
  '30421697': 88,   // 7 Taher bhai Ezzi (11 thaals)
  '7879895186': 88,
  '30343405': 80,   // 8 M Murtaza Rafiq (10 thaals)
  '9039831784': 80,
  '30346017': 160,  // 9 M Taha battery (20 thaals)
  '7089084802': 160,
  '30433157': 0,    // 11 Murtaza Qutbi (0 thaals)
  '8319710442': 0,
  '30433152': 120,  // 12 Yusuf Qutbi (15 thaals)
  '9340686269': 120,
  '30340188': 80,   // 13 Abdul Qadir (10 thaals)
  '8085311188': 80,
}

export const BRIDE_VIP_LIMITS = {
  '30340762': 56,   // 1 Fatema Jawad (7 thaals)
  '9993411272': 56,
  '30355483': 80,   // 2 Naqiya Burhanpur (10 thaals)
  '6267946640': 80,
  '30900229': 136,  // 3 Zenab Chakri (17 thaals)
  '9754053152': 136,
  '9425956003': 112, // 4 Nafisa maloo (14 thaals)
  '604731720': 64,  // 5 Amatullah (8 thaals)
  '8517831364': 64,
  '30804830': 88,   // 6 sakina lokmanji (11 thaals)
  '7974626946': 88,
  '30341524': 96,   // 7 Fatema rajod (12 thaals)
  '7898585731': 96,
  '40420527': 64,   // 8 Insiya indore Wala (8 thaals)
  '9039831784': 64,
  '60432680': 56,   // 9 Umme Hani (7 thaals)
  '9424092725': 56,
  '30900503': 24,   // 11 Umme Hani (3 thaals)
  '8518859874': 24,
  '30340676': 136,  // 12 Mubaraka Jawad (17 thaals)
  '7827525599': 136,
  '30349091': 80,   // 13 Fatema Gharyali (10 thaals)
  '9109707653': 80,
}

export function isVipEventForRole(eventName, role) {
  if (!eventName || !role) return false
  const name = eventName.toLowerCase().replace(/\s+/g, '')
  if (role === 'groom') return name.includes('paangul')
  if (role === 'bride') return name.includes('walima')
  return false
}

export const GROOM_VIP_BY_NAME = [
  ['taha raipuri', 80],
  ['hatim dhari', 80],
  ['husain pipariya', 136],
  ['ibrahim salim', 160],
  ['taikhum charwa', 112],
  ['mohammed lokmanji', 96],
  ['taher bhai ezzi', 88],
  ['murtaza rafiq', 80],
  ['taha battery', 160],
  ['murtaza qutbi', 0],
  ['yusuf qutbi', 120],
  ['abdul qadir', 80],
]

export const BRIDE_VIP_BY_NAME = [
  ['fatema jawad', 56],
  ['naqiya burhanpur', 80],
  ['zenab chakri', 136],
  ['nafisa maloo', 112],
  ['nafisa malo', 112],
  ['nafisa', 112],
  ['amatullah', 64],
  ['sakina lokmanji', 88],
  ['fatema rajod', 96],
  ['insiya indore', 64],
  ['umme hani patrawala', 56],
  ['ummehani patrawala', 56],
  ['umme hani saify', 24],
  ['ummehani saify', 24],
  ['mubaraka jawad', 136],
  ['fatema gharyali', 80],
]

export function isGeneralLimitExempt(user) {
  if (!user) return false
  const username = user.username ? String(user.username).trim() : ''
  return username === '30341406' || user.id === 'b7a9aa4e-9222-4da0-ac1e-3c171d728f34'
}

export function getUserVipLimit(user) {
  if (!user || !user.role) return null
  const map = user.role === 'groom' ? GROOM_VIP_LIMITS : user.role === 'bride' ? BRIDE_VIP_LIMITS : null
  if (!map) return null
  const username = user.username ? String(user.username).trim() : ''
  const mobile = user.mobile ? String(user.mobile).replace(/\D/g, '').slice(-10) : ''
  if (username && username in map) return map[username]
  if (mobile && mobile in map) return map[mobile]
  const displayName = (user.display_name || user.full_name || '').toLowerCase().trim()
  if (displayName) {
    const nameList = user.role === 'groom' ? GROOM_VIP_BY_NAME : BRIDE_VIP_BY_NAME
    const match = nameList.find(([needle]) =>
      needle.split(/\s+/).every((word) => displayName.includes(word))
    )
    if (match) return match[1]
  }
  return null
}
