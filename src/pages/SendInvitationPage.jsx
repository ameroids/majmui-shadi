import { useEffect, useMemo, useState } from 'react'
import DashboardLayout from '../components/DashboardLayout'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import Modal from '../components/ui/Modal'
import EmptyState from '../components/ui/EmptyState'
import { Field, Input, Checkbox } from '../components/ui/Field'
import { Spinner } from '../components/ui/Spinner'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import {
  getFamiliesWithInviteesForUser, getEvents, createInvitation,
  getInvitationsByUser, updateInvitationStatus, updateInvitationMessage, getUserStats, getOtherInvitationsForMembers,
  updateInvitationEvents
} from '../lib/db'
import { generateMessage, buildWhatsappLink, generateRsvpMessage } from '../lib/messageTemplate'
import { isVevaanEvent, hasVevaanEvent } from '../lib/vevaan'
import { getUserTotalSeatLimit, getUserVipLimit, isVipEventForRole, isGeneralLimitExempt } from '../lib/quotaLimits'

const NAV = [
  { path: '/dashboard', label: 'Dashboard', icon: '⌂' },
  { path: '/dashboard/add-invitee', label: 'Add Invitee', icon: '＋' },
  { path: '/dashboard/send-invitation', label: 'Send Invitation', icon: '✎' },
  { path: '/dashboard/send-confirmation', label: 'Confirmations', icon: '✓' },
]

const STEPS = ['Select Family', 'Configure Invitation', 'Preview & Send']

export default function SendInvitationPage() {
  const { user } = useAuth()
  const { showToast } = useToast()

  const [families, setFamilies] = useState([])
  const [events, setEvents] = useState([])
  const [invitations, setInvitations] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [editEventsInv, setEditEventsInv] = useState(null)
  const [lockedModal, setLockedModal] = useState({ open: false, title: '', message: '' })

  const loadAll = async () => {
    setLoading(true)
    const [fam, evt, inv, s] = await Promise.all([
      getFamiliesWithInviteesForUser(user.id),
      getEvents(),
      getInvitationsByUser(user.id),
      getUserStats(user.id),
    ])
    setFamilies(fam)
    setEvents(evt)
    setInvitations(inv)
    setStats(s)
    setLoading(false)
  }

  useEffect(() => { loadAll() }, []) // eslint-disable-line

  const handleOpenWhatsapp = async (invitation) => {
    if (!invitation.recipient_mobile) {
      showToast('This family does not have a mobile number saved! Please edit the family to add a mobile number first.', 'error')
      return
    }

    if (window.Android && window.Android.shareToWhatsApp) {
      // Use Android native bridge (which can attach images)
      window.Android.shareToWhatsApp(invitation.recipient_mobile, invitation.generated_message)
    } else {
      // Fallback to standard web intent
      const link = buildWhatsappLink(invitation.recipient_mobile, invitation.generated_message)
      window.open(link, '_blank', 'noopener,noreferrer')
    }

    if (invitation.status === 'Ready') {
      await updateInvitationStatus(invitation.id, 'WhatsApp Opened')
      loadAll()
    }
  }

  const handleMarkSent = async (invitation) => {
    await updateInvitationStatus(invitation.id, 'Sent')
    showToast(`Marked ${invitation.surname} family's invitation as sent.`)
    loadAll()
  }

  const handleUnmarkSent = async (invitation) => {
    await updateInvitationStatus(invitation.id, 'WhatsApp Opened')
    showToast(`Reverted ${invitation.surname} family's invitation to WhatsApp Opened.`)
    loadAll()
  }

  const [openedRsvpLinks, setOpenedRsvpLinks] = useState(new Set())

  const handleMarkRsvpSent = async (invitation) => {
    if (!openedRsvpLinks.has(invitation.id)) {
      showToast('Please click "Send RSVP Link" to open WhatsApp before marking it as sent.', 'error')
      return
    }
    await updateInvitationStatus(invitation.id, 'RSVP Sent')
    showToast(`Marked ${invitation.surname} family's RSVP as sent.`)
    loadAll()
  }

  const handleSendRsvp = async (invitation) => {
    if (!invitation.recipient_mobile) {
      showToast('This family does not have a mobile number saved! Please edit the family to add a mobile number first.', 'error')
      return
    }

    const rsvpUrl = `${window.location.origin}/rsvp/${invitation.id}`
    const message = generateRsvpMessage(invitation.recipient_name, rsvpUrl)

    setOpenedRsvpLinks(prev => new Set([...prev, invitation.id]))

    if (window.Android && window.Android.shareToWhatsApp) {
      window.Android.shareToWhatsApp(invitation.recipient_mobile, message)
    } else {
      const link = buildWhatsappLink(invitation.recipient_mobile, message)
      window.open(link, '_blank', 'noopener,noreferrer')
    }
  }

  const phaseVisibility = JSON.parse(sessionStorage.getItem('phase_visibility') || '{"phase_1_visible":true,"phase_2_visible":true,"phase_3_visible":true}')
  const filteredNav = NAV.filter(n => {
    if (n.path === '/dashboard/add-invitee' && !phaseVisibility.phase_1_visible) return false
    if (n.path === '/dashboard/send-invitation' && !phaseVisibility.phase_2_visible) return false
    if (n.path === '/dashboard/send-confirmation' && !phaseVisibility.phase_2_visible) return false
    return true
  })

  const handleStartNewInvitation = () => {
    if (user.can_send_invitations === false) {
      setLockedModal({
        open: true,
        title: 'Action Locked',
        message: 'You cannot send new invitations. Kindly contact your TNC admin for assistance.'
      })
      return
    }
    setWizardOpen(true)
  }

  return (
    <DashboardLayout navItems={filteredNav} activePath="/dashboard/send-invitation" roleLabel={user.role}>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="flex-1">
          <h1 className="font-display text-3xl font-semibold text-emerald-deep">Send Invitation</h1>
          <p className="text-sm text-ink/60 mt-1 max-w-xl">
            One WhatsApp message per family. Choose a representative to receive it — the
            message will still name every invited member of that family.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={handleStartNewInvitation} size="lg">+ New Invitation</Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-ink/50 py-10"><Spinner className="h-4 w-4" /> Loading…</div>
      ) : invitations.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon="✉"
            title="No invitations created yet"
            description="Start a new invitation to pick a family, a representative, and the events they're invited to."
            action={<Button onClick={handleStartNewInvitation}>+ New Invitation</Button>}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink/45 bg-ivory-soft border-b border-ivory-line">
                  <th className="py-3 px-4 font-semibold">Family</th>
                  <th className="py-3 px-4 font-semibold">Members</th>
                  <th className="py-3 px-4 font-semibold">Events</th>
                  <th className="py-3 px-4 font-semibold">Recipient</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((inv) => (
                  <tr key={inv.id} className="border-b border-ivory-line last:border-0">
                    <td className="py-3 px-4 font-medium text-ink">
                      <span>{inv.surname}</span>
                    </td>
                    <td className="py-3 px-4 text-ink/70">{inv.invitee_ids.length}</td>
                    <td className="py-3 px-4 text-ink/70">{inv.event_names}</td>
                    <td className="py-3 px-4 text-ink/70">
                      {inv.recipient_name}
                      <div className="text-xs text-ink/40 font-mono">{inv.recipient_mobile}</div>
                    </td>
                    <td className="py-3 px-4"><Badge tone={inv.status}>{inv.status}</Badge></td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {inv.status !== 'Sent' && inv.status !== 'RSVP Sent' && (
                          <Button variant="ghost" size="sm" className="text-emerald-deep hover:bg-emerald-soft border border-emerald-deep/20" onClick={() => setEditEventsInv(inv)}>
                            Edit Events
                          </Button>
                        )}
                        {inv.status !== 'Sent' && inv.status !== 'RSVP Sent' && (
                          <Button variant="whatsapp" size="sm" onClick={() => {
                            if (user.can_send_invitations === false) {
                              setLockedModal({
                                open: true,
                                title: 'Action Locked',
                                message: 'You cannot send or update invitations. Kindly contact your TNC admin for assistance.'
                              })
                              return
                            }
                            handleOpenWhatsapp(inv)
                          }}>
                            Send on WhatsApp
                          </Button>
                        )}
                        {(inv.status !== 'Sent' && inv.status !== 'RSVP Sent') && (
                          <Button variant="outline" size="sm" onClick={() => {
                            if (user.can_send_invitations === false) {
                              setLockedModal({
                                open: true,
                                title: 'Action Locked',
                                message: 'You cannot send or update invitations. Kindly contact your TNC admin for assistance.'
                              })
                              return
                            }
                            handleMarkSent(inv)
                          }}>
                            Mark Sent
                          </Button>
                        )}
                        {inv.status === 'Sent' && (
                          <>
                            <Button variant="ghost" size="sm" className="text-amber-800 hover:bg-amber-50 border border-amber-200" onClick={() => {
                              if (user.can_send_invitations === false) {
                                setLockedModal({
                                  open: true,
                                  title: 'Action Locked',
                                  message: 'You cannot send or update invitations. Kindly contact your TNC admin for assistance.'
                                })
                                return
                              }
                              handleUnmarkSent(inv)
                            }}>
                              Unmark Sent
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => {
                              if (user.can_send_rsvps === false) {
                                setLockedModal({
                                  open: true,
                                  title: 'RSVP Phase Locked',
                                  message: 'The RSVP phase has not been unlocked yet. Kindly contact your admin for assistance.'
                                })
                                return
                              }
                              handleSendRsvp(inv)
                            }}>
                              Send Reminder
                            </Button>

                            <Button variant="outline" size="sm" onClick={() => {
                              if (user.can_send_rsvps === false) {
                                setLockedModal({
                                  open: true,
                                  title: 'RSVP Phase Locked',
                                  message: 'The RSVP phase has not been unlocked yet. Kindly contact your admin for assistance.'
                                })
                                return
                              }
                              handleMarkRsvpSent(inv)
                            }}>
                              Mark Reminder Sent
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <InvitationWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        families={families}
        events={events}
        invitations={invitations}
        userId={user.id}
        userName={user.display_name}
        partnerName={user.partner_name}
        userRole={user.role}
        user={user}
        stats={stats}
        onCreated={loadAll}
      />

      <EditEventsModal
        invitation={editEventsInv}
        families={families}
        events={events}
        invitations={invitations}
        user={user}
        stats={stats}
        onClose={() => setEditEventsInv(null)}
        onSaved={() => { setEditEventsInv(null); loadAll() }}
      />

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

function InvitationWizard({ open, onClose, families, events, invitations, userId, userName, partnerName, userRole, user, stats, onCreated }) {
  const { showToast } = useToast()
  const [step, setStep] = useState(0)
  const [familyId, setFamilyId] = useState('')
  const [search, setSearch] = useState('')
  const [selectedMemberEvents, setSelectedMemberEvents] = useState(new Set())
  const [representativeId, setRepresentativeId] = useState('')
  const [message, setMessage] = useState('')
  const [creating, setCreating] = useState(false)
  const [conflictMap, setConflictMap] = useState({})
  const [loadingConflicts, setLoadingConflicts] = useState(false)

  const family = families.find((f) => f.family_id === familyId)

  useEffect(() => {
    if (!open) {
      setStep(0); setFamilyId(''); setSearch(''); setSelectedMemberEvents(new Set())
      setRepresentativeId(''); setMessage('')
    }
  }, [open])

  useEffect(() => {
    if (family) {
      setSelectedMemberEvents(new Set())
      setRepresentativeId('')

      setLoadingConflicts(true)
      getOtherInvitationsForMembers(family.members, userId)
        .then((otherInvites) => {
          const map = {}
            ; (otherInvites || []).forEach(row => {
              const memId = row.invitees?.member_id
              const evtId = row.event_id
              const evtName = row.events?.event_name || 'this event'
              const fullMem = family.members.find(m => m.member_id === memId || m.id === row.invitees?.id)
              if (fullMem && evtId) {
                map[`${fullMem.id}_${evtId}`] = {
                  memberName: fullMem.full_name,
                  eventName: evtName,
                }
              }
            })
          setConflictMap(map)
        })
        .catch(err => {
          console.error('Error fetching conflict invitations:', err)
        })
        .finally(() => {
          setLoadingConflicts(false)
        })
    } else {
      setConflictMap({})
    }
  }, [familyId]) // eslint-disable-line

  const filteredFamilies = useMemo(() => {
    if (!search.trim()) return families
    return families.filter((f) => f.surname.toLowerCase().includes(search.trim().toLowerCase()))
  }, [families, search])

  const activeMemberIds = new Set(Array.from(selectedMemberEvents).map(str => str.split('_')[0]))
  const activeEventIds = new Set(Array.from(selectedMemberEvents).map(str => str.split('_')[1]))

  const activeMembers = family ? family.members.filter(m => activeMemberIds.has(m.id)) : []
  const representative = activeMembers.find((m) => m.id === representativeId)
  const activeEvents = events.filter((e) => activeEventIds.has(e.id))

  const activeConflicts = useMemo(() => {
    const list = []
    const seen = new Set()
    for (const key of selectedMemberEvents) {
      const c = conflictMap[key]
      if (c && !seen.has(key)) {
        seen.add(key)
        list.push(c)
      }
    }
    return list
  }, [selectedMemberEvents, conflictMap])

  const toggleMemberEvent = (memberId, eventId) => {
    setSelectedMemberEvents((prev) => {
      const next = new Set(prev)
      const key = `${memberId}_${eventId}`
      if (next.has(key)) {
        next.delete(key)
        // If this was the last event for the representative, clear rep
        const stillHasEvents = Array.from(next).some(k => k.startsWith(`${memberId}_`))
        if (!stillHasEvents && representativeId === memberId) setRepresentativeId('')
      } else {
        next.add(key)
      }
      return next
    })
  }

  const resolvedPartnerName =
    (!partnerName || partnerName.toLowerCase().startsWith('the '))
      ? (user?.username === '30344256' ? 'Rabab Dewaswala' : user?.username === '30342899' ? 'Taiyeb Jawadwala' : partnerName)
      : partnerName

  const goToPreview = () => {
    const [brideName, groomName] = [
      userRole === 'bride' ? userName : resolvedPartnerName,
      userRole === 'groom' ? userName : resolvedPartnerName,
    ]
    const parsedMemberEvents = Array.from(selectedMemberEvents).map(str => ({
      member_id: str.split('_')[0],
      event_id: str.split('_')[1]
    }))
    const msg = generateMessage({
      recipientName: representative.full_name,
      activeMembers,
      events: activeEvents,
      memberEvents: parsedMemberEvents,
      brideName,
      groomName,
      senderName: userName,
      userRole,
    })
    setMessage(msg)
    setStep(2)
  }

  const vipLimit = getUserVipLimit(user)
  const vipEvent = events.find((e) => isVipEventForRole(e.event_name, user?.role))
  const existingVipCount = vipEvent
    ? (invitations || []).reduce(
        (sum, inv) =>
          sum +
          (inv.member_events || []).filter(
            (me) => me.events?.id === vipEvent.id && me.rsvp_status !== 'Declined' && me.rsvp_status !== 'Not Attending'
          ).length,
        0
      )
    : 0
  const selectedVipCount = vipEvent
    ? Array.from(selectedMemberEvents).filter((k) => k.endsWith(`_${vipEvent.id}`)).length
    : 0
  const totalVipAfter = existingVipCount + selectedVipCount
  const vipExceeded = vipLimit !== null && vipEvent && selectedVipCount > 0 && totalVipAfter > vipLimit

  const everyMemberHasEvent = Boolean(
    family?.members?.length &&
      family.members.every((m) => events.some((e) => selectedMemberEvents.has(`${m.id}_${e.id}`)))
  )

  const isGeneralExempt = isGeneralLimitExempt(user)
  const generalLimit = getUserTotalSeatLimit(user, stats?.extra_thaals)
  const generalTotalAfter = selectedMemberEvents.size + (stats?.totalSeatsConsumed || 0)
  const generalExceeded = !isGeneralExempt && selectedMemberEvents.size > 0 && generalTotalAfter > generalLimit

  const canProceed = [
    Boolean(familyId),
    Boolean(representativeId) && activeMembers.length > 0 && activeEvents.length > 0 && everyMemberHasEvent && !vipExceeded && !generalExceeded,
    true,
  ][step]

  const handleGenerateAndCreate = async () => {
    if (user?.can_send_invitations === false) {
      showToast('You cannot send new invitations. Kindly contact your TNC admin for assistance.', 'error')
      onClose()
      return
    }
    setCreating(true)
    try {
      const parsedMemberEvents = Array.from(selectedMemberEvents).map(str => ({
        member_id: str.split('_')[0],
        event_id: str.split('_')[1]
      }))
      const record = await createInvitation(userId, {
        family_id: family.family_id,
        surname: family.surname,
        hof_its: family.hof_its,
        recipient: representative,
        member_events: parsedMemberEvents,
        message,
      })

      // Replace placeholder with the real confirmation link
      const confirmUrl = `${window.location.origin}/confirm/${record.id}`
      const finalMessage = message.replace('[CONFIRMATION_LINK_PLACEHOLDER]', confirmUrl)

      // Update the message in the DB
      await updateInvitationMessage(record.id, finalMessage)

      buildLinkAndOpen(record.recipient_mobile, finalMessage)
      await updateInvitationStatus(record.id, 'WhatsApp Opened')
      showToast(`Invitation ready for the ${family.surname} family — WhatsApp opened.`)
      onCreated()
      onClose()
    } catch (err) {
      console.error(err)
      showToast(`Error creating invitation: ${err.message || 'Network error'}`, 'error')
    } finally {
      setCreating(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New Invitation" size="lg" footer={<WizardFooter />}>
      <StepIndicator step={step} />

      {step === 0 && (
        <div>
          <Field label="Select Family">
            <Input placeholder="Search by surname…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <div className="mt-4 max-h-72 overflow-y-auto space-y-2">
            {filteredFamilies.length === 0 && (
              <p className="text-sm text-ink/50 py-6 text-center">No families match "{search}". Add invitees first from the Add Invitee page.</p>
            )}
            {filteredFamilies.map((f) => {
              const hasInvitation = invitations.some(inv => inv.family_id === f.family_id)
              return (
                <button
                  key={f.family_id}
                  onClick={() => !hasInvitation && setFamilyId(f.family_id)}
                  disabled={hasInvitation}
                  className={`w-full text-left rounded-lg border px-4 py-3 transition tap-target ${hasInvitation ? 'opacity-50 cursor-not-allowed bg-ivory-soft' :
                      familyId === f.family_id ? 'border-gold bg-gold-light/30' : 'border-ivory-line hover:border-emerald'
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex flex-col">
                      <span className="font-semibold text-emerald-deep">
                        {f.surname}
                        {f.members.find(m => m.mobile?.trim()) && (
                          <span className="text-sm font-normal text-ink/70 ml-1.5">
                            ({f.members.find(m => m.mobile?.trim()).full_name})
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasInvitation && <Badge tone="default">Created</Badge>}
                      <span className="text-xs text-ink/45">{f.members.length} member{f.members.length !== 1 ? 's' : ''}</span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {step === 1 && family && (
        <div>
          <p className="text-sm text-ink/60 mb-3">
            Check the boxes to invite specific members of the <strong>{family.surname}</strong> family to specific events, then mark one as the WhatsApp representative.
          </p>
          <div className="overflow-x-auto border border-ivory-line rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-ivory-soft border-b border-ivory-line">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold text-ink/70">Member</th>
                  <th className="py-3 px-4 text-center font-semibold text-ink/70">Representative</th>
                  {events.map(e => {
                    const isVevaan = isVevaanEvent(user?.role, e.event_name)
                    return (
                      <th key={e.id} className="py-3 px-4 text-center font-semibold text-ink/70 whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1">
                          <span>{e.event_name}</span>
                          {isVevaan && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                              Vevaan
                            </span>
                          )}
                        </div>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-line">
                {family.members.map(m => (
                  <tr key={m.id} className="hover:bg-ivory-soft/50 transition">
                    <td className="py-3 px-4">
                      <div className="font-medium text-ink">{m.full_name}</div>
                      <div className="text-xs font-mono text-ink/40">{m.mobile}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {m.mobile?.trim() ? (
                        <input
                          type="radio"
                          name="representative"
                          checked={representativeId === m.id}
                          onChange={() => setRepresentativeId(m.id)}
                          disabled={!activeMemberIds.has(m.id)}
                          className="accent-emerald-deep cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        />
                      ) : (
                        <span className="text-[10px] text-ink/30 uppercase font-semibold" title="Mobile number required to be a representative">No Mobile</span>
                      )}
                    </td>
                    {events.map(e => {
                      const conflict = conflictMap[`${m.id}_${e.id}`]
                      return (
                        <td key={e.id} className="py-3 px-4 text-center align-middle">
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <Checkbox
                              id={`grid-${m.id}-${e.id}`}
                              checked={selectedMemberEvents.has(`${m.id}_${e.id}`)}
                              disabled={(vipLimit !== null && vipEvent?.id === e.id && !selectedMemberEvents.has(`${m.id}_${e.id}`) && totalVipAfter >= vipLimit) || (!isGeneralExempt && !selectedMemberEvents.has(`${m.id}_${e.id}`) && generalTotalAfter >= generalLimit)}
                              onChange={() => toggleMemberEvent(m.id, e.id)}
                              label=""
                            />
                            {conflict && (
                              <div
                                className="inline-flex flex-col items-center justify-center text-[10px] leading-tight text-amber-800 bg-[#fffbeb] border border-[#fcd34d] px-2 py-0.5 rounded shadow-xs font-medium cursor-help"
                                title={`Already invited to ${e.event_name} by other. You can still invite this person.`}
                              >
                                <span className="flex items-center gap-0.5 whitespace-nowrap">⚠ Already</span>
                                <span className="whitespace-nowrap">invited</span>
                              </div>
                            )}
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between">
            {activeMembers.length > 0 && !representativeId ? (
              <p className="text-sm font-semibold text-rose-600">Select one representative to receive the WhatsApp message.</p>
            ) : !everyMemberHasEvent ? (
              <p className="text-sm font-semibold text-rose-600">Select at least one event for every member to proceed.</p>
            ) : <div />}
            <div className="flex flex-wrap items-center gap-2">
              {vipLimit !== null && vipEvent && (
                <div className={`text-sm font-semibold px-3 py-1.5 rounded-md ${
                  vipExceeded ? 'text-rose-700 bg-rose-100' : 'text-amber-900 bg-amber-100'
                }`}>
                  {vipEvent.event_name} VIP: {totalVipAfter} / {vipLimit}
                </div>
              )}
              <div className={`text-sm font-semibold px-3 py-1.5 rounded-md ${selectedMemberEvents.size + (stats?.totalSeatsConsumed || 0) > (getUserTotalSeatLimit(user, stats?.extra_thaals))
                  ? 'text-rose-700 bg-rose-100'
                  : 'text-emerald-deep bg-emerald-soft'
                }`}>
                {selectedMemberEvents.size + (stats?.totalSeatsConsumed || 0)} / {getUserTotalSeatLimit(user, stats?.extra_thaals)}
              </div>
            </div>
          </div>
          {vipLimit !== null && vipEvent && totalVipAfter >= vipLimit && (
            <div className="mt-4 bg-amber-50 border border-amber-300 text-amber-900 p-3 rounded-lg text-sm flex items-start gap-2">
              <span className="text-amber-600 font-bold">⚠</span>
              <div>
                <strong>Vevaan limit is over:</strong> You cannot add more guests to <strong>{vipEvent.event_name}</strong>.
              </div>
            </div>
          )}
          {selectedMemberEvents.size + (stats?.totalSeatsConsumed || 0) > (getUserTotalSeatLimit(user, stats?.extra_thaals)) && (
            <div className="mt-4 bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-lg text-sm flex items-start gap-2">
              <span className="text-rose-500 font-bold">⚠</span>
              <div>
                <strong>Quota Limit Reached:</strong> You have reached the {getUserTotalSeatLimit(user, stats?.extra_thaals)} person limit. You cannot add more invitees.
              </div>
            </div>
          )}

          {activeConflicts.length > 0 && (
            <div className="mt-4 bg-[#fefce8]/80 border border-amber-300 text-amber-950 p-4 rounded-xl text-sm shadow-xs animate-fadeIn">
              <div className="flex items-center gap-2 font-bold text-amber-900 mb-2">
                <span className="text-amber-600 text-base">⚠️</span>
                <span>Notice: Already invited to selected events</span>
              </div>
              <ul className="space-y-1.5 text-xs sm:text-sm text-amber-950/90 ml-1">
                {activeConflicts.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-relaxed">
                    <span className="text-amber-700 font-bold">•</span>
                    <span>
                      <strong>{c.memberName}</strong> is already invited to <strong>{c.eventName}</strong> by other, but you can still invite this person.
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <PreviewStep
          representative={representative}
          message={message}
          setMessage={setMessage}
          onSend={handleGenerateAndCreate}
          creating={creating}
        />
      )}
    </Modal>
  )

  function buildLinkAndOpen(mobile, msg) {
    if (window.Android && window.Android.shareToWhatsApp) {
      window.Android.shareToWhatsApp(mobile, msg)
      return null
    } else {
      const link = buildWhatsappLink(mobile, msg)
      window.open(link, '_blank', 'noopener,noreferrer')
      return link
    }
  }

  function WizardFooter() {
    if (step === 2) return null
    return (
      <>
        {step > 0 && <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>Back</Button>}
        {step === 0 && (
          <Button disabled={!canProceed} onClick={() => setStep(1)}>Continue</Button>
        )}
        {step === 1 && (
          <Button disabled={!canProceed} onClick={goToPreview}>Generate Invitation</Button>
        )}
      </>
    )
  }
}

function StepIndicator({ step }) {
  return (
    <div className="flex items-center gap-2 mb-6 flex-wrap">
      {STEPS.map((label, i) => (
        <div key={label} className="flex items-center gap-2">
          <div className={`h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-bold ${i === step ? 'bg-emerald-deep text-ivory' : i < step ? 'bg-gold text-emerald-deep' : 'bg-ivory-line text-ink/40'
            }`}>
            {i < step ? '✓' : i + 1}
          </div>
          <span className={`text-xs font-semibold ${i === step ? 'text-emerald-deep' : 'text-ink/40'}`}>{label}</span>
          {i < STEPS.length - 1 && <span className="w-4 h-px bg-ivory-line" />}
        </div>
      ))}
    </div>
  )
}

function PreviewStep({ representative, message, setMessage, onSend, creating }) {
  const [editing, setEditing] = useState(false)

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-ink/45 mb-1">WhatsApp Invitation Preview</p>
      <div className="rounded-xl border border-ivory-line overflow-hidden">
        <div className="bg-ivory-soft px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-xs text-ink/45">To</p>
            <p className="font-semibold text-emerald-deep">{representative?.full_name || 'Loading...'} · <span className="font-mono text-sm">{representative?.mobile}</span></p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Done editing' : 'Edit Message'}
          </Button>
        </div>
        <div className="p-4 bg-white">
          {editing ? (
            <textarea
              className="w-full min-h-[220px] text-sm rounded-lg border border-ivory-line p-3 focus:border-gold focus:ring-1 focus:ring-gold outline-none font-body"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          ) : (
            <pre className="whitespace-pre-wrap font-body text-sm text-ink leading-relaxed">{message}</pre>
          )}
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3 mt-5">
        <Button variant="whatsapp" size="lg" onClick={onSend} loading={creating}>
          Send on WhatsApp
        </Button>
      </div>
      <p className="text-xs text-ink/40 mt-3">
        This opens WhatsApp with the number and message pre-filled. You'll still need to press WhatsApp's own Send button.
      </p>
    </div>
  )
}

function EditEventsModal({ invitation, families, events, invitations, user, stats, onClose, onSaved }) {
  const { showToast } = useToast()
  const [selectedPairs, setSelectedPairs] = useState(new Set())
  const [saving, setSaving] = useState(false)

  const family = families.find((f) => f.family_id === invitation?.family_id)
  const members = family?.members || []

  const existingMap = new Map()
  const memberToInviteeId = {}
    ; (invitation?.member_events || []).forEach((me) => {
      const matchedMember = members.find(
        (m) =>
          (me.invitees?.member_id && me.invitees.member_id === m.id) ||
          (me.invitees?.id && me.invitees.id === m.id) ||
          (me.invitees?.full_name && m.full_name && me.invitees.full_name.trim().toLowerCase() === m.full_name.trim().toLowerCase())
      )
      const memberId = matchedMember?.id || me.invitees?.member_id || me.invitees?.id
      const inviteeId = me.invitees?.id
      const eventId = me.events?.id
      if (memberId && inviteeId) {
        memberToInviteeId[memberId] = inviteeId
      }
      if (memberId && eventId) {
        existingMap.set(`${memberId}_${eventId}`, {
          invitee_id: inviteeId,
          rsvp_status: me.rsvp_status || 'Pending',
        })
      }
    })

  useEffect(() => {
    setSelectedPairs(new Set(existingMap.keys()))
  }, [invitation?.id])

  if (!invitation) return null

  const togglePair = (memberId, eventId) => {
    const key = `${memberId}_${eventId}`
    const existing = existingMap.get(key)
    if (existing && existing.rsvp_status !== 'Pending') return
    setSelectedPairs((prev) => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })
  }

  const addKeys = Array.from(selectedPairs).filter((k) => !existingMap.has(k))
  const removeKeys = Array.from(existingMap.keys()).filter(
    (k) => !selectedPairs.has(k) && existingMap.get(k)?.rsvp_status === 'Pending'
  )
  const hasChanges = addKeys.length > 0 || removeKeys.length > 0

  const handleSave = async () => {
    if (!hasChanges) {
      onClose()
      return
    }
    setSaving(true)
    try {
      const addPairs = addKeys.map((k) => {
        const [member_id, event_id] = k.split('_')
        return { invitee_id: memberToInviteeId[member_id] || member_id, event_id }
      })
      const removePairs = removeKeys.map((k) => {
        const [, event_id] = k.split('_')
        return { invitee_id: existingMap.get(k).invitee_id, event_id }
      })
      await updateInvitationEvents(invitation.id, addPairs, removePairs)
      showToast(`Updated events (+${addPairs.length} added, -${removePairs.length} removed) for ${invitation.surname} family.`)
      onSaved()
    } catch (err) {
      showToast(err.message || 'Error updating events', 'error')
    } finally {
      setSaving(false)
    }
  }

  const isGeneralExempt = isGeneralLimitExempt(user)
  const totalAfter = (stats?.totalSeatsConsumed || 0) + addKeys.length - removeKeys.length
  const limit = getUserTotalSeatLimit(user, stats?.extra_thaals)
  const generalExceeded = !isGeneralExempt && addKeys.length > 0 && totalAfter > limit

  const vipLimit = getUserVipLimit(user)
  const vipEvent = events.find((e) => isVipEventForRole(e.event_name, user?.role))
  const existingVipCount = vipEvent
    ? (invitations || []).reduce(
        (sum, inv) =>
          sum +
          (inv.member_events || []).filter(
            (me) => me.events?.id === vipEvent.id && me.rsvp_status !== 'Declined' && me.rsvp_status !== 'Not Attending'
          ).length,
        0
      )
    : 0
  const addedVipCount = vipEvent ? addKeys.filter((k) => k.endsWith(`_${vipEvent.id}`)).length : 0
  const removedVipCount = vipEvent ? removeKeys.filter((k) => k.endsWith(`_${vipEvent.id}`)).length : 0
  const totalVipAfter = existingVipCount + addedVipCount - removedVipCount
  const vipExceeded = vipLimit !== null && vipEvent && addedVipCount > 0 && totalVipAfter > vipLimit

  return (
    <Modal
      open={!!invitation}
      onClose={onClose}
      title={`Edit Events — ${invitation.surname} Family`}
      size="lg"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} loading={saving} disabled={!hasChanges || vipExceeded || generalExceeded}>
            Save Changes
          </Button>
        </div>
      }
    >
      <p className="text-xs text-ink/60 mb-3">
        Events with a received confirmation are locked. You can uncheck unconfirmed events to cancel them, or check new events to add them.
      </p>

      <div className="overflow-x-auto border border-ivory-line rounded-xl">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-ivory-soft text-left border-b border-ivory-line text-xs uppercase tracking-wide text-ink/55">
              <th className="py-2.5 px-3">Member</th>
              {events.map((e) => (
                <th key={e.id} className="py-2.5 px-3 text-center">{e.event_name}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-line">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="py-2.5 px-3 font-medium text-ink">{m.full_name}</td>
                {events.map((e) => {
                  const key = `${m.id}_${e.id}`
                  const existing = existingMap.get(key)
                  const isLocked = existing && existing.rsvp_status !== 'Pending'
                  const isChecked = selectedPairs.has(key)
                  return (
                    <td key={e.id} className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isLocked || (vipLimit !== null && vipEvent?.id === e.id && !isChecked && totalVipAfter >= vipLimit) || (!isGeneralExempt && !isChecked && totalAfter >= limit)}
                        title={isLocked ? `Locked (${existing.rsvp_status})` : ''}
                        onChange={() => togglePair(m.id, e.id)}
                        className="h-4 w-4 rounded text-emerald-deep focus:ring-emerald-deep disabled:opacity-50"
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {vipLimit !== null && vipEvent && totalVipAfter >= vipLimit && (
        <div className="mt-3 bg-amber-50 border border-amber-300 text-amber-900 p-3 rounded-lg text-xs flex items-start gap-2">
          <span className="text-amber-600 font-bold">⚠</span>
          <div>
            <strong>Vevaan limit is over:</strong> You cannot add more guests to <strong>{vipEvent.event_name}</strong>.
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {vipLimit !== null && vipEvent && (
          <div className={`text-xs font-semibold px-3 py-1.5 rounded-md ${vipExceeded ? 'text-rose-700 bg-rose-100' : 'text-amber-900 bg-amber-100'}`}>
            {vipEvent.event_name} VIP: {totalVipAfter} / {vipLimit}
          </div>
        )}
        <div className={`text-xs font-semibold px-3 py-1.5 rounded-md ${totalAfter > limit ? 'text-rose-700 bg-rose-100' : 'text-emerald-deep bg-emerald-soft'}`}>
          Seats: {totalAfter} / {limit}
        </div>
      </div>
    </Modal>
  )
}
