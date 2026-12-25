import { supabase } from './supabaseClient'
import { JODA_MAPPING } from './jodaMapping'

// Split large .in(...) UUID filters into bounded chunks so PostgREST URLs never trigger 400 Bad Request.
async function fetchInChunks(ids, chunkSize, queryFn) {
  if (!ids || ids.length === 0) return []
  const uniqueIds = Array.from(new Set(ids))
  const chunks = []
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    chunks.push(uniqueIds.slice(i, i + chunkSize))
  }
  const chunkResults = await Promise.all(chunks.map((chunk) => queryFn(chunk)))
  return chunkResults.flatMap((rows) => (rows && rows.length > 0 ? rows : []))
}

// --------------------------- Auth -----------------------------------------

export async function authenticate(username, password, expectedRoles) {
  try {
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .ilike('username', username.trim())
      .eq('password_hash', password)
      .maybeSingle()

    if (error) {
      return { user: null, error: `DB Error: ${error.message || JSON.stringify(error)}` }
    }
    if (!user) {
      return { user: null, error: 'Incorrect username or password.' }
    }

    if (expectedRoles && !expectedRoles.includes(user.role)) {
      return { user: null, error: 'This login panel does not match this account type.' }
    }
    
    const { password_hash: _pw, ...safeUser } = user
    
    // Fetch partner name for WhatsApp template if bride/groom
    if (safeUser.role === 'bride' || safeUser.role === 'groom') {
      const jodaInfo = JODA_MAPPING[safeUser.username.trim()]
      if (jodaInfo?.partnerUsername) {
        const { data: partner } = await supabase
          .from('users')
          .select('display_name')
          .eq('username', jodaInfo.partnerUsername)
          .maybeSingle()
        if (partner) {
          safeUser.partner_name = partner.display_name
        }
      } else {
        const match = safeUser.username.match(/^(\d+)(.*)$/i)
        if (match) {
          const pairNumber = match[1]
          const partnerRole = safeUser.role === 'groom' ? 'bride' : 'groom'
          const { data: partner } = await supabase
            .from('users')
            .select('display_name')
            .eq('role', partnerRole)
            .like('username', `${pairNumber}%`)
            .maybeSingle()
          if (partner) {
            safeUser.partner_name = partner.display_name
          }
        }
      }
    }
    
    return { user: safeUser, error: null }
  } catch (err) {
    return { user: null, error: `App Error: ${err.message}` }
  }
}

// --------------------------- Users (Admin) ----------------------------------

export async function updateUserPermissions(userId, updates) {
  const { error } = await supabase
    .from('users')
    .update(updates) // { can_add_invitees: bool, can_send_invitations: bool }
    .eq('id', userId)

  if (error) throw error
  return true
}

// --------------------------- Events -----------------------------------------

export async function getEvents() {
  const { data: events, error } = await supabase
    .from('events')
    .select('*')
    .eq('active', true)
  if (error) {
    console.error('Error fetching events:', error)
    return []
  }
  return events
}

// --------------------------- Families (master data, read-mostly) -----------

export async function searchFamilyByHofIts(hofIts) {
  if (!hofIts) return null
  const { data: family, error } = await supabase
    .from('families')
    .select('id, hof_its, surname, is_manual, family_members(*)')
    .eq('hof_its', hofIts.trim())
    .maybeSingle()
    
  if (!error && family) {
    return {
      id: family.id,
      hof_its: family.hof_its,
      surname: family.surname,
      is_manual: family.is_manual,
      members: family.family_members || [],
    }
  }
  return null
}



export async function searchFamiliesByName(nameQuery) {
  if (!nameQuery || !nameQuery.trim()) return []

  const trimmed = nameQuery.trim()
  const tokens = trimmed.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return []

  const familyIds = new Set()

  try {
    if (tokens.length === 1) {
      const searchStr = `%${tokens[0]}%`

      const [famRes, memRes] = await Promise.all([
        supabase
          .from('families')
          .select('id')
          .or(`surname.ilike.${searchStr},hof_its.ilike.${searchStr}`)
          .limit(30),
        supabase
          .from('family_members')
          .select('family_id')
          .or(`full_name.ilike.${searchStr},member_its.ilike.${searchStr}`)
          .limit(40),
      ])

      if (famRes.data) famRes.data.forEach((f) => familyIds.add(f.id))
      if (memRes.data) memRes.data.forEach((m) => familyIds.add(m.family_id))
    } else {
      // Multi-keyword search

      // 1. Check if any member's full_name contains ALL tokens (in any order)
      // We try .or(`and(...)`) and .ilikeAllOf to ensure compatibility across PostgREST versions
      const andFilter = tokens.map((t) => `full_name.ilike.%${t}%`).join(',')
      const patterns = tokens.map((t) => `%${t}%`)

      const [memAndRes, famAndRes] = await Promise.all([
        supabase
          .from('family_members')
          .select('family_id')
          .or(`and(${andFilter})`)
          .limit(30),
        supabase
          .from('families')
          .select('id')
          .or(`and(${tokens.map((t) => `surname.ilike.%${t}%`).join(',')})`)
          .limit(30),
      ])

      if (memAndRes.data && memAndRes.data.length > 0) {
        memAndRes.data.forEach((m) => familyIds.add(m.family_id))
      } else {
        // Fallback using ilikeAllOf
        const { data: memAllOf } = await supabase
          .from('family_members')
          .select('family_id')
          .ilikeAllOf('full_name', patterns)
          .limit(30)
        if (memAllOf) memAllOf.forEach((m) => familyIds.add(m.family_id))
      }

      if (famAndRes.data && famAndRes.data.length > 0) {
        famAndRes.data.forEach((f) => familyIds.add(f.id))
      }

      // 2. Cross-field search: one token matches the family (surname or hof_its),
      // and the other tokens match members of that family
      for (const t of tokens) {
        const otherTokens = tokens.filter((tok) => tok !== t)
        if (otherTokens.length === 0) continue

        const { data: famsWithToken } = await supabase
          .from('families')
          .select('id')
          .or(`surname.ilike.%${t}%,hof_its.ilike.%${t}%`)
          .limit(20)

        if (famsWithToken && famsWithToken.length > 0) {
          const famIds = famsWithToken.map((f) => f.id)

          let memQuery = supabase
            .from('family_members')
            .select('family_id')
            .in('family_id', famIds)
            .limit(20)

          if (otherTokens.length === 1) {
            memQuery = memQuery.or(`full_name.ilike.%${otherTokens[0]}%,member_its.ilike.%${otherTokens[0]}%`)
          } else {
            const otherAnd = otherTokens.map((ot) => `full_name.ilike.%${ot}%`).join(',')
            memQuery = memQuery.or(`and(${otherAnd})`)
          }

          const { data: crossMembers } = await memQuery
          if (crossMembers && crossMembers.length > 0) {
            crossMembers.forEach((m) => familyIds.add(m.family_id))
          }
        }
      }
    }

    if (familyIds.size === 0) return []

    const targetIds = Array.from(familyIds).slice(0, 30)

    // Fetch full families with their members
    const { data: families, error } = await supabase
      .from('families')
      .select('id, hof_its, surname, is_manual, family_members(*)')
      .in('id', targetIds)

    if (error || !families) {
      console.error('Error fetching family details:', error)
      return []
    }

    return families.map((f) => ({
      id: f.id,
      hof_its: f.hof_its,
      surname: f.surname,
      is_manual: f.is_manual,
      members: f.family_members || [],
    }))
  } catch (err) {
    console.error('searchFamiliesByName error:', err)
    return []
  }
}

export async function getFamilyWithMembersById(familyId) {
  if (!familyId) return null
  const { data, error } = await supabase
    .from('families')
    .select('id, hof_its, surname, is_manual, family_members(*)')
    .eq('id', familyId)
    .single()

  if (error || !data) {
    console.error('Error fetching family by id:', error)
    return null
  }

  return {
    id: data.id,
    hof_its: data.hof_its,
    surname: data.surname,
    is_manual: data.is_manual,
    members: data.family_members || []
  }
}


export async function checkExistingMembersByIts(itsList, excludeFamilyId = null) {
  if (!itsList || itsList.length === 0) return []
  const cleanList = itsList.map((its) => String(its || '').trim()).filter(Boolean)
  if (cleanList.length === 0) return []

  let query = supabase
    .from('family_members')
    .select('id, member_its, full_name, family_id, families(id, surname, hof_its)')
    .in('member_its', cleanList)

  if (excludeFamilyId) {
    query = query.neq('family_id', excludeFamilyId)
  }

  const { data, error } = await query
  if (error) {
    console.error('checkExistingMembersByIts error:', error)
    return []
  }
  return data || []
}

export async function createManualFamily({ surname, members, hof_its }) {
  // Generate a full internal UUID for custom families if not provided
  const generatedHofIts = hof_its && hof_its.trim() !== '' 
    ? hof_its.trim() 
    : `CUSTOM-FAM-${crypto.randomUUID()}`

  const { data: family, error: famError } = await supabase
    .from('families')
    .insert([{ hof_its: generatedHofIts, surname: surname.trim(), is_manual: true }])
    .select()
    .single()
    
  if (famError) throw famError
  
  const memberRows = members.map(m => ({
    family_id: family.id,
    member_its: m.member_its && m.member_its.trim() !== '' 
      ? m.member_its.trim() 
      : `CUSTOM-MEM-${crypto.randomUUID()}`,
    full_name: (m.full_name || '').trim(),
    mobile: m.mobile ? m.mobile.trim() : null,
    relationship: m.relationship || null,
    gender: m.gender || null
  }))
  
  const { data: insertedMembers, error: memError } = await supabase
    .from('family_members')
    .insert(memberRows)
    .select()
    
  if (memError) {
    // Compensating rollback: clean up newly created family so we don't leave an orphaned record
    await supabase.from('families').delete().eq('id', family.id)
    throw memError
  }
  
  return {
    ...family,
    members: insertedMembers
  }
}

export async function updateManualFamily(familyId, { surname, members, hof_its }) {
  // Update family
  const updateData = { surname: surname.trim() }
  if (hof_its && hof_its.trim() !== '') {
    updateData.hof_its = hof_its.trim()
  }

  const { data: family, error: famError } = await supabase
    .from('families')
    .update(updateData)
    .eq('id', familyId)
    .select()
    .single()
    
  if (famError) throw famError

  // Fetch existing members to figure out what to delete/update
  const { data: existingMembers } = await supabase
    .from('family_members')
    .select('id, member_its')
    .eq('family_id', familyId)

  const existingMap = new Map((existingMembers || []).map(m => [m.id, m]))
  const untouchedExistingIds = new Set(existingMap.keys())
  
  // Upsert members manually
  for (const m of members) {
    const existingMember = m.id ? existingMap.get(m.id) : null
    const memberIts = m.member_its && m.member_its.trim() !== ''
      ? m.member_its.trim()
      : (existingMember?.member_its || `CUSTOM-MEM-${crypto.randomUUID()}`)

    const memberData = {
      family_id: familyId,
      member_its: memberIts,
      full_name: (m.full_name || '').trim(),
      mobile: m.mobile ? m.mobile.trim() : null,
      relationship: m.relationship || null,
      gender: m.gender || null
    }
    
    // If the member came with an ID and it exists, update it
    if (m.id && existingMap.has(m.id)) {
      await supabase.from('family_members').update(memberData).eq('id', m.id)
      untouchedExistingIds.delete(m.id)
    } else {
      // New member added during edit
      await supabase.from('family_members').insert([memberData])
    }
  }
  
  // Delete members that were removed during edit
  if (untouchedExistingIds.size > 0) {
    await supabase.from('family_members').delete().in('id', Array.from(untouchedExistingIds))
  }
  
  // Return updated family with its members
  return getFamilyWithMembersById(familyId)
}

export async function splitMemberToNewFamily(memberId, newSurname) {
  const cleanSurname = (newSurname || '').trim()
  if (!cleanSurname) throw new Error('Surname is required to split member.')

  const hofIts = `CUSTOM-FAM-${crypto.randomUUID()}`
  const { data: newFamily, error: famErr } = await supabase
    .from('families')
    .insert([{ hof_its: hofIts, surname: cleanSurname, is_manual: true }])
    .select()
    .single()

  if (famErr) throw famErr

  const { error: memErr } = await supabase
    .from('family_members')
    .update({ family_id: newFamily.id })
    .eq('id', memberId)

  if (memErr) {
    await supabase.from('families').delete().eq('id', newFamily.id)
    throw memErr
  }

  // Keep any existing invitees / RSVPs intact while re-pointing them to the new family
  await supabase
    .from('invitees')
    .update({ family_id: newFamily.id, hof_its: hofIts, surname: cleanSurname })
    .eq('member_id', memberId)

  return newFamily
}

export async function getAllFamilies() {
  let allFams = []
  let from = 0
  const step = 1000

  while (true) {
    const { data, error } = await supabase
      .from('families')
      .select('*, family_members(id)')
      .range(from, from + step - 1)
      .order('surname', { ascending: true })

    if (error || !data || data.length === 0) break
    allFams = allFams.concat(data)
    if (data.length < step) break
    from += step
  }

  return allFams.map(f => ({
    ...f,
    members: f.family_members || []
  }))
}

// --------------------------- Invitees ---------------------------------------

export async function getInviteesByUser(userId) {
  const { data: invitees, error } = await supabase
    .from('invitees')
    .select('*')
    .eq('bride_groom_user_id', userId)
  
  if (error) return []
  return invitees
}

export async function getUserInviteesWithEvents(userId) {
  const { data: invitees, error } = await supabase
    .from('invitees')
    .select('*, invitation_member_events(event_id)')
    .eq('bride_groom_user_id', userId)
  
  if (error) return []
  return invitees
}

export async function saveInvitees(userId, family, selectedMembers) {
  // Find members of this family that were NOT selected and remove them from invitees
  const selectedMemberIds = new Set(selectedMembers.map(m => m.id))
  const unselectedMemberIds = (family.members || [])
    .filter(m => !selectedMemberIds.has(m.id))
    .map(m => m.id)

  if (unselectedMemberIds.length > 0) {
    await supabase
      .from('invitees')
      .delete()
      .eq('bride_groom_user_id', userId)
      .eq('family_id', family.id)
      .in('member_id', unselectedMemberIds)
  }

  if (selectedMembers.length === 0) {
    return getInviteesByUser(userId)
  }

  // Preserve existing invitation_status so editing mobile numbers never resets Ready/Sent statuses
  const { data: existingInvitees } = await supabase
    .from('invitees')
    .select('member_id, invitation_status')
    .eq('bride_groom_user_id', userId)
    .eq('family_id', family.id)

  const existingStatusMap = new Map((existingInvitees || []).map((inv) => [inv.member_id, inv.invitation_status]))

  const inviteeRows = selectedMembers.map(member => ({
    bride_groom_user_id: userId,
    family_id: family.id,
    member_id: member.id,
    hof_its: family.hof_its,
    member_its: member.member_its || member.id,
    full_name: member.full_name,
    surname: family.surname,
    mobile: member.mobile || null,
    relationship: member.relationship || null,
    gender: member.gender || 'Unknown',
    age: member.age !== undefined ? member.age : null,
    selected: true,
    invitation_status: existingStatusMap.get(member.id) || 'Not Invited'
  }))
  
  const { error } = await supabase
    .from('invitees')
    .upsert(inviteeRows, { onConflict: 'bride_groom_user_id, member_id' })

  if (error) throw error

  // Also update the global family_members table with the new mobile numbers if they exist
  for (const member of selectedMembers) {
    if (member.mobile && member.mobile.trim() !== '') {
      await supabase.from('family_members').update({ mobile: member.mobile.trim() }).eq('id', member.id)
    }
  }

  return getInviteesByUser(userId)
}

export async function removeInvitee(userId, inviteeId) {
  await supabase
    .from('invitees')
    .delete()
    .eq('id', inviteeId)
    .eq('bride_groom_user_id', userId)
}

export async function removeFamilyFromRoster(userId, familyId) {
  const { error: invErr } = await supabase
    .from('invitations')
    .delete()
    .eq('bride_groom_user_id', userId)
    .eq('family_id', familyId)
  if (invErr) throw invErr

  const { error: memErr } = await supabase
    .from('invitees')
    .delete()
    .eq('bride_groom_user_id', userId)
    .eq('family_id', familyId)
  if (memErr) throw memErr
}

export async function getFamiliesWithInviteesForUser(userId) {
  const invitees = await getInviteesByUser(userId)
  
  const byFamily = new Map()
  invitees.forEach((invitee) => {
    if (!byFamily.has(invitee.family_id)) {
      byFamily.set(invitee.family_id, {
        family_id: invitee.family_id,
        hof_its: invitee.hof_its,
        surname: invitee.surname,
        members: [],
      })
    }
    byFamily.get(invitee.family_id).members.push(invitee)
  })
  return Array.from(byFamily.values()).sort((a, b) => (a.surname || '').localeCompare(b.surname || ''))
}

// --------------------------- Invitations -------------------------------------

export async function getOtherInvitationsForMembers(members, currentUserId) {
  if (!members || members.length === 0) return []
  
  const memberIds = members.map(m => m.member_id || m.id).filter(Boolean)
  if (memberIds.length === 0) return []

  try {
    return await fetchInChunks(memberIds, 40, async (chunk) => {
      const { data, error } = await supabase
        .from('invitation_member_events')
        .select(`
          event_id,
          invitee_id,
          events ( id, event_name ),
          invitees!inner ( id, member_id, member_its, full_name ),
          invitations!inner ( id, bride_groom_user_id, status )
        `)
        .in('invitees.member_id', chunk)
        .neq('invitations.bride_groom_user_id', currentUserId)

      if (error) {
        console.error('getOtherInvitationsForMembers error:', error)
        return []
      }
      return data || []
    })
  } catch (err) {
    console.error('getOtherInvitationsForMembers catch:', err)
    return []
  }
}

export async function createInvitation(userId, payload) {
  const { data: record, error } = await supabase
    .from('invitations')
    .insert([{
      bride_groom_user_id: userId,
      family_id: payload.family_id,
      whatsapp_recipient_member_id: payload.recipient.member_id,
      status: 'Ready',
      generated_message: payload.message,
    }])
    .select()
    .single()
    
  if (error) throw error
  
  const rawIds = [...new Set(payload.member_events.map(me => me.member_id))]
  const { data: existingById } = await supabase.from('invitees').select('id').in('id', rawIds)
  const validInviteeIds = new Set((existingById || []).map(r => r.id))
  const idMap = {}
  rawIds.forEach(id => { if (validInviteeIds.has(id)) idMap[id] = id })

  const missingIds = rawIds.filter(id => !idMap[id])
  if (missingIds.length > 0) {
    const { data: byMember } = await supabase
      .from('invitees')
      .select('id, member_id')
      .eq('bride_groom_user_id', userId)
      .in('member_id', missingIds)
    ;(byMember || []).forEach(r => { idMap[r.member_id] = r.id })

    const stillMissing = missingIds.filter(id => !idMap[id])
    if (stillMissing.length > 0) {
      const { data: fms } = await supabase
        .from('family_members')
        .select('id, full_name, mobile, its_no, gender, age, family_id')
        .in('id', stillMissing)
      if (fms && fms.length > 0) {
        const toInsert = fms.map(fm => ({
          bride_groom_user_id: userId,
          family_id: fm.family_id || payload.family_id,
          member_id: fm.id,
          full_name: fm.full_name,
          mobile: fm.mobile,
          its_no: fm.its_no,
          gender: fm.gender,
          age: fm.age,
          invitation_status: 'Ready',
        }))
        const { data: inserted } = await supabase.from('invitees').insert(toInsert).select('id, member_id')
        ;(inserted || []).forEach(r => { idMap[r.member_id] = r.id })
      }
    }
  }

  const memberEventJunctions = payload.member_events
    .map(me => ({
      invitation_id: record.id,
      invitee_id: idMap[me.member_id] || me.member_id,
      event_id: me.event_id
    }))
  const { error: jErr } = await supabase.from('invitation_member_events').insert(memberEventJunctions)
  if (jErr) throw jErr
  
  const inviteeIds = [...new Set(memberEventJunctions.map(me => me.invitee_id))]
  
  await supabase
    .from('invitees')
    .update({ invitation_status: 'Ready' })
    .in('id', inviteeIds)

  return {
    ...record,
    surname: payload.surname,
    hof_its: payload.hof_its,
    recipient_name: payload.recipient.full_name,
    recipient_mobile: payload.recipient.mobile,
  }
}

export async function updateInvitationStatus(invitationId, status) {
  const updateData = { status }
  if (status === 'Sent') updateData.sent_at = new Date().toISOString()
  
  const { data: invitation, error } = await supabase
    .from('invitations')
    .update(updateData)
    .eq('id', invitationId)
    .select()
    .single()
    
  if (error) throw error
  
  const { data: junctions } = await supabase
    .from('invitation_member_events')
    .select('invitee_id')
    .eq('invitation_id', invitationId)
    
  if (junctions && junctions.length > 0) {
    const inviteeIds = [...new Set(junctions.map(j => j.invitee_id))]
    await supabase
      .from('invitees')
      .update({ invitation_status: status })
      .in('id', inviteeIds)
  }
  
  return invitation
}

export async function addEventsToInvitation(invitationId, newPairs) {
  if (!newPairs || newPairs.length === 0) return
  const rows = newPairs.map((p) => ({
    invitation_id: invitationId,
    invitee_id: p.member_id,
    event_id: p.event_id,
  }))
  const { error } = await supabase
    .from('invitation_member_events')
    .upsert(rows, { onConflict: 'invitation_id, invitee_id, event_id', ignoreDuplicates: true })
  if (error) throw error
}

export async function updateInvitationEvents(invitationId, addPairs = [], removePairs = []) {
  if (removePairs.length > 0) {
    for (const p of removePairs) {
      const { error } = await supabase
        .from('invitation_member_events')
        .delete()
        .eq('invitation_id', invitationId)
        .eq('invitee_id', p.invitee_id)
        .eq('event_id', p.event_id)
        .eq('rsvp_status', 'Pending')
      if (error) throw error
    }
  }

  if (addPairs.length > 0) {
    const rows = addPairs.map((p) => ({
      invitation_id: invitationId,
      invitee_id: p.invitee_id,
      event_id: p.event_id,
    }))
    const { error } = await supabase
      .from('invitation_member_events')
      .upsert(rows, { onConflict: 'invitation_id, invitee_id, event_id', ignoreDuplicates: true })
    if (error) throw error
  }
}

export async function updateInvitationMessage(invitationId, message) {
  const { data: invitation, error } = await supabase
    .from('invitations')
    .update({ generated_message: message })
    .eq('id', invitationId)
    .select()
    .single()
    
  if (error) throw error
  return invitation
}

export async function getInvitationsByUser(userId) {
  const { data: invitations, error } = await supabase
    .from('invitations')
    .select(`
      *,
      families (surname, hof_its),
      family_members (full_name, mobile),
      invitation_member_events ( rsvp_status, invitees (id, member_id, full_name, mobile), events (id, event_name) )
    `)
    .eq('bride_groom_user_id', userId)
    .order('created_at', { ascending: false })
    
  if (error) return []

  // Collect member_ids to check for any global responses across all invitations
  const memberIds = new Set()
  invitations.forEach(inv => {
    (inv.invitation_member_events || []).forEach(ime => {
      if (ime.invitees?.member_id) {
        memberIds.add(ime.invitees.member_id)
      }
    })
  })

  // Global Sync: if an invitee already responded under another invitation link for this event, resolve it
  const globalStatusMap = {}
  if (memberIds.size > 0) {
    const globalResponses = await fetchInChunks(Array.from(memberIds), 40, async (chunk) => {
      const { data } = await supabase
        .from('invitation_member_events')
        .select('event_id, rsvp_status, invitees!inner(member_id)')
        .in('invitees.member_id', chunk)
        .neq('rsvp_status', 'Pending')
      return data || []
    })

    if (globalResponses.length > 0) {
      globalResponses.forEach(r => {
        if (r.invitees?.member_id && r.rsvp_status) {
          globalStatusMap[`${r.invitees.member_id}_${r.event_id}`] = r.rsvp_status
        }
      })
    }
  }
  
  return invitations.map(inv => {
    // Reconcile pending statuses with any global confirmed/attending/declined response
    const resolvedMemberEvents = (inv.invitation_member_events || []).map(ime => {
      const memberId = ime.invitees?.member_id
      const eventId = ime.events?.id
      let status = ime.rsvp_status || 'Pending'
      if (status === 'Pending' && memberId && eventId) {
        const globalStatus = globalStatusMap[`${memberId}_${eventId}`]
        if (globalStatus) {
          status = globalStatus
        }
      }
      return {
        ...ime,
        rsvp_status: status
      }
    })

    const uniqueInvitees = Array.from(new Map(resolvedMemberEvents.map(ime => [ime.invitees?.id, ime.invitees])).values())
    const uniqueEvents = Array.from(new Map(resolvedMemberEvents.map(ime => [ime.events?.id, ime.events])).values())

    return {
      ...inv,
      surname: inv.families?.surname,
      hof_its: inv.families?.hof_its,
      recipient_name: Array.isArray(inv.family_members) ? inv.family_members[0]?.full_name : inv.family_members?.full_name,
      recipient_mobile: Array.isArray(inv.family_members) ? inv.family_members[0]?.mobile : inv.family_members?.mobile,
      invitee_ids: uniqueInvitees.map(i => i?.id).filter(Boolean),
      invitee_names: uniqueInvitees.map(i => i?.full_name).filter(Boolean).join(', '),
      event_ids: uniqueEvents.map(e => e?.id).filter(Boolean),
      event_names: uniqueEvents.map(e => e?.event_name).filter(Boolean).join(', '),
      member_events: resolvedMemberEvents,
    }
  })
}

export async function getAllInvitations() {
  let invitations = []
  let from = 0
  const step = 1000

  while (true) {
    const { data, error } = await supabase
      .from('invitations')
      .select(`
        *,
        users (display_name, username),
        families (surname, hof_its),
        family_members (full_name, mobile),
        invitation_member_events ( rsvp_status, invitees (id, member_id, full_name, mobile, gender), events (id, event_name) )
      `)
      .range(from, from + step - 1)
      .order('created_at', { ascending: false })

    if (error || !data || data.length === 0) break
    invitations = invitations.concat(data)
    if (data.length < step) break
    from += step
  }

  const memberIds = new Set()
  invitations.forEach(inv => {
    (inv.invitation_member_events || []).forEach(ime => {
      if (ime.invitees?.member_id) {
        memberIds.add(ime.invitees.member_id)
      }
    })
  })

  const globalStatusMap = {}
  if (memberIds.size > 0) {
    const globalResponses = await fetchInChunks(Array.from(memberIds), 40, async (chunk) => {
      const { data } = await supabase
        .from('invitation_member_events')
        .select('event_id, rsvp_status, invitees!inner(member_id)')
        .in('invitees.member_id', chunk)
        .neq('rsvp_status', 'Pending')
      return data || []
    })

    if (globalResponses.length > 0) {
      globalResponses.forEach(r => {
        if (r.invitees?.member_id && r.rsvp_status) {
          globalStatusMap[`${r.invitees.member_id}_${r.event_id}`] = r.rsvp_status
        }
      })
    }
  }
  
  return invitations.map(inv => {
    const resolvedMemberEvents = (inv.invitation_member_events || []).map(ime => {
      const memberId = ime.invitees?.member_id
      const eventId = ime.events?.id
      let status = ime.rsvp_status || 'Pending'
      if (status === 'Pending' && memberId && eventId) {
        const globalStatus = globalStatusMap[`${memberId}_${eventId}`]
        if (globalStatus) {
          status = globalStatus
        }
      }
      return {
        ...ime,
        rsvp_status: status
      }
    })

    const uniqueInvitees = Array.from(new Map(resolvedMemberEvents.map(ime => [ime.invitees?.id, ime.invitees])).values())
    const uniqueEvents = Array.from(new Map(resolvedMemberEvents.map(ime => [ime.events?.id, ime.events])).values())

    return {
      ...inv,
      invited_by: inv.users?.display_name || inv.users?.username || 'Unknown',
      surname: inv.families?.surname,
      hof_its: inv.families?.hof_its,
      recipient_name: inv.family_members?.full_name,
      recipient_mobile: inv.family_members?.mobile,
      invitees: uniqueInvitees.filter(Boolean),
      invitee_ids: uniqueInvitees.map(i => i?.id).filter(Boolean),
      invitee_names: uniqueInvitees.map(i => i?.full_name).filter(Boolean).join(', '),
      event_ids: uniqueEvents.map(e => e?.id).filter(Boolean),
      event_names: uniqueEvents.map(e => e?.event_name).filter(Boolean).join(', '),
      member_events: resolvedMemberEvents,
    }
  })
}

export async function getAllInvitees() {
  let all = []
  let from = 0
  const step = 1000

  while (true) {
    const { data, error } = await supabase
      .from('invitees')
      .select('id, full_name, surname, relationship, hof_its, member_its, mobile, invitation_status, created_at, family_id, bride_groom_user_id, users(display_name, username, role)')
      .range(from, from + step - 1)
      .order('created_at', { ascending: false })

    if (error || !data || data.length === 0) break
    all = all.concat(data)
    if (data.length < step) break
    from += step
  }
  return all
}

export async function getBridesAndGrooms() {
  const [{ data: users, error }, { data: invitees }, { data: invEvents }] = await Promise.all([
    supabase
      .from('users')
      .select('id, username, display_name, role, extra_thaals, total_amount_due, amount_collected, payment_method, payment_date, installments')
      .in('role', ['bride', 'groom'])
      .order('display_name', { ascending: true }),
    (async () => {
      let allInv = []
      let from = 0
      const step = 1000
      while (true) {
        const { data, error } = await supabase
          .from('invitees')
          .select('id, bride_groom_user_id')
          .range(from, from + step - 1)
        if (error || !data || data.length === 0) break
        allInv = allInv.concat(data)
        if (data.length < step) break
        from += step
      }
      return { data: allInv }
    })(),
    (async () => {
      let allRows = []
      let from = 0
      const step = 1000
      while (true) {
        const { data, error } = await supabase
          .from('invitation_member_events')
          .select('rsvp_status, invitations!inner(bride_groom_user_id)')
          .range(from, from + step - 1)
        if (error || !data || data.length === 0) break
        allRows = allRows.concat(data)
        if (data.length < step) break
        from += step
      }
      return { data: allRows }
    })()
  ])
  
  if (error) return []

  const countsMap = {}
  if (invitees) {
    invitees.forEach(inv => {
      if (inv.bride_groom_user_id) {
        countsMap[inv.bride_groom_user_id] = (countsMap[inv.bride_groom_user_id] || 0) + 1
      }
    })
  }

  const seatsMap = {}
  if (invEvents) {
    invEvents.forEach(row => {
      const uid = row.invitations?.bride_groom_user_id
      if (uid && row.rsvp_status !== 'Declined' && row.rsvp_status !== 'Not Attending') {
        seatsMap[uid] = (seatsMap[uid] || 0) + 1
      }
    })
  }

  return users.map(u => ({
    ...u,
    current_invitees_count: countsMap[u.id] || 0,
    seats_consumed: seatsMap[u.id] || 0
  }))
}

// --------------------------- Master Data (Families & Events) -------------------------------------------

export async function getEventGuestData() {
  // Fetch all invitees joined with the user who invited them and their events (paginated)
  let invitees = []
  let from = 0
  const step = 1000

  while (true) {
    const { data, error } = await supabase
      .from('invitees')
      .select('*, users (display_name, username), invitation_member_events(event_id)')
      .range(from, from + step - 1)

    if (error || !data || data.length === 0) break
    invitees = invitees.concat(data)
    if (data.length < step) break
    from += step
  }

  // We want to group everything by event_id, then by member_id
  const eventMap = new Map() // event_id -> map(member_id -> array of invitee records)

  for (const inv of invitees) {
    if (!inv.invitation_member_events || inv.invitation_member_events.length === 0) {
      continue // Skip members who haven't actually been invited to an event yet
    }
    
    const eventIds = inv.invitation_member_events.map(e => e.event_id)
    for (const eid of eventIds) {
      if (!eventMap.has(eid)) eventMap.set(eid, new Map())
      const memberMap = eventMap.get(eid)
      
      if (!memberMap.has(inv.member_id)) {
        memberMap.set(inv.member_id, [])
      }
      memberMap.get(inv.member_id).push(inv)
    }
  }

  const result = {}

  for (const [eventId, memberMap] of eventMap.entries()) {
    const actualGuests = []
    const totalGuests = []
    const duplicateGuests = []

    for (const [member_id, group] of memberMap.entries()) {
      const member = group[0]
      const invitedByList = group.map(g => ({
        name: g.users?.display_name || g.users?.username || 'Unknown',
        invitee_id: g.id
      }))

      const guestData = {
        member_id: member.member_id,
        member_its: member.member_its,
        full_name: member.full_name,
        surname: member.surname,
        invitedByList: invitedByList
      }

      actualGuests.push(guestData)

      group.forEach(g => {
        totalGuests.push({
          member_id: member.member_id,
          member_its: member.member_its,
          full_name: member.full_name,
          surname: member.surname,
          invitedByList: [{
            name: g.users?.display_name || g.users?.username || 'Unknown',
            invitee_id: g.id
          }]
        })
      })

      if (group.length > 1) {
        duplicateGuests.push(guestData)
      }
    }

    // Sort by ITS number
    const sortByIts = (a, b) => (a.member_its || '').localeCompare(b.member_its || '')
    actualGuests.sort(sortByIts)
    totalGuests.sort(sortByIts)
    duplicateGuests.sort(sortByIts)

    result[eventId] = {
      totalActual: actualGuests.length,
      totalTotal: totalGuests.length,
      totalDuplicates: duplicateGuests.length,
      actualGuests,
      totalGuests,
      duplicateGuests
    }
  }

  return result
}

export async function getUserStats(userId, preloadedInvitations = null) {
  const inviteesPromise = getInviteesByUser(userId)
  const invitationsPromise = preloadedInvitations ? Promise.resolve(preloadedInvitations) : getInvitationsByUser(userId)
  const userRecPromise = supabase.from('users').select('extra_thaals').eq('id', userId).single()

  const [invitees, invitations, { data: userRec }] = await Promise.all([
    inviteesPromise,
    invitationsPromise,
    userRecPromise
  ])
  
  const families = new Set(invitees.map((i) => i.family_id))
  
  // Calculate RSVPs directly from invitations already fetched
  const userInvs = invitations || []
  const validInvIds = userInvs.map(i => i.id)
  const trackedInvIds = userInvs.filter(i => ['Sent', 'WhatsApp Opened', 'RSVP Sent', 'RSVPed'].includes(i.status)).map(i => i.id)
  const phase4InvIds = new Set(userInvs.filter(i => ['RSVP Sent', 'RSVPed'].includes(i.status)).map(i => i.id))

  // Extract member_events directly from pre-resolved invitations to avoid redundant network round-trips!
  let rsvps = []
  userInvs.forEach(inv => {
    (inv.member_events || []).forEach(ime => {
      rsvps.push({
        invitee_id: ime.invitees?.id,
        event_id: ime.events?.id,
        rsvp_status: ime.rsvp_status,
        invitation_id: inv.id,
        invitees: ime.invitees
      })
    })
  })

  const seatsPerEvent = {}
  const personRsvps = new Map()
  const eventStatsMap = {} // event_id -> { confirmed: 0, declined: 0, pendingConfirmations: 0, attending: 0, notAttending: 0, pendingRsvps: 0 }

  if (rsvps) {
    rsvps.forEach(r => {
      let currentStatus = r.rsvp_status || 'Pending'

      // Track seats per event for ALL invitations (excluding declined/not attending)
      if (r.event_id) {
        if (currentStatus !== 'Not Attending' && currentStatus !== 'Declined') {
          seatsPerEvent[r.event_id] = (seatsPerEvent[r.event_id] || 0) + 1
        }
        
        if (!eventStatsMap[r.event_id]) {
          eventStatsMap[r.event_id] = {
            confirmed: 0,
            declined: 0,
            pendingConfirmations: 0,
            attending: 0,
            notAttending: 0,
            pendingRsvps: 0
          }
        }
      }

      // ONLY track stats for invitations that have been sent
      if (trackedInvIds.includes(r.invitation_id)) {
        if (!personRsvps.has(r.invitee_id)) {
          personRsvps.set(r.invitee_id, { attending: 0, pending: 0, notAttending: 0, confirmed: 0, declined: 0, hasPhase4Inv: false })
        }
        const s = personRsvps.get(r.invitee_id)
        const isPhase4 = phase4InvIds.has(r.invitation_id)
        if (isPhase4) s.hasPhase4Inv = true
        
        const evStats = r.event_id ? eventStatsMap[r.event_id] : null

        if (currentStatus === 'Attending') {
          if (isPhase4) {
            s.attending++
            if (evStats) { evStats.attending++; evStats.confirmed++ }
          } else {
            s.confirmed++
            if (evStats) evStats.confirmed++
          }
        } else if (currentStatus === 'Not Attending') {
          if (isPhase4) {
            s.notAttending++
            if (evStats) evStats.notAttending++
          } else {
            s.declined++
            if (evStats) evStats.declined++
          }
        } else if (currentStatus === 'Confirmed') {
          s.confirmed++
          if (evStats) evStats.confirmed++
        } else if (currentStatus === 'Declined') {
          s.declined++
          if (evStats) evStats.declined++
        } else {
          s.pending++
          if (evStats) {
            if (isPhase4) evStats.pendingRsvps++
            else evStats.pendingConfirmations++
          }
        }
      }
    })
  }

  let confirmed = 0, declined = 0, pendingConfirmations = 0
  let attending = 0, notAttending = 0, pendingRsvps = 0
  
  personRsvps.forEach(s => {
    // Phase 4 RSVPs
    let inPhase4 = false
    if (s.hasPhase4Inv) {
      inPhase4 = true
      if (s.attending > 0) attending++
      else if (s.notAttending > 0) notAttending++
      else pendingRsvps++
    } else {
      // Catch edge cases where they have attending/notAttending without the flag
      if (s.attending > 0) {
        attending++
        inPhase4 = true
      } else if (s.notAttending > 0) {
        notAttending++
        inPhase4 = true
      }
    }

    // Phase 3 Confirmations
    // A person counts as "Confirmed" if they are currently confirmed OR if they advanced to Phase 4
    if (s.confirmed > 0 || inPhase4) {
      confirmed++
    }
    // Declined in Phase 3
    else if (s.declined > 0) {
      declined++
    }
    // Pending in Phase 3
    else if (s.pending > 0) {
      pendingConfirmations++
    }
  })

  return {
    totalInvitees: invitees.length,
    totalFamilies: families.size,
    drafts: invitations.filter((i) => i.status === 'Draft').length,
    ready: invitations.filter((i) => i.status === 'Ready' || i.status === 'WhatsApp Opened').length,
    sent: invitations.filter((i) => i.status === 'Sent' || i.status === 'RSVP Sent').length,
    attending,
    notAttending,
    pendingRsvps,
    confirmed: confirmed + attending + notAttending, // If they reached phase 3, they were confirmed in phase 2
    declined,
    pendingConfirmations,
    totalSeatsConsumed: rsvps.filter(r => r.rsvp_status !== 'Not Attending' && r.rsvp_status !== 'Declined').length,
    seatsPerEvent,
    eventStats: eventStatsMap,
    extra_thaals: userRec?.extra_thaals || 0
  }
}

export function summarizeSentConfirmationMembers(invitations = []) {
  const sentStatuses = ['Sent', 'WhatsApp Opened', 'RSVP Sent', 'RSVPed']
  const byPerson = new Map()

  invitations.forEach((inv) => {
    if (!sentStatuses.includes(inv.status)) return

    ;(inv.member_events || []).forEach((me) => {
      const invitee = me.invitees
      if (!invitee?.id) return
      const personKey = invitee.id

      if (!byPerson.has(personKey)) {
        byPerson.set(personKey, {
          key: personKey,
          inviteeId: invitee.id,
          memberId: invitee.member_id || null,
          fullName: invitee.full_name || 'Guest',
          mobile: invitee.mobile || '',
          surname: inv.surname || '',
          invitedByList: [],
          recipientName: inv.recipient_name || '',
          recipientMobile: inv.recipient_mobile || '',
          createdAt: inv.sent_at || inv.created_at,
          eventsMap: new Map(),
          confirmedCount: 0,
          declinedCount: 0,
          pendingCount: 0,
        })
      }

      const row = byPerson.get(personKey)
      if (!row.mobile && invitee.mobile) row.mobile = invitee.mobile
      if (inv.invited_by && !row.invitedByList.includes(inv.invited_by)) {
        row.invitedByList.push(inv.invited_by)
      }

      const evName = me.events?.event_name || 'Event'
      const evKey = me.events?.id || evName
      const st = me.rsvp_status || 'Pending'
      const prevSt = row.eventsMap.get(evKey)?.status
      if (!prevSt || prevSt === 'Pending' || prevSt === 'Sent') {
        row.eventsMap.set(evKey, { name: evName, status: st })
      }

      if (st === 'Attending' || st === 'Confirmed') row.confirmedCount++
      else if (st === 'Not Attending' || st === 'Declined') row.declinedCount++
      else row.pendingCount++
    })
  })

  const members = []
  byPerson.forEach((row) => {
    let status = 'Pending'
    if (row.confirmedCount > 0) status = 'Confirmed'
    else if (row.pendingCount > 0) status = 'Pending'
    else if (row.declinedCount > 0) status = 'Declined'

    members.push({
      key: row.key,
      inviteeId: row.inviteeId,
      memberId: row.memberId,
      fullName: row.fullName,
      mobile: row.mobile,
      surname: row.surname,
      invitedBy: row.invitedByList.join(', '),
      recipientName: row.recipientName,
      recipientMobile: row.recipientMobile,
      createdAt: row.createdAt,
      events: Array.from(row.eventsMap.values()),
      confirmedCount: row.confirmedCount,
      declinedCount: row.declinedCount,
      pendingCount: row.pendingCount,
      status,
    })
  })

  return members
}

export async function getAdminStats(preloadedInvitations = null, preloadedInvitees = null) {
  const { count: bridesCount } = await supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'bride')
  const { count: groomsCount } = await supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'groom')
  const { count: familiesCount } = await supabase.from('families').select('*', { count: 'exact', head: true })
  
  // Get all invitees to calculate family counts
  const { count: exactInviteesCount } = await supabase.from('invitees').select('*', { count: 'exact', head: true })
  const allInvitees = preloadedInvitees || await getAllInvitees()
  const inviteesCount = exactInviteesCount !== null && exactInviteesCount !== undefined ? exactInviteesCount : (allInvitees ? allInvitees.length : 0)
  const familyIds = new Set((allInvitees || []).map((i) => i.family_id))
  
  const invitations = preloadedInvitations || await getAllInvitations()
  const membersSummary = summarizeSentConfirmationMembers(invitations)

  const attending = membersSummary.filter((m) => m.status === 'Confirmed').length
  const notAttending = membersSummary.filter((m) => m.status === 'Declined').length
  const pendingRsvps = membersSummary.filter((m) => m.status === 'Pending').length
  
  return {
    totalBrides: bridesCount || 0,
    totalGrooms: groomsCount || 0,
    totalFamilies: familiesCount || 0,
    totalFamiliesInvited: familyIds.size,
    totalInvitees: inviteesCount || 0,
    totalInvitations: invitations.length,
    sentInvitations: invitations.filter((i) => i.status === 'Sent' || i.status === 'RSVP Sent').length,
    pendingInvitations: invitations.filter((i) => i.status !== 'Sent' && i.status !== 'RSVP Sent').length,
    attending,
    notAttending,
    pendingRsvps,
  }
}

export async function getTncRsvpData() {
  // Fetch relevant invitations first to avoid PostgREST inner join ambiguity
  const { data: invs, error: invsErr } = await supabase
    .from('invitations')
    .select('id, status, users (display_name)')
    .in('status', ['Sent', 'WhatsApp Opened', 'RSVP Sent', 'RSVPed'])
    
  if (invsErr || !invs || invs.length === 0) {
    if (invsErr) console.error('Error fetching TNC RSVPs (invitations):', invsErr)
    return []
  }

  const validInvIds = invs.map(i => i.id)
  const invMap = Object.fromEntries(invs.map(i => [i.id, i]))

  const data = await fetchInChunks(validInvIds, 40, async (chunk) => {
    const { data: rows, error } = await supabase
      .from('invitation_member_events')
      .select(`
        invitation_id,
        rsvp_status,
        events (event_name),
        invitees (
          id,
          member_id,
          full_name,
          surname,
          mobile,
          relationship,
          gender
        )
      `)
      .in('invitation_id', chunk)

    if (error) {
      console.error('Error fetching TNC RSVP Data (junctions):', error)
      return []
    }
    return rows || []
  })

  return data.map(row => ({
    rsvp_status: row.rsvp_status || 'Pending',
    event_name: row.events?.event_name,
    invitee_id: row.invitees?.id,
    member_id: row.invitees?.member_id,
    full_name: row.invitees?.full_name,
    surname: row.invitees?.surname,
    mobile: row.invitees?.mobile,
    relationship: row.invitees?.relationship,
    gender: row.invitees?.gender,
    invited_by: invMap[row.invitation_id]?.users?.display_name
  }))
}

export async function resetUserData(userId) {
  // Due to cascade deletes on invitation_members, deleting invitations and invitees is sufficient
  const { error: invErr } = await supabase.from('invitations').delete().eq('bride_groom_user_id', userId)
  if (invErr) throw invErr
  
  const { error: reqErr } = await supabase.from('invitees').delete().eq('bride_groom_user_id', userId)
  if (reqErr) throw reqErr
}

export async function resetUserPhaseData(userId, phase) {
  if (phase === 1) {
    // Phase 1: Reset Invitees (Delete all invitees and their invitations)
    const { error: invErr } = await supabase.from('invitations').delete().eq('bride_groom_user_id', userId)
    if (invErr) throw invErr
    const { error: reqErr } = await supabase.from('invitees').delete().eq('bride_groom_user_id', userId)
    if (reqErr) throw reqErr
  } else if (phase === 2) {
    // Phase 2: Reset Invitations (Delete invitations only, keep invitees)
    const { error: invErr } = await supabase.from('invitations').delete().eq('bride_groom_user_id', userId)
    if (invErr) throw invErr
    
    // Also reset invitation_status on invitees
    const { error: updateErr } = await supabase.from('invitees').update({ invitation_status: 'Not Invited' }).eq('bride_groom_user_id', userId)
    if (updateErr) throw updateErr
  } else if (phase === 3) {
    // Phase 3: Reset RSVPs (Keep invitations, just set all RSVP status to Pending)
    const { data: invs } = await supabase.from('invitations').select('id, status').eq('bride_groom_user_id', userId)
    if (invs && invs.length > 0) {
      const invIds = invs.map(i => i.id)
      
      // Reset all RSVP statuses to Pending
      const { error: rsvpErr } = await supabase.from('invitation_member_events')
        .update({ rsvp_status: 'Pending' })
        .in('invitation_id', invIds)
      if (rsvpErr) throw rsvpErr
        
      // Revert any invitations that were "RSVP Sent" back to "Sent"
      const rsvpSentIds = invs.filter(i => i.status === 'RSVP Sent').map(i => i.id)
      if (rsvpSentIds.length > 0) {
        const { error: revertErr } = await supabase.from('invitations')
          .update({ status: 'Sent' })
          .in('id', rsvpSentIds)
        if (revertErr) throw revertErr
      }
    }
  }
}

export async function deleteFamily(familyId) {
  // 1. Delete invitation_member_events and invitations for this family
  const { data: invs } = await supabase
    .from('invitations')
    .select('id')
    .eq('family_id', familyId)
  const invIds = (invs || []).map((i) => i.id)
  if (invIds.length > 0) {
    await supabase.from('invitation_member_events').delete().in('invitation_id', invIds)
    await supabase.from('invitations').delete().in('id', invIds)
  }

  // 2. Delete invitees (and any remaining invitation_member_events) for this family's members
  const { data: members } = await supabase
    .from('family_members')
    .select('id')
    .eq('family_id', familyId)
  const memberIds = (members || []).map((m) => m.id)
  if (memberIds.length > 0) {
    const { data: invitees } = await supabase
      .from('invitees')
      .select('id')
      .in('member_id', memberIds)
    const inviteeIds = (invitees || []).map((inv) => inv.id)
    if (inviteeIds.length > 0) {
      await supabase.from('invitation_member_events').delete().in('invitee_id', inviteeIds)
      await supabase.from('invitees').delete().in('id', inviteeIds)
    }
    await supabase.from('family_members').delete().in('id', memberIds)
  }

  // 3. Delete the family itself
  const { error } = await supabase.from('families').delete().eq('id', familyId)
  if (error) throw error
}

export async function deleteAllFamilies() {
  const { error } = await supabase.from('families').delete().neq('id', '00000000-0000-0000-0000-000000000000') // Deletes all rows safely
  if (error) throw error
}

export async function getAllUsersSafe() {
  const { data: users, error } = await supabase
    .from('users')
    .select('id, username, display_name, role, can_add_invitees, can_send_invitations, can_send_rsvps, created_at')
    .order('username', { ascending: true })
  if (error) return []
  return users
}

// --------------------------- Global Settings ---------------------------------

export async function getGlobalRsvpStatus() {
  const { data } = await supabase.from('users').select('can_send_rsvps').eq('role', 'admin').maybeSingle()
  // Default to open if no admin found or not set
  return data ? data.can_send_rsvps !== false : true
}

export async function getGlobalPhaseVisibility() {
  const { data } = await supabase.from('users').select('phase_1_visible, phase_2_visible, phase_3_visible').eq('role', 'admin').maybeSingle()
  if (!data) return { phase_1_visible: true, phase_2_visible: true, phase_3_visible: true }
  return {
    phase_1_visible: data.phase_1_visible !== false,
    phase_2_visible: data.phase_2_visible !== false,
    phase_3_visible: data.phase_3_visible !== false,
  }
}

export async function setGlobalPhaseVisibility(updates) {
  const { error } = await supabase.from('users').update(updates).eq('role', 'admin')
  if (error) throw error
}

// --------------------------- Public RSVP -------------------------------------

export async function getPublicInvitationDetails(invitationId) {
  // Fetch invitation, family details, and invited members safely for public view
  const { data: inv, error } = await supabase
    .from('invitations')
    .select(`
      id,
      status,
      families (surname, hof_its),
      users (username, role, display_name),
      invitation_member_events (
        rsvp_status,
        events (id, event_name),
        invitees (
          id,
          member_id,
          full_name
        )
      )
    `)
    .eq('id', invitationId)
    .single()
    
  if (error || !inv) {
    console.error("Error fetching public invitation:", error)
    return { error: 'Invitation not found.' }
  }

  // Group events by invitee
  const uniqueInviteesMap = new Map()
  
  if (inv.invitation_member_events) {
    inv.invitation_member_events.forEach(im => {
      if (im.invitees && im.invitees.id && im.events) {
        if (!uniqueInviteesMap.has(im.invitees.id)) {
          uniqueInviteesMap.set(im.invitees.id, {
            id: im.invitees.id,
            member_id: im.invitees.member_id,
            full_name: im.invitees.full_name,
            events: []
          })
        }
        uniqueInviteesMap.get(im.invitees.id).events.push({
          junction_id: `${im.invitees.id}_${im.events.id}`,
          invitee_id: im.invitees.id,
          event_id: im.events.id,
          event_name: im.events.event_name,
          rsvp_status: im.rsvp_status || 'Pending'
        })
      }
    })
  }

  // --- NEW: Global Sync Check ---
  // If this person already responded on ANOTHER invitation link, we want to reflect it here
  const memberIds = Array.from(uniqueInviteesMap.values()).map(inv => inv.member_id).filter(Boolean)
  if (memberIds.length > 0) {
    const { data: globalResponses } = await supabase
      .from('invitation_member_events')
      .select('event_id, rsvp_status, invitees!inner(member_id)')
      .in('invitees.member_id', memberIds)
      .neq('rsvp_status', 'Pending')

    if (globalResponses && globalResponses.length > 0) {
      const globalStatusMap = {}
      globalResponses.forEach(r => {
        globalStatusMap[`${r.invitees.member_id}_${r.event_id}`] = r.rsvp_status
      })

      // Update the local map with the global status if it exists
      uniqueInviteesMap.forEach(invitee => {
        if (!invitee.member_id) return
        invitee.events.forEach(ev => {
          const globalStatus = globalStatusMap[`${invitee.member_id}_${ev.event_id}`]
          if (globalStatus && ev.rsvp_status === 'Pending') {
            ev.rsvp_status = globalStatus
          }
        })
      })
    }
  }

  return {
    invitation: {
      id: inv.id,
      status: inv.status,
      surname: inv.families?.surname,
      invited_by: inv.users?.display_name,
      invited_by_username: inv.users?.username,
      invited_by_role: inv.users?.role
    },
    invitees: Array.from(uniqueInviteesMap.values())
  }
}

export async function submitRsvp(invitationId, rsvpData, isConfirmation = false) {
  // rsvpData is an array of objects: { junctionId: "inviteeId_eventId", status: 'Attending' | 'Not Attending' }
  try {
    const updatedInvitationIds = new Set([invitationId])

    for (const rsvp of rsvpData) {
      if (!rsvp.junctionId) continue;
      const [inviteeId, eventId] = rsvp.junctionId.split('_')
      if (!inviteeId || !eventId) continue;
      
      // Look up the member_id for this invitee
      const { data: invitee, error: inviteeErr } = await supabase
        .from('invitees')
        .select('member_id')
        .eq('id', inviteeId)
        .single()
        
      if (inviteeErr) return { error: inviteeErr.message }
      if (!invitee || !invitee.member_id) continue;
      
      // Look up all invitees that share this member_id
      const { data: siblingInvitees, error: sibErr } = await supabase
        .from('invitees')
        .select('id')
        .eq('member_id', invitee.member_id)
        
      if (sibErr) return { error: sibErr.message }
      if (!siblingInvitees) continue;
      
      const siblingIds = siblingInvitees.map(s => s.id)
      
      // Update across all sibling invitees
      const { data, error: updateErr } = await supabase
        .from('invitation_member_events')
        .update({ rsvp_status: rsvp.status })
        .in('invitee_id', siblingIds)
        .eq('event_id', eventId)
        .select('invitation_id')
        
      if (updateErr) return { error: updateErr.message }
      if (data) {
        data.forEach(row => updatedInvitationIds.add(row.invitation_id))
      }
    }
    
    // Update all affected invitations status to RSVPed so they know they responded
    if (updatedInvitationIds.size > 0 && !isConfirmation) {
      const { error: invError } = await supabase
        .from('invitations')
        .update({ status: 'RSVPed' })
        .in('id', Array.from(updatedInvitationIds))
      if (invError) return { error: invError.message }
    }
      
    return { success: true }
  } catch (error) {
    return { error: error.message }
  }
}

