import { useEffect, useState } from 'react'
import DashboardLayout from '../components/DashboardLayout'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import EmptyState from '../components/ui/EmptyState'
import { Field, Input, Checkbox } from '../components/ui/Field'
import { Spinner } from '../components/ui/Spinner'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { searchFamiliesByName, getFamilyWithMembersById, createManualFamily, updateManualFamily, checkExistingMembersByIts, saveInvitees, getFamiliesWithInviteesForUser, removeInvitee, getGlobalPhaseVisibility } from '../lib/db'
import Modal from '../components/ui/Modal'
import { pickContactNumber, isContactPickerSupported, isValidPhone } from '../lib/contactPicker'

const NAV = [
  { path: '/dashboard', label: 'Dashboard', icon: '⌂' },
  { path: '/dashboard/add-invitee', label: 'Add Invitee', icon: '＋' },
  { path: '/dashboard/send-invitation', label: 'Send Invitation', icon: '✎' },
  { path: '/dashboard/send-confirmation', label: 'Confirmations', icon: '✓' },
]

const emptyManualMember = () => ({
  key: Math.random().toString(36).slice(2),
  full_name: '',
  mobile: '',
  member_its: '',
})

export default function AddInviteePage() {
  const { user } = useAuth()
  const { showToast } = useToast()

  const [searchQuery, setSearchQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [families, setFamilies] = useState([])
  const [selectedFamily, setSelectedFamily] = useState(null)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [memberMobiles, setMemberMobiles] = useState({})
  const [memberInternational, setMemberInternational] = useState({})
  const [saving, setSaving] = useState(false)

  const [showManualForm, setShowManualForm] = useState(false)
  const [phaseVisibility, setPhaseVisibility] = useState(() => {
    const cached = sessionStorage.getItem('phase_visibility')
    return cached ? JSON.parse(cached) : { phase_1_visible: true, phase_2_visible: true, phase_3_visible: true }
  })
  const [lockedModal, setLockedModal] = useState({ open: false, title: '', message: '' })
  const [editingFamilyId, setEditingFamilyId] = useState(null)
  const [manualSurname, setManualSurname] = useState('')
  const [manualHofIts, setManualHofIts] = useState('')
  const [manualMembers, setManualMembers] = useState([emptyManualMember()])
  const [manualError, setManualError] = useState('')

  const [myFamilies, setMyFamilies] = useState([])
  const [loadingList, setLoadingList] = useState(true)

  const refreshList = async () => {
    setLoadingList(true)
    const [list, pv] = await Promise.all([
      getFamiliesWithInviteesForUser(user.id),
      getGlobalPhaseVisibility()
    ])
    setMyFamilies(list)
    setPhaseVisibility(pv)
    sessionStorage.setItem('phase_visibility', JSON.stringify(pv))
    setLoadingList(false)
  }

  useEffect(() => { refreshList() }, []) // eslint-disable-line

  const totalInvitees = myFamilies.reduce((sum, f) => sum + (f.members?.length || 0), 0)
  const extraThaals = user.extra_thaals || 0

  const resetSearch = () => {
    setFamilies([])
    setSelectedFamily(null)
    setSearched(false)
    setSelectedIds(new Set())
    setMemberMobiles({})
    setShowManualForm(false)
    setEditingFamilyId(null)
    setManualHofIts('')
  }

  const handleSearch = async (eOrQuery) => {
    let q = searchQuery
    if (typeof eOrQuery === 'string') {
      q = eOrQuery
      setSearchQuery(eOrQuery)
    } else {
      eOrQuery?.preventDefault()
    }

    if (user.can_add_invitees === false) {
      setLockedModal({
        open: true,
        title: 'Action Locked',
        message: 'You cannot add new invitees. Kindly contact your TNC admin for assistance.'
      })
      return
    }

    if (!q.trim()) return
    setSearching(true)
    setSearched(false)
    const result = await searchFamiliesByName(q.trim())
    setSearching(false)
    setSearched(true)
    setFamilies(result)
    setManualHofIts('')
    setShowManualForm(false)
    setEditingFamilyId(null)
    
    setSelectedFamily(null)
  }

  const handleSelectFamily = (fam) => {
    setSelectedFamily(fam)
    const already = myFamilies.find((f) => f.family_id === fam.id)
    const preselected = new Set(
      (already?.members || [])
        .filter(m => m.age === null || m.age === undefined || Number(m.age) > 5)
        .map((m) => m.member_id)
    )
    setSelectedIds(preselected)

    const mobiles = {}
    fam.members.forEach(m => {
      const alreadyInvited = already?.members?.find(am => am.member_id === m.id)
      mobiles[m.id] = alreadyInvited?.mobile || ''
    })
    setMemberMobiles(mobiles)
  }

  const handleEditMyFamily = async (familyId) => {
    setSearching(true)
    setSearched(true)
    setShowManualForm(false)
    setEditingFamilyId(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    
    const fam = await getFamilyWithMembersById(familyId)
    setSearching(false)
    if (fam) {
      setSearchQuery(fam.surname)
      handleSelectFamily(fam)
    } else {
      showToast('Could not load family details.', 'error')
    }
  }

  const toggleMember = (memberId) => {
    const mem = selectedFamily?.members?.find((m) => m.id === memberId)
    if (mem && mem.age !== null && mem.age !== undefined && Number(mem.age) <= 5) {
      return
    }
    setSelectedIds((prev) => {
      const next = new Set(prev)
      next.has(memberId) ? next.delete(memberId) : next.add(memberId)
      return next
    })
  }

  const handleSaveSelected = async () => {
    const selectedMembers = selectedFamily.members
      .filter((m) => selectedIds.has(m.id))
      .map(m => ({ ...m, mobile: memberMobiles[m.id] || '' }))



    if (selectedMembers.length > 0 && !selectedMembers.some(m => m.mobile.trim())) {
      showToast('Please enter a mobile number for at least one selected member.', 'error')
      return
    }

    // Validate mobile numbers (10 digits for local, 7-15 digits for international)
    for (const m of selectedMembers) {
      if (m.mobile && m.mobile.trim()) {
        const isIntl = !!memberInternational[m.id]
        if (!isValidPhone(m.mobile, isIntl)) {
          showToast(isIntl ? 'Please enter a valid international mobile no. with country code (e.g. +971...)' : 'Please enter 10 digit mobile no.', 'error')
          return
        }
      }
    }

    setSaving(true)
    try {
      await saveInvitees(user.id, selectedFamily, selectedMembers)
      showToast(`${selectedMembers.length} member(s) added from the ${selectedFamily.surname} family.`)
      await refreshList()
      resetSearch()
      setSearchQuery('')
    } catch (err) {
      showToast(err.message || 'Error saving invitees', 'error')
    } finally {
      setSaving(false)
    }
  }

  const addManualRow = () => setManualMembers((rows) => [...rows, emptyManualMember()])
  const removeManualRow = (key) => setManualMembers((rows) => rows.filter((r) => r.key !== key))
  const updateManualRow = (key, field, value) =>
    setManualMembers((rows) => rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)))

  const handleEditFamily = () => {
    setEditingFamilyId(selectedFamily.id)
    setManualHofIts(selectedFamily.hof_its)
    setManualSurname(selectedFamily.surname)
    setManualMembers(selectedFamily.members.map(m => ({
      ...m,
      key: m.id || Math.random().toString(36).slice(2)
    })))
    setShowManualForm(true)
  }

  const handleManualSave = async () => {
    setManualError('')
    if (!manualHofIts.trim() || !manualSurname.trim()) {
      setManualError('HOF ITS and Family/Surname are required.')
      return
    }
    const cleanHofIts = manualHofIts.trim().replace(/\D/g, '')
    if (cleanHofIts.length !== 8) {
      setManualError('Please enter 8 digit its no.')
      return
    }
    const missingName = manualMembers.some((m) => !m.full_name.trim())
    if (missingName) {
      setManualError('Every member needs a full name.')
      return
    }
    const missingIts = manualMembers.some((m) => !(m.member_its || '').trim())
    if (missingIts) {
      setManualError('Please enter 8 digit its no.')
      return
    }
    for (const m of manualMembers) {
      const cleanMemberIts = (m.member_its || '').trim().replace(/\D/g, '')
      if (cleanMemberIts.length !== 8) {
        setManualError('Please enter 8 digit its no.')
        return
      }
    }
    const hasMobile = manualMembers.some((m) => m.mobile && m.mobile.trim())
    if (!hasMobile) {
      setManualError('Please enter a mobile number for at least one member.')
      return
    }
    for (const m of manualMembers) {
      if (m.mobile && m.mobile.trim()) {
        const isIntl = !!m.is_international
        if (!isValidPhone(m.mobile, isIntl)) {
          setManualError(isIntl ? 'Please enter a valid international mobile no. with country code (e.g. +971...)' : 'Please enter 10 digit mobile no.')
          return
        }
      }
    }

    const memberItsList = manualMembers.map((m) => (m.member_its || '').trim()).filter(Boolean)
    const seenIts = new Set()
    for (const its of memberItsList) {
      if (seenIts.has(its)) {
        setManualError(`Member ITS "${its}" is entered more than once in this form.`)
        return
      }
      seenIts.add(its)
    }

    setSaving(true)
    try {
      // Check if any member ITS already exists in the database
      const existingMembers = await checkExistingMembersByIts(memberItsList, editingFamilyId)
      if (existingMembers && existingMembers.length > 0) {
        const dup = existingMembers[0]
        const famName = dup.families?.surname ? ` (${dup.families.surname} family)` : ''
        setManualError(`Member with ITS "${dup.member_its}" already exists in the database${famName}! Please search for the family using the search bar above instead.`)
        setSaving(false)
        return
      }

      if (editingFamilyId) {
        const updatedFamily = await updateManualFamily(editingFamilyId, {
          hof_its: manualHofIts.trim(),
          surname: manualSurname.trim(),
          members: manualMembers.map(({ key, ...m }) => m),
        })
        // Save all members of the updated family to the invitee list so new additions are included.
        await saveInvitees(user.id, updatedFamily, updatedFamily.members)
        
        setFamilies([updatedFamily])
        setSelectedFamily(updatedFamily)
        setShowManualForm(false)
        setEditingFamilyId(null)
        showToast('Family details updated successfully.')
        await refreshList()
      } else {
        const newFamily = await createManualFamily({
          hof_its: manualHofIts.trim(),
          surname: manualSurname.trim(),
          members: manualMembers.map(({ key, ...m }) => m), // eslint-disable-line no-unused-vars
        })
        await saveInvitees(user.id, newFamily, newFamily.members)
        showToast(`${newFamily.members.length} manually added invitee(s) saved for the ${newFamily.surname} family.`)
        await refreshList()
        resetSearch()
        setSearchQuery('')
        setManualSurname('')
        setManualHofIts('')
        setManualMembers([emptyManualMember()])
      }
    } catch (err) {
      if (err.message?.includes('families_hof_its_key')) {
        setManualError(`A family with HOF ITS "${manualHofIts}" already exists! Please search for it using the search bar above instead of creating it manually.`)
      } else {
        setManualError(err.message || 'Error creating manual family')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async (inviteeId) => {
    await removeInvitee(user.id, inviteeId)
    showToast('Invitee removed.', 'info')
    refreshList()
  }

  const filteredNav = NAV.filter(n => {
    if (n.path === '/dashboard/add-invitee' && !phaseVisibility.phase_1_visible) return false
    if (n.path === '/dashboard/send-invitation' && !phaseVisibility.phase_2_visible) return false
    if (n.path === '/dashboard/send-confirmation' && !phaseVisibility.phase_2_visible) return false
    return true
  })

  return (
    <DashboardLayout navItems={filteredNav} activePath="/dashboard/add-invitee" roleLabel={user.role}>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="flex-1">
          <h1 className="font-display text-3xl font-semibold text-emerald-deep">Add Invitee</h1>
          <p className="text-sm text-ink/60 mt-1 max-w-xl">
            Search a family by their name, then choose exactly which members
            to invite. Selecting members here never changes the original family record.
          </p>
        </div>
        <div className="flex gap-3">
          <Button onClick={() => setShowManualForm(true)}>+ Add Custom Invitee</Button>
          {extraThaals > 0 && (
            <div className="bg-gold-light/20 px-4 py-3 rounded-lg border border-gold/40 text-center min-w-[100px]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-gold-deep mb-1">Extra Thaals</div>
              <div className="font-display text-2xl font-semibold text-gold-deep">{extraThaals}</div>
            </div>
          )}
          <div className="bg-ivory-soft px-4 py-3 rounded-lg border border-ivory-line text-center min-w-[120px]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-ink/50 mb-1">People Added</div>
            <div className="font-display text-2xl font-semibold text-emerald-deep">
              {totalInvitees}
            </div>
          </div>
        </div>
      </div>

      <Card className="p-5 sm:p-6 mb-8">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name or surname"
            />
          </div>
          <Button type="submit" loading={searching} className="sm:w-40">
            Search
          </Button>
        </form>

        {searching && (
          <div className="flex items-center gap-2 text-sm text-ink/50 mt-4">
            <Spinner className="h-4 w-4" /> Looking up "{searchQuery}"…
          </div>
        )}

        {!searching && searched && families.length > 0 && !selectedFamily && !showManualForm && (
          <div className="mt-5 space-y-3">
            <h3 className="text-sm font-semibold text-emerald-deep mb-2">Search Results:</h3>
            {families.map((fam) => {
              const q = searchQuery.trim().toLowerCase()
              const queryTokens = q.split(/\s+/).filter(Boolean)
              const matchedMembers = (fam.members || []).filter((m) => {
                const name = (m.full_name || '').toLowerCase()
                const its = (m.member_its || '').toLowerCase()
                const mob = (m.mobile || '').toLowerCase()
                return (
                  name.includes(q) ||
                  mob.includes(q) ||
                  its.includes(q) ||
                  (queryTokens.length > 1 && queryTokens.some((t) => name.includes(t) || its.includes(t)))
                )
              })
              
              const displayTitle = matchedMembers.length > 0 
                ? matchedMembers.map(m => m.full_name).join(', ') 
                : `${fam.surname} Family`
                
              const displaySubtitle = matchedMembers.length > 0
                ? `${fam.surname} Family · ${fam.members.length} members`
                : `${fam.members.length} members`

              return (
                <div 
                  key={fam.id} 
                  className="flex items-center justify-between p-3 rounded-lg border border-ivory-line bg-white hover:bg-emerald-soft/30 transition-colors cursor-pointer tap-target"
                  onClick={() => handleSelectFamily(fam)}
                >
                  <div>
                    <div className="font-medium text-emerald-deep">{displayTitle}</div>
                    <div className="text-xs text-ink/60">{displaySubtitle}</div>
                  </div>
                  <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); handleSelectFamily(fam); }}>
                    View Family
                  </Button>
                </div>
              )
            })}
            <div className="pt-3 mt-3 border-t border-ivory-line/60 flex flex-col sm:flex-row items-center justify-between bg-ivory-soft/30 p-4 rounded-lg">
              <span className="text-sm text-ink/70 mb-2 sm:mb-0">Can't find the person you're looking for?</span>
              <Button size="sm" onClick={() => {
                if (user.can_add_invitees === false) {
                  setLockedModal({
                    open: true,
                    title: 'Action Locked',
                    message: 'You cannot add new invitees. Kindly contact your TNC admin for assistance.'
                  })
                  return
                }
                setShowManualForm(true)
              }}>
                Add Custom Invitee
              </Button>
            </div>
          </div>
        )}

        {!searching && searched && selectedFamily && !showManualForm && (
          <div>
            <div className="mt-5 mb-2">
              <Button variant="ghost" size="sm" onClick={() => setSelectedFamily(null)} className="text-xs">
                ← Back to results
              </Button>
            </div>
            <FamilyResult
              family={selectedFamily}
              selectedIds={selectedIds}
              onToggle={toggleMember}
              memberMobiles={memberMobiles}
              setMemberMobiles={setMemberMobiles}
              memberInternational={memberInternational}
              setMemberInternational={setMemberInternational}
              onSave={handleSaveSelected}
              saving={saving}
              alreadyInvited={new Set((myFamilies.find((f) => f.family_id === selectedFamily.id)?.members || []).map((m) => m.member_id))}
              onEditFamily={selectedFamily.is_manual ? handleEditFamily : null}
            />
          </div>
        )}

        {!searching && searched && families.length === 0 && !showManualForm && (
          <div className="mt-5 rounded-xl border border-dashed border-ivory-line bg-ivory-soft p-5 text-center">
            <p className="text-sm font-medium text-ink/70">No family found for "{searchQuery}".</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => {
              if (user.can_add_invitees === false) {
                setLockedModal({
                  open: true,
                  title: 'Action Locked',
                  message: 'You cannot add new invitees. Kindly contact your TNC admin for assistance.'
                })
                return
              }
              setShowManualForm(true)
            }}>
              Create Invitee Manually
            </Button>
          </div>
        )}

        {showManualForm && (
          <ManualEntryForm
            isEdit={!!editingFamilyId}
            manualHofIts={manualHofIts}
            setManualHofIts={setManualHofIts}
            manualSurname={manualSurname}
            setManualSurname={setManualSurname}
            manualMembers={manualMembers}
            addManualRow={addManualRow}
            removeManualRow={removeManualRow}
            updateManualRow={updateManualRow}
            manualError={manualError}
            onCancel={() => {
              setShowManualForm(false)
              setEditingFamilyId(null)
            }}
            onSave={handleManualSave}
            saving={saving}
          />
        )}
      </Card>

      <h2 className="font-display text-xl font-semibold text-emerald-deep mb-3">Your invitees so far</h2>
      {loadingList ? (
        <div className="flex items-center gap-2 text-sm text-ink/50 py-8"><Spinner className="h-4 w-4" /> Loading…</div>
      ) : myFamilies.length === 0 ? (
        <Card className="p-6">
          <EmptyState icon="👪" title="No invitees added yet" description="Search a family by name above to get started." />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {myFamilies.map((f) => (
            <Card key={f.family_id} className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-lg font-semibold text-emerald-deep">{f.surname}</h3>
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => handleEditMyFamily(f.family_id)}
                    className="text-xs font-semibold text-emerald-deep hover:text-emerald tap-target"
                  >
                    Edit
                  </button>
                </div>
              </div>
              <ul className="space-y-2">
                {f.members.map((m) => (
                  <li key={m.id} className="flex justify-between items-center py-2 border-b border-ivory-line last:border-0 group">
                    <div>
                      <div className="font-medium text-ink">{m.full_name}</div>
                      <div className="text-sm text-ink/50 font-mono flex gap-2">
                        {m.mobile && <span>· {m.mobile}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge tone={m.invitation_status}>{m.invitation_status}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      <Modal 
        open={lockedModal.open} 
        onClose={() => setLockedModal({ ...lockedModal, open: false })}
        title={lockedModal.title}
        size="sm"
        footer={
          <Button onClick={() => setLockedModal({ ...lockedModal, open: false })} className="w-full sm:w-auto">
            Got it
          </Button>
        }
      >
        <div className="flex flex-col items-center text-center py-4">
          <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-3xl mb-4">🔒</div>
          <p className="text-base text-ink/80">{lockedModal.message}</p>
        </div>
      </Modal>

    </DashboardLayout>
  )
}

function FamilyResult({ family, selectedIds, onToggle, memberMobiles, setMemberMobiles, memberInternational, setMemberInternational, onSave, saving, alreadyInvited, onEditFamily }) {
  return (
    <div className="mt-5 rounded-xl border border-ivory-line overflow-hidden">
      <div className="bg-emerald-soft px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-end gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-emerald-deep bg-white/60 rounded-full px-3 py-1">
            {family.surname} family · {family.members.length} member{family.members.length !== 1 ? 's' : ''}
          </span>
          {onEditFamily && (
            <Button variant="outline" size="sm" onClick={onEditFamily} className="!py-1 !px-3 text-xs shadow-sm">
              Edit
            </Button>
          )}
        </div>
      </div>
      <ul className="divide-y divide-ivory-line">
        {family.members.map((m) => {
          const isChild = m.age !== null && m.age !== undefined && Number(m.age) <= 5;
          return (
          <li key={m.id} className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3 ${isChild ? 'bg-amber-50/30' : ''}`}>
            <div className="flex-1">
              <Checkbox
                id={`mem-${m.id}`}
                checked={!isChild && selectedIds.has(m.id)}
                disabled={isChild}
                onChange={() => !isChild && onToggle(m.id)}
                label={
                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                    <span className={`font-medium ${isChild ? 'text-ink/50' : ''}`}>{m.full_name}</span>
                    <span className="text-ink/45 text-xs"> · {m.relationship}</span>

                    {isChild && (
                      <span className="inline-flex items-center text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-200 rounded px-1.5 py-0.5">
                        Child (≤ 5 yrs) — exempt
                      </span>
                    )}
                  </span>
                }
              />
            </div>
            {selectedIds.has(m.id) && (() => {
                const isIntl = !!memberInternational[m.id]
                return (
                  <div className="w-full sm:w-auto sm:max-w-sm flex flex-col gap-1 mt-2 sm:mt-0">
                    <div className="flex items-center gap-2">
                      <Input 
                        placeholder={isIntl ? "Include country code e.g. +97150..." : "10-digit mobile number"} 
                        value={memberMobiles[m.id] || ''} 
                        maxLength={isIntl ? 16 : 10}
                        onChange={(e) => {
                          let val = e.target.value
                          if (isIntl) {
                            val = val.replace(/[^0-9+]/g, '').slice(0, 16)
                          } else {
                            val = val.replace(/\D/g, '').slice(0, 10)
                          }
                          setMemberMobiles(prev => ({ ...prev, [m.id]: val }))
                        }} 
                        className="h-10 sm:h-8 text-sm flex-1 min-w-0"
                        inputMode={isIntl ? "tel" : "numeric"}
                      />
                      <button
                        type="button"
                        title="Pick contact from phone"
                        onClick={async () => {
                          const picked = await pickContactNumber()
                          if (picked) {
                            if (picked.startsWith('+') || picked.length > 10) {
                              setMemberInternational(prev => ({ ...prev, [m.id]: true }))
                            }
                            setMemberMobiles(prev => ({ ...prev, [m.id]: picked }))
                          }
                        }}
                        className="h-10 sm:h-8 px-3 sm:px-2 rounded-lg border border-emerald-deep/20 bg-emerald-soft/50 hover:bg-emerald/15 active:scale-95 text-emerald-deep text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition shadow-2xs touch-manipulation"
                      >
                        <span className="text-base sm:text-sm">📱</span>
                        <span className="text-xs sm:text-[11px]">Contacts</span>
                      </button>
                    </div>

                    {/* International Number Toggle */}
                    <div className="flex items-center justify-between px-1">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-ink/65 hover:text-ink select-none">
                        <input
                          type="checkbox"
                          checked={isIntl}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setMemberInternational(prev => ({ ...prev, [m.id]: checked }))
                            setMemberMobiles(prev => {
                              const cur = prev[m.id] || ''
                              if (checked && !cur.startsWith('+')) {
                                return { ...prev, [m.id]: cur ? `+${cur.replace(/\D/g, '')}` : '+' }
                              } else if (!checked && cur.startsWith('+')) {
                                return { ...prev, [m.id]: cur.replace(/\D/g, '').slice(0, 10) }
                              }
                              return prev
                            })
                          }}
                          className="rounded border-ivory-line text-emerald-deep focus:ring-emerald-deep/20 h-3.5 w-3.5"
                        />
                        <span className="font-medium flex items-center gap-1">
                          🌐 International Number
                        </span>
                      </label>
                      {isIntl && (
                        <span className="text-[10px] text-emerald-deep/80 font-medium italic">
                          e.g. +971..., +1...
                        </span>
                      )}
                    </div>
                  </div>
                )
              })()}
            {alreadyInvited.has(m.id) && <Badge tone="Ready">Added</Badge>}
          </li>
        )})}
      </ul>
      <div className="px-4 sm:px-5 py-4 bg-ivory-soft flex justify-end">
        <Button onClick={onSave} loading={saving}>
          Save Selected Invitees ({selectedIds.size})
        </Button>
      </div>
    </div>
  )
}

function ManualEntryForm({
  isEdit,
  manualHofIts, setManualHofIts, manualSurname, setManualSurname,
  manualMembers, addManualRow, removeManualRow, updateManualRow,
  manualError, onCancel, onSave, saving,
}) {
  return (
    <div className="mt-5 rounded-xl border border-ivory-line p-4 sm:p-5">
      <h3 className="font-display text-lg font-semibold text-emerald-deep mb-4">{isEdit ? 'Edit Invitee Manually' : 'Create Invitee Manually'}</h3>
      <div className="grid sm:grid-cols-2 gap-4 mb-5">
        <Field label="HOF ITS (8 digits)" required>
          <Input 
            value={manualHofIts} 
            maxLength={8}
            onChange={(e) => setManualHofIts(e.target.value.replace(/\D/g, '').slice(0, 8))} 
            placeholder="e.g. 30987654" 
            className="font-mono" 
            inputMode="numeric"
          />
        </Field>
        <Field label="Family / Surname" required>
          <Input value={manualSurname} onChange={(e) => setManualSurname(e.target.value)} placeholder="e.g. Saifuddin" />
        </Field>
      </div>

      <div className="space-y-4">
        {manualMembers.map((m, idx) => (
          <div key={m.key} className="rounded-lg bg-ivory-soft border border-ivory-line p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink/50">Member {idx + 1}</span>
              {manualMembers.length > 1 && (
                <button onClick={() => removeManualRow(m.key)} className="text-xs text-wine font-medium tap-target">Remove</button>
              )}
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Full Name" required>
                <Input value={m.full_name} onChange={(e) => updateManualRow(m.key, 'full_name', e.target.value)} />
              </Field>
              <Field label={m.is_international ? "Mobile (with country code)" : "Mobile Number (10 digits)"}>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Input 
                      value={m.mobile} 
                      maxLength={m.is_international ? 16 : 10}
                      onChange={(e) => {
                        let val = e.target.value
                        if (m.is_international) {
                          val = val.replace(/[^0-9+]/g, '').slice(0, 16)
                        } else {
                          val = val.replace(/\D/g, '').slice(0, 10)
                        }
                        updateManualRow(m.key, 'mobile', val)
                      }} 
                      inputMode={m.is_international ? "tel" : "numeric"} 
                      placeholder={m.is_international ? "+971501234567" : "98XXXXXXXX"} 
                      className="flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      title="Pick contact from phone"
                      onClick={async () => {
                        const picked = await pickContactNumber()
                        if (picked) {
                          if (picked.startsWith('+') || picked.length > 10) {
                            updateManualRow(m.key, 'is_international', true)
                          }
                          updateManualRow(m.key, 'mobile', picked)
                        }
                      }}
                      className="h-10 px-3 sm:px-2.5 rounded-lg border border-emerald-deep/20 bg-emerald-soft/50 hover:bg-emerald/15 active:scale-95 text-emerald-deep text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 transition shadow-2xs touch-manipulation"
                    >
                      <span className="text-base sm:text-sm">📱</span>
                      <span className="text-xs sm:text-[11px]">Contacts</span>
                    </button>
                  </div>

                  {/* Toggle */}
                  <div className="flex items-center justify-between px-0.5">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-ink/65 hover:text-ink select-none">
                      <input
                        type="checkbox"
                        checked={!!m.is_international}
                        onChange={(e) => {
                          const checked = e.target.checked
                          updateManualRow(m.key, 'is_international', checked)
                          const cur = m.mobile || ''
                          if (checked && !cur.startsWith('+')) {
                            updateManualRow(m.key, 'mobile', cur ? `+${cur.replace(/\D/g, '')}` : '+')
                          } else if (!checked && cur.startsWith('+')) {
                            updateManualRow(m.key, 'mobile', cur.replace(/\D/g, '').slice(0, 10))
                          }
                        }}
                        className="rounded border-ivory-line text-emerald-deep focus:ring-emerald-deep/20 h-3.5 w-3.5"
                      />
                      <span className="font-medium">🌐 International Number</span>
                    </label>
                    {m.is_international && (
                      <span className="text-[10px] text-emerald-deep/80 italic font-medium">e.g. +971..., +1...</span>
                    )}
                  </div>
                </div>
              </Field>
              <Field label="ITS (8 digits)" required>
                <Input 
                  value={m.member_its || ''} 
                  maxLength={8}
                  onChange={(e) => updateManualRow(m.key, 'member_its', e.target.value.replace(/\D/g, '').slice(0, 8))} 
                  inputMode="numeric" 
                  placeholder="e.g. 30987654" 
                />
              </Field>
            </div>
          </div>
        ))}
      </div>

      {manualError && <p className="text-sm text-wine font-medium mt-4">{manualError}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
        <Button variant="ghost" size="sm" onClick={addManualRow}>+ Add another member</Button>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button onClick={onSave} loading={saving}>{isEdit ? 'Update Invitees' : 'Save Invitees'}</Button>
        </div>
      </div>
    </div>
  )
}
