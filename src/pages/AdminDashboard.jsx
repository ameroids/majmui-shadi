import { useEffect, useState } from 'react'
import DashboardLayout from '../components/DashboardLayout'
import Card from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import { Field, Input } from '../components/ui/Field'
import { Spinner } from '../components/ui/Spinner'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { getAdminStats, getAllInvitations, getAllInvitees, getAllFamilies, getAllUsersSafe, getEvents, resetUserData, resetUserPhaseData, deleteFamily, deleteAllFamilies, updateUserPermissions, getGlobalPhaseVisibility, setGlobalPhaseVisibility, summarizeSentConfirmationMembers, getFamilyWithMembersById, splitMemberToNewFamily } from '../lib/db'
import { getTemplate, setTemplate, DEFAULT_TEMPLATE } from '../lib/messageTemplate'
import Modal from '../components/ui/Modal'

const NAV = [
  { path: '/admin', label: 'Overview', icon: '⌂' },
  { path: '/admin/families', label: 'Families', icon: '👪' },
  { path: '/admin/invitations', label: 'Invitations', icon: '✉' },
  { path: '/admin/users', label: 'Users', icon: '☺' },
  { path: '/admin/phases', label: 'Phase Controls', icon: '⚙' },
  { path: '/admin/template', label: 'Message Template', icon: '✎' },
]

export default function AdminDashboard({ tab = 'overview' }) {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState(null)
  const [invitations, setInvitations] = useState([])
  const [invitees, setInvitees] = useState([])
  const [families, setFamilies] = useState([])
  const [users, setUsers] = useState([])
  const [events, setEvents] = useState([])
  const [phaseVisibility, setPhaseVisibility] = useState({ phase_1_visible: true, phase_2_visible: true, phase_3_visible: true })

  const load = async () => {
    setLoading(true)
    const [inv, invts, fam, u, evt, pv] = await Promise.all([
      getAllInvitations(), getAllInvitees(), getAllFamilies(), getAllUsersSafe(), getEvents(), getGlobalPhaseVisibility()
    ])
    const s = await getAdminStats(inv, invts)
    setStats(s); setInvitations(inv); setInvitees(invts); setFamilies(fam); setUsers(u); setEvents(evt); setPhaseVisibility(pv)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const activePath = { overview: '/admin', families: '/admin/families', invitations: '/admin/invitations', users: '/admin/users', phases: '/admin/phases', template: '/admin/template' }[tab]

  return (
    <DashboardLayout navItems={NAV} activePath={activePath} roleLabel="Admin">
      <h1 className="font-display text-3xl font-semibold text-emerald-deep mb-1">Admin Dashboard</h1>
      <p className="text-sm text-ink/60 mb-7">Full visibility across every bride, groom, family and invitation.</p>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-ink/50 py-10"><Spinner className="h-4 w-4" /> Loading…</div>
      ) : (
        <>
          {tab === 'overview' && <Overview stats={stats} events={events} invitations={invitations} />}
          {tab === 'families' && <FamiliesTable families={families} onRefresh={load} />}
          {tab === 'invitations' && <InvitationsTable invitations={invitations} invitees={invitees} />}
          {tab === 'users' && <UsersTable users={users} onRefresh={load} />}
          {tab === 'phases' && <PhasesTable users={users} onRefresh={load} phaseVisibility={phaseVisibility} />}
          {tab === 'template' && <TemplateEditor />}
        </>
      )}
    </DashboardLayout>
  )
}

function Overview({ stats, events, invitations }) {
  const cards = [
    ['Total Brides', stats.totalBrides],
    ['Total Grooms', stats.totalGrooms],
    ['Total Families', stats.totalFamilies],
    ['Total Invitees', stats.totalInvitees],
    ['Total Invitations', stats.totalInvitations],
    ['Sent Invitations', stats.sentInvitations],
    ['Pending Invitations', stats.pendingInvitations],
    ['Families Engaged', stats.totalFamiliesInvited],
  ]
  const rsvpCards = [
    ['Attending', stats.attending || 0],
    ['Not Attending', stats.notAttending || 0],
    ['Pending RSVPs', stats.pendingRsvps || 0],
  ]
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
        {cards.map(([label, value]) => (
          <Card key={label} className="p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink/45">{label}</p>
            <p className="font-display text-3xl font-semibold mt-1 text-emerald-deep">{value}</p>
          </Card>
        ))}
      </div>
      
      <h2 className="font-display text-xl font-semibold text-emerald-deep mb-4">RSVP Status</h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-6">
        {rsvpCards.map(([label, value]) => (
          <Card key={label} className="p-4 sm:p-5 border-t-4 border-t-gold">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink/45">{label}</p>
            <p className="font-display text-3xl font-semibold mt-1 text-emerald-deep">{value}</p>
          </Card>
        ))}
      </div>

      <h3 className="font-display text-lg font-semibold text-emerald-deep mb-3">Attending by Event</h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-8">
        {events.map((ev) => {
          const count = (invitations || []).reduce((sum, inv) => {
            const matched = (inv.member_events || []).filter(
              (me) => me.events?.id === ev.id && (me.rsvp_status === 'Confirmed' || me.rsvp_status === 'Attending')
            ).length
            return sum + matched
          }, 0)
          return (
            <Card key={ev.id} className="p-4 sm:p-5 border-t-4 border-t-emerald-deep">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink/45">{ev.event_name} — Attending</p>
              <p className="font-display text-3xl font-semibold mt-1 text-emerald-deep">{count}</p>
            </Card>
          )
        })}
      </div>
      <Card className="p-5 sm:p-6">
        <h2 className="font-display text-xl font-semibold text-emerald-deep mb-4">Wedding events</h2>
        <div className="grid sm:grid-cols-3 gap-4">
          {events.map((e) => (
            <div key={e.id} className="rounded-lg border border-ivory-line p-4">
              <p className="font-semibold text-emerald-deep">{e.event_name}</p>
              <p className="text-xs text-ink/50 mt-1">{new Date(e.event_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {e.event_time}</p>
              <p className="text-xs text-ink/50">{e.venue}</p>
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}

function FamiliesTable({ families, onRefresh }) {
  const { showToast } = useToast()
  const [q, setQ] = useState('')
  const [filterSource, setFilterSource] = useState('all') // 'all' | 'manual' | 'master'
  const [deletingId, setDeletingId] = useState(null)
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, family: null })
  const [splitModal, setSplitModal] = useState({ open: false, family: null, loading: false, splittingId: null, surnames: {} })

  const openSplitModal = async (family) => {
    setSplitModal({ open: true, family: { ...family, members: [] }, loading: true, splittingId: null, surnames: {} })
    const fullFam = await getFamilyWithMembersById(family.id)
    const initialSurnames = {}
    ;(fullFam?.members || []).forEach((m) => {
      const parts = (m.full_name || '').trim().split(/\s+/)
      initialSurnames[m.id] = parts.length > 1 ? parts[parts.length - 1] : (fullFam?.surname || '')
    })
    setSplitModal({ open: true, family: fullFam || family, loading: false, splittingId: null, surnames: initialSurnames })
  }

  const handleSplitMember = async (member) => {
    const targetSurname = (splitModal.surnames[member.id] || '').trim()
    if (!targetSurname) {
      showToast('Please enter a surname for the new family.', 'error')
      return
    }
    setSplitModal((prev) => ({ ...prev, splittingId: member.id }))
    try {
      await splitMemberToNewFamily(member.id, targetSurname)
      showToast(`Moved ${member.full_name} to their own "${targetSurname}" family.`)
      const updatedFam = await getFamilyWithMembersById(splitModal.family.id)
      setSplitModal((prev) => ({ ...prev, family: updatedFam, splittingId: null }))
      onRefresh()
    } catch (err) {
      showToast(`Failed to split member: ${err.message}`, 'error')
      setSplitModal((prev) => ({ ...prev, splittingId: null }))
    }
  }
  
  const manualCount = families.filter(f => f.is_manual || f.manual).length
  const masterCount = families.length - manualCount

  const filtered = families.filter((f) => {
    const isManual = !!(f.is_manual || f.manual)
    if (filterSource === 'manual' && !isManual) return false
    if (filterSource === 'master' && isManual) return false

    return (
      (f.surname || '').toLowerCase().includes(q.toLowerCase()) || 
      (f.hof_its || '').includes(q)
    )
  })

  const handleDeleteSingle = async () => {
    if (!deleteConfirm.family) return
    const fam = deleteConfirm.family
    setDeletingId(fam.id)
    try {
      await deleteFamily(fam.id)
      showToast(`Family "${fam.surname}" has been deleted.`)
      onRefresh()
    } catch (err) {
      showToast(`Failed to delete family: ${err.message}`, 'error')
    } finally {
      setDeletingId(null)
      setDeleteConfirm({ open: false, family: null })
    }
  }

  const handleDeleteAll = async () => {
    if (confirm('⚠️ WARNING: Are you absolutely sure you want to delete ALL families? This will also wipe out all invitees and generated invitations across all accounts! This action cannot be undone.')) {
      try {
        await deleteAllFamilies()
        showToast('All families and associated data have been permanently deleted.', 'error')
        onRefresh()
      } catch (err) {
        showToast(`Failed to delete families: ${err.message}`, 'error')
      }
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3 flex-wrap">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full sm:w-auto">
          <h2 className="font-display text-xl font-semibold text-emerald-deep flex items-center gap-2">
            Families <Badge tone="neutral">{filtered.length}</Badge>
          </h2>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 bg-ivory-soft p-1 rounded-xl border border-ivory-line text-xs font-medium w-full sm:w-auto">
            <button
              onClick={() => setFilterSource('all')}
              className={`px-3 py-1.5 rounded-lg transition-all whitespace-nowrap flex-1 sm:flex-none text-center ${
                filterSource === 'all'
                  ? 'bg-emerald-deep text-white shadow-xs font-semibold'
                  : 'text-ink/60 hover:text-ink hover:bg-white/50'
              }`}
            >
              All ({families.length})
            </button>
            <button
              onClick={() => setFilterSource('manual')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1 whitespace-nowrap flex-1 sm:flex-none ${
                filterSource === 'manual'
                  ? 'bg-emerald-deep text-white shadow-xs font-semibold'
                  : 'text-ink/60 hover:text-ink hover:bg-white/50'
              }`}
            >
              <span>📝 Manual</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                filterSource === 'manual' ? 'bg-white/20 text-white' : 'bg-gold-light text-gold-deep'
              }`}>
                {manualCount}
              </span>
            </button>
            <button
              onClick={() => setFilterSource('master')}
              className={`px-3 py-1.5 rounded-lg transition-all whitespace-nowrap flex-1 sm:flex-none text-center ${
                filterSource === 'master'
                  ? 'bg-emerald-deep text-white shadow-xs font-semibold'
                  : 'text-ink/60 hover:text-ink hover:bg-white/50'
              }`}
            >
              Master ({masterCount})
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          <Input placeholder="Search surname or ITS…" value={q} onChange={(e) => setQ(e.target.value)} className="w-full sm:w-56" />
          <Button variant="ghost" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap" onClick={handleDeleteAll}>
            Delete All Families
          </Button>
        </div>
      </div>
      {filtered.length === 0 ? <EmptyState icon="👪" title="No families found" /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-ink/45 border-b border-ivory-line">
                <th className="py-2 px-2">Surname</th>
                <th className="py-2 px-2">HOF ITS</th>
                <th className="py-2 px-2">Members</th>
                <th className="py-2 px-2">Source</th>
                <th className="py-2 px-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((f) => (
                <tr key={f.id} className="border-b border-ivory-line last:border-0 hover:bg-ivory-soft/30 transition-colors">
                  <td className="py-3 px-2 font-medium text-emerald-deep">{f.surname}</td>
                  <td className="py-3 px-2 font-mono text-xs text-ink/60">
                    {f.hof_its?.startsWith('CUSTOM-') ? 'Custom' : (f.hof_its || '—')}
                  </td>
                  <td className="py-3 px-2">{f.members?.length || 0}</td>
                  <td className="py-3 px-2">
                    {f.is_manual || f.manual ? <Badge tone="default">Manual entry</Badge> : <Badge tone="Sent">Master data</Badge>}
                  </td>
                  <td className="py-3 px-2 text-right space-x-1.5 whitespace-nowrap">
                    {(f.is_manual || f.manual) && (f.members?.length || 0) > 1 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="py-1 px-2.5 text-xs"
                        onClick={() => openSplitModal(f)}
                      >
                        Split
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-wine hover:bg-wine/10 hover:text-wine py-1 px-2.5 text-xs border border-wine/20"
                      onClick={() => setDeleteConfirm({ open: true, family: f })}
                      loading={deletingId === f.id}
                    >
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={deleteConfirm.open}
        onClose={() => setDeleteConfirm({ open: false, family: null })}
        title="Delete Family"
        size="sm"
        footer={
          <div className="flex gap-2 justify-end w-full">
            <Button variant="ghost" onClick={() => setDeleteConfirm({ open: false, family: null })}>
              Cancel
            </Button>
            <Button
              className="bg-rose-600 hover:bg-rose-700 text-white"
              onClick={handleDeleteSingle}
              loading={!!deletingId}
            >
              Delete Family
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink/80 leading-relaxed">
          Are you sure you want to delete the <strong>{deleteConfirm.family?.surname}</strong> family ({deleteConfirm.family?.members?.length || 0} member{deleteConfirm.family?.members?.length !== 1 ? 's' : ''})?
        </p>
        <p className="text-xs text-ink/50 mt-2">
          This will permanently remove this family, its members, and any associated invitee records.
        </p>
      </Modal>

      <Modal
        open={splitModal.open}
        onClose={() => setSplitModal({ open: false, family: null, loading: false, splittingId: null, surnames: {} })}
        title={`Split Members — ${splitModal.family?.surname || ''} Family`}
        size="md"
        footer={
          <Button variant="ghost" onClick={() => setSplitModal({ open: false, family: null, loading: false, splittingId: null, surnames: {} })}>
            Close
          </Button>
        }
      >
        {splitModal.loading ? (
          <div className="flex items-center gap-2 text-sm text-ink/50 py-6"><Spinner className="h-4 w-4" /> Loading members…</div>
        ) : (splitModal.family?.members || []).length <= 1 ? (
          <p className="text-sm text-ink/60 py-4">This family now has only 1 member and does not need splitting.</p>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-ink/60">
              Move any unrelated person out into their own separate custom family. Existing invitee records and RSVPs stay intact.
            </p>
            <div className="divide-y divide-ivory-line border border-ivory-line rounded-xl overflow-hidden">
              {(splitModal.family?.members || []).map((m) => (
                <div key={m.id} className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <div className="font-medium text-sm text-ink">{m.full_name}</div>
                    <div className="text-xs font-mono text-ink/50">{m.mobile || 'No mobile'}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={splitModal.surnames[m.id] || ''}
                      onChange={(e) =>
                        setSplitModal((prev) => ({
                          ...prev,
                          surnames: { ...prev.surnames, [m.id]: e.target.value },
                        }))
                      }
                      placeholder="New surname"
                      className="w-32 text-xs h-8"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      loading={splitModal.splittingId === m.id}
                      onClick={() => handleSplitMember(m)}
                      className="whitespace-nowrap text-xs"
                    >
                      Move to Own Family
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </Card>
  )
}

function InvitationsTable({ invitations = [], invitees = [] }) {
  const [q, setQ] = useState('')
  const [filterType, setFilterType] = useState('all') // 'all' | 'added' | 'sent' | 'confirmation' | 'rsvp'
  const [confStatusFilter, setConfStatusFilter] = useState('pending') // 'pending' | 'confirmed' | 'declined' | 'all'

  const query = q.trim().toLowerCase()
  const sentStatuses = ['Sent', 'WhatsApp Opened', 'RSVP Sent', 'RSVPed']

  // Precompute deduplicated member-wise confirmation records (matches Overview RSVP Status)
  const confirmationMembers = summarizeSentConfirmationMembers(invitations)

  const confCounts = confirmationMembers.reduce(
    (acc, m) => {
      acc.all++
      if (m.status === 'Pending') acc.pending++
      else if (m.status === 'Confirmed') acc.confirmed++
      else if (m.status === 'Declined') acc.declined++
      return acc
    },
    { all: 0, pending: 0, confirmed: 0, declined: 0 }
  )

  const filteredConfMembers = confirmationMembers.filter((m) => {
    const matchesQuery =
      !query ||
      m.fullName.toLowerCase().includes(query) ||
      m.surname.toLowerCase().includes(query) ||
      m.mobile.includes(query) ||
      m.recipientName.toLowerCase().includes(query) ||
      m.recipientMobile.includes(query) ||
      m.invitedBy.toLowerCase().includes(query)
    if (!matchesQuery) return false

    if (confStatusFilter === 'pending') return m.status === 'Pending'
    if (confStatusFilter === 'confirmed') return m.status === 'Confirmed'
    if (confStatusFilter === 'declined') return m.status === 'Declined'
    return true
  })

  // 1. Filtered Invitations (Families where card/invitation has been created)
  const filteredInvs = invitations.filter((i) => {
    const matchesQuery =
      !query ||
      (i.surname || '').toLowerCase().includes(query) ||
      (i.recipient_mobile || '').includes(query) ||
      (i.recipient_name || '').toLowerCase().includes(query) ||
      (i.invitee_names || '').toLowerCase().includes(query) ||
      (i.invited_by || '').toLowerCase().includes(query)
    if (!matchesQuery) return false

    if (filterType === 'sent') {
      return sentStatuses.includes(i.status)
    }
    if (filterType === 'rsvp') {
      return ['RSVP Sent', 'RSVPed'].includes(i.status)
    }
    return true
  })

  // 2. Filtered Added Invitees (Phase 1 individuals added across couples)
  const filteredInvitees = invitees.filter((inv) => {
    const matchesQuery = !query || 
      (inv.full_name || '').toLowerCase().includes(query) || 
      (inv.surname || '').toLowerCase().includes(query) || 
      (inv.member_its || '').includes(query) || 
      (inv.hof_its || '').includes(query) || 
      (inv.mobile || '').includes(query) || 
      (inv.users?.display_name || '').toLowerCase().includes(query)
    if (!matchesQuery) return false

    if (filterType === 'added') {
      // In Phase 1 or not yet sent
      return !['Sent', 'WhatsApp Opened', 'RSVP Sent', 'RSVPed'].includes(inv.invitation_status)
    }
    if (filterType === 'sent') {
      return ['Sent', 'WhatsApp Opened', 'RSVP Sent', 'RSVPed'].includes(inv.invitation_status)
    }
    if (filterType === 'rsvp') {
      return ['RSVP Sent', 'RSVPed', 'Confirmed', 'Attending', 'Declined', 'Not Attending'].includes(inv.invitation_status) ||
             (inv.invitation_member_events || []).some(me => me.rsvp_status && me.rsvp_status !== 'Pending')
    }
    return true
  })

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-col gap-4 mb-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-emerald-deep">
              {filterType === 'added'
                ? `Added Invitees (${filteredInvitees.length})`
                : filterType === 'confirmation'
                ? `Member Confirmations (${filteredConfMembers.length})`
                : `Invitations & Invitees (${filterType === 'all' ? invitations.length : filteredInvs.length})`}
            </h2>
            <p className="text-xs text-ink/50 mt-0.5">Filter by invitation lifecycle stage: newly added, invitation sent, confirmation, or RSVP sent.</p>
          </div>

          <Input 
            placeholder="Search name, ITS, mobile…" 
            value={q} 
            onChange={(e) => setQ(e.target.value)} 
            className="w-full sm:w-64 text-xs h-9" 
          />
        </div>

        {/* Filter Pills */}
        <div className="grid grid-cols-2 sm:inline-flex sm:flex-wrap bg-ivory-soft p-1.5 sm:p-1 rounded-xl border border-ivory-line text-[11px] sm:text-xs font-medium gap-1.5 sm:gap-1 self-stretch sm:self-start">
          <button
            onClick={() => setFilterType('all')}
            className={`col-span-2 sm:col-span-1 px-3 py-2 sm:py-1.5 rounded-lg transition text-center whitespace-nowrap ${
              filterType === 'all' ? 'bg-emerald-deep text-white shadow-sm' : 'text-ink/65 hover:text-ink hover:bg-white/60'
            }`}
          >
            All Invitations
          </button>
          <button
            onClick={() => setFilterType('added')}
            className={`px-2.5 py-2 sm:py-1.5 rounded-lg transition text-center whitespace-nowrap ${
              filterType === 'added' ? 'bg-emerald-deep text-white shadow-sm' : 'text-ink/65 hover:text-ink hover:bg-white/60'
            }`}
          >
            📝 Added<span className="hidden sm:inline"> Invitees</span> ({invitees.filter(i => !sentStatuses.includes(i.invitation_status)).length})
          </button>
          <button
            onClick={() => setFilterType('sent')}
            className={`px-2.5 py-2 sm:py-1.5 rounded-lg transition text-center whitespace-nowrap ${
              filterType === 'sent' ? 'bg-emerald-deep text-white shadow-sm' : 'text-ink/65 hover:text-ink hover:bg-white/60'
            }`}
          >
            📤 <span className="hidden sm:inline">Invitation </span>Sent ({confCounts.all})
          </button>
          <button
            onClick={() => setFilterType('confirmation')}
            className={`px-2.5 py-2 sm:py-1.5 rounded-lg transition text-center whitespace-nowrap ${
              filterType === 'confirmation' ? 'bg-emerald-deep text-white shadow-sm' : 'text-ink/65 hover:text-ink hover:bg-white/60'
            }`}
          >
            ⏳ Confirmation ({confCounts.pending} Pending)
          </button>
          <button
            onClick={() => setFilterType('rsvp')}
            className={`px-2.5 py-2 sm:py-1.5 rounded-lg transition text-center whitespace-nowrap ${
              filterType === 'rsvp' ? 'bg-emerald-deep text-white shadow-sm' : 'text-ink/65 hover:text-ink hover:bg-white/60'
            }`}
          >
            ✉️ RSVP Sent ({invitations.filter(i => ['RSVP Sent', 'RSVPed'].includes(i.status)).length})
          </button>
        </div>
      </div>

      {filterType === 'confirmation' && (
        <div className="mb-5 rounded-xl border border-ivory-line bg-ivory-soft/60 p-3">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-[11px] sm:text-xs font-medium w-full">
            <button
              onClick={() => setConfStatusFilter('pending')}
              className={`px-3 py-2 sm:py-1.5 rounded-lg border transition text-center whitespace-nowrap ${
                confStatusFilter === 'pending'
                  ? 'bg-amber-100 border-amber-300 text-amber-950 font-semibold shadow-2xs'
                  : 'bg-white border-ivory-line text-ink/70 hover:text-ink'
              }`}
            >
              ⏳ Pending ({confCounts.pending})
            </button>
            <button
              onClick={() => setConfStatusFilter('confirmed')}
              className={`px-3 py-2 sm:py-1.5 rounded-lg border transition text-center whitespace-nowrap ${
                confStatusFilter === 'confirmed'
                  ? 'bg-emerald-soft border-emerald-deep/30 text-emerald-deep font-semibold shadow-2xs'
                  : 'bg-white border-ivory-line text-ink/70 hover:text-ink'
              }`}
            >
              ✓ Confirmed ({confCounts.confirmed})
            </button>
            <button
              onClick={() => setConfStatusFilter('declined')}
              className={`px-3 py-2 sm:py-1.5 rounded-lg border transition text-center whitespace-nowrap ${
                confStatusFilter === 'declined'
                  ? 'bg-rose-100 border-rose-300 text-rose-800 font-semibold shadow-2xs'
                  : 'bg-white border-ivory-line text-ink/70 hover:text-ink'
              }`}
            >
              ✕ Declined ({confCounts.declined})
            </button>
            <button
              onClick={() => setConfStatusFilter('all')}
              className={`px-3 py-2 sm:py-1.5 rounded-lg border transition text-center whitespace-nowrap ${
                confStatusFilter === 'all'
                  ? 'bg-emerald-deep border-emerald-deep text-white font-semibold shadow-2xs'
                  : 'bg-white border-ivory-line text-ink/70 hover:text-ink'
              }`}
            >
              All Members ({confCounts.all})
            </button>
          </div>
        </div>
      )}

      {filterType === 'added' ? (
        /* Table of Individual Added Invitees (Phase 1) */
        filteredInvitees.length === 0 ? (
          <EmptyState icon="📝" title="No added invitees match" description="When couples add guests in Phase 1, they will appear here even before an invitation card is sent." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink/45 border-b border-ivory-line bg-ivory-soft/40">
                  <th className="py-2.5 px-3">Member Name</th>
                  <th className="py-2.5 px-3">Family / HOF</th>
                  <th className="py-2.5 px-3">ITS</th>
                  <th className="py-2.5 px-3">Mobile</th>
                  <th className="py-2.5 px-3">Added By</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Added On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-line">
                {filteredInvitees.map((m) => (
                  <tr key={m.id} className="hover:bg-ivory-soft/30 transition">
                    <td className="py-3 px-3 font-medium text-ink">
                      <div>{m.full_name}</div>
                      {m.relationship && <div className="text-[11px] text-ink/45">{m.relationship}</div>}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-emerald-deep">{m.surname} Family</div>
                      <div className="text-[11px] font-mono text-ink/40">
                        {m.hof_its?.startsWith('CUSTOM-') ? 'Custom Family' : `HOF: ${m.hof_its}`}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-ink/70">
                      {m.member_its?.startsWith('CUSTOM-') ? 'Custom' : m.member_its}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs">{m.mobile || '—'}</td>
                    <td className="py-3 px-3 font-medium text-emerald-deep">
                      {m.users?.display_name || m.users?.username || 'Couple'}
                    </td>
                    <td className="py-3 px-3">
                      <Badge tone={m.invitation_status}>{m.invitation_status || 'Added'}</Badge>
                    </td>
                    <td className="py-3 px-3 text-xs text-ink/50">
                      {new Date(m.created_at).toLocaleDateString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filterType === 'confirmation' ? (
        /* Member-wise Table of Confirmations (Phase 3) */
        filteredConfMembers.length === 0 ? (
          <EmptyState icon="⏳" title="No member confirmations match" description="Members from sent invitations will appear here so you can track who is pending, confirmed, or declined." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink/45 border-b border-ivory-line bg-ivory-soft/40">
                  <th className="py-2.5 px-3">Member Name</th>
                  <th className="py-2.5 px-3">Family</th>
                  <th className="py-2.5 px-3">Events</th>
                  <th className="py-2.5 px-3">Invited By</th>
                  <th className="py-2.5 px-3">Contact / Recipient</th>
                  <th className="py-2.5 px-3">Confirmation</th>
                  <th className="py-2.5 px-3">Sent On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-line">
                {filteredConfMembers.map((m) => (
                  <tr key={m.key} className="hover:bg-ivory-soft/30 transition">
                    <td className="py-3 px-3 font-medium text-ink">{m.fullName}</td>
                    <td className="py-3 px-3 text-emerald-deep font-medium">{m.surname}</td>
                    <td className="py-3 px-3 text-xs text-ink/75">
                      {m.events.map((ev) => ev.name).join(', ')}
                    </td>
                    <td className="py-3 px-3 font-medium text-emerald-deep">{m.invitedBy}</td>
                    <td className="py-3 px-3">
                      <div className="font-mono text-xs">{m.mobile || m.recipientMobile || '—'}</div>
                      {!m.mobile && m.recipientName && (
                        <div className="text-[11px] text-ink/45">Via {m.recipientName}</div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <Badge tone={m.status}>{m.status}</Badge>
                      {m.status === 'Confirmed' && m.pendingCount > 0 && (
                        <div className="text-[10px] text-amber-800 mt-1">{m.pendingCount} event pending</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-ink/50">
                      {m.createdAt ? new Date(m.createdAt).toLocaleDateString('en-IN') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        /* Table of Invitations (Phase 2 & 4) */
        filteredInvs.length === 0 ? (
          <EmptyState icon="✉" title="No invitations match" description="Invitations created by couples or TNC will appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink/45 border-b border-ivory-line bg-ivory-soft/40">
                  <th className="py-2.5 px-3">Family</th>
                  <th className="py-2.5 px-3">Members</th>
                  <th className="py-2.5 px-3">Events</th>
                  <th className="py-2.5 px-3">Invited By</th>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-line">
                {filteredInvs.map((i) => (
                  <tr key={i.id} className="hover:bg-ivory-soft/30 transition">
                    <td className="py-3 px-3 font-medium text-ink">{i.surname}</td>
                    <td className="py-3 px-3">{i.invitee_ids.length}</td>
                    <td className="py-3 px-3 text-xs">{i.event_names}</td>
                    <td className="py-3 px-3 font-medium text-emerald-deep">{i.invited_by}</td>
                    <td className="py-3 px-3">
                      <div>{i.recipient_name}</div>
                      <div className="text-[11px] font-mono text-ink/45">{i.recipient_mobile}</div>
                    </td>
                    <td className="py-3 px-3"><Badge tone={i.status}>{i.status}</Badge></td>
                    <td className="py-3 px-3 text-xs text-ink/50">{new Date(i.created_at).toLocaleDateString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </Card>
  )
}

function UsersTable({ users, onRefresh }) {
  const { showToast } = useToast()
  const brides = users.filter((u) => u.role === 'bride')
  const grooms = users.filter((u) => u.role === 'groom')
  const tncUsers = users.filter((u) => u.role === 'tnc')
  
  const [confirmState, setConfirmState] = useState({ open: false, title: '', message: '', action: null, isDanger: false })

  const handleReset = (u) => {
    setConfirmState({
      open: true,
      title: 'Reset All Data',
      message: `Are you sure you want to reset ALL data for ${u.display_name}? This will permanently delete all their invitees and generated invitations.`,
      isDanger: true,
      action: async () => {
        try {
          await resetUserData(u.id)
          showToast(`Successfully reset all data for ${u.display_name}`)
          onRefresh()
        } catch (err) {
          showToast(`Failed to reset data: ${err.message}`, 'error')
        }
      }
    })
  }

  const handlePhaseReset = (u, phase, label, message) => {
    setConfirmState({
      open: true,
      title: `Reset ${label}`,
      message: `Are you sure you want to reset ${label.toLowerCase()} for ${u.display_name}? ${message}`,
      isDanger: true,
      action: async () => {
        try {
          await resetUserPhaseData(u.id, phase)
          showToast(`Successfully reset ${label.toLowerCase()} for ${u.display_name}`)
          onRefresh()
        } catch (err) {
          showToast(`Failed to reset: ${err.message}`, 'error')
        }
      }
    })
  }

  const handleBulkReset = (usersList, roleLabel) => {
    setConfirmState({
      open: true,
      title: `Bulk Reset Data`,
      message: `Are you REALLY sure you want to reset ALL data for ALL ${roleLabel}s? This cannot be undone and will delete all their invitees and generated invitations.`,
      isDanger: true,
      action: async () => {
        try {
          await Promise.all(usersList.map(u => resetUserData(u.id)))
          showToast(`Successfully reset data for all ${roleLabel}s`)
          onRefresh()
        } catch (err) {
          showToast(`Failed bulk reset: ${err.message}`, 'error')
        }
      }
    })
  }

  const handleBulkPhaseReset = (usersList, roleLabel, phase, label, message) => {
    setConfirmState({
      open: true,
      title: `Bulk Reset ${label}`,
      message: `Are you sure you want to reset ${label.toLowerCase()} for ALL ${roleLabel}s? ${message}`,
      isDanger: true,
      action: async () => {
        try {
          await Promise.all(usersList.map(u => resetUserPhaseData(u.id, phase)))
          showToast(`Successfully reset ${label.toLowerCase()} for all ${roleLabel}s`)
          onRefresh()
        } catch (err) {
          showToast(`Failed bulk reset: ${err.message}`, 'error')
        }
      }
    })
  }

  const renderUserItem = (u) => (
    <li key={u.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-medium truncate max-w-[150px] xl:max-w-xs block" title={u.display_name}>{u.display_name}</span>
        <span className="font-mono text-[10px] text-ink/45 bg-ivory-line/30 px-1.5 py-0.5 rounded shrink-0">{u.username}</span>
      </div>
      <div className="flex items-center shadow-sm rounded-md overflow-hidden border border-wine/20">
        <button className="text-[10px] font-bold text-wine hover:bg-wine/10 px-2 py-1.5 border-r border-wine/20 transition-colors" onClick={() => handlePhaseReset(u, 1, 'Phase 1 (Invitees)', 'This will permanently delete all invitees and invitations.')} title="Reset Phase 1 (Invitees)">P1</button>
        <button className="text-[10px] font-bold text-wine hover:bg-wine/10 px-2 py-1.5 border-r border-wine/20 transition-colors" onClick={() => handlePhaseReset(u, 2, 'Phase 2 & 3 (Invitations & Confirmations)', 'This will delete generated invitations, but keep the invitee list intact.')} title="Reset Phase 2 & 3 (Invitations)">P2/3</button>
        <button className="text-[10px] font-bold text-wine hover:bg-wine/10 px-2 py-1.5 border-r border-wine/20 transition-colors" onClick={() => handlePhaseReset(u, 3, 'Phase 4 (RSVPs)', 'This will reset all RSVP statuses to "Pending".')} title="Reset Phase 4 (RSVPs)">P4</button>
        <button className="text-[10px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 px-2 py-1.5 transition-colors" onClick={() => handleReset(u)} title="Reset All Data">ALL</button>
      </div>
    </li>
  )

  return (
    <div className="grid lg:grid-cols-2 gap-5">
      <Card className="p-0 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-ivory-line bg-ivory-soft/50 flex flex-col gap-3">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h2 className="font-display text-xl font-semibold text-emerald-deep flex items-center gap-2">
              Bride Accounts <Badge tone="neutral">{brides.length}</Badge>
            </h2>
            <button className="flex items-center border border-rose-200/60 rounded bg-white shadow-sm overflow-hidden hover:bg-rose-50 transition-colors px-2.5 py-1 text-rose-600 font-medium text-xs whitespace-nowrap" onClick={() => handleBulkReset(brides, 'Bride')}>
              <span className="mr-1.5">⚠️</span> Reset All Data
            </button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(brides, 'Bride', 1, 'Phase 1 (Invitees)', 'This will permanently delete all invitees and invitations for all brides.')}>
              Reset All P1
            </Button>
            <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(brides, 'Bride', 2, 'Phase 2 & 3 (Invitations)', 'This will delete generated invitations for all brides, but keep their invitee lists intact.')}>
              Reset All P2 & P3
            </Button>
            <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(brides, 'Bride', 3, 'Phase 4 (RSVPs)', 'This will reset all RSVP statuses to "Pending" for all brides.')}>
              Reset All P4
            </Button>
          </div>
        </div>
        <ul className="divide-y divide-ivory-line px-5 sm:px-6">
          {brides.map(renderUserItem)}
        </ul>
      </Card>
      <Card className="p-0 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-ivory-line bg-ivory-soft/50 flex flex-col gap-3">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <h2 className="font-display text-xl font-semibold text-emerald-deep flex items-center gap-2">
              Groom Accounts <Badge tone="neutral">{grooms.length}</Badge>
            </h2>
            <button className="flex items-center border border-rose-200/60 rounded bg-white shadow-sm overflow-hidden hover:bg-rose-50 transition-colors px-2.5 py-1 text-rose-600 font-medium text-xs whitespace-nowrap" onClick={() => handleBulkReset(grooms, 'Groom')}>
              <span className="mr-1.5">⚠️</span> Reset All Data
            </button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(grooms, 'Groom', 1, 'Phase 1 (Invitees)', 'This will permanently delete all invitees and invitations for all grooms.')}>
              Reset All P1
            </Button>
            <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(grooms, 'Groom', 2, 'Phase 2 & 3 (Invitations)', 'This will delete generated invitations for all grooms, but keep their invitee lists intact.')}>
              Reset All P2 & P3
            </Button>
            <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(grooms, 'Groom', 3, 'Phase 4 (RSVPs)', 'This will reset all RSVP statuses to "Pending" for all grooms.')}>
              Reset All P4
            </Button>
          </div>
        </div>
        <ul className="divide-y divide-ivory-line px-5 sm:px-6">
          {grooms.map(renderUserItem)}
        </ul>
      </Card>

      {tncUsers.length > 0 && (
        <Card className="p-0 overflow-hidden lg:col-span-2">
          <div className="p-4 sm:p-5 border-b border-ivory-line bg-ivory-soft/50 flex flex-col gap-3">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h2 className="font-display text-xl font-semibold text-emerald-deep flex items-center gap-2">
                TNC Committee Accounts <Badge tone="neutral">{tncUsers.length}</Badge>
              </h2>
              <button className="flex items-center border border-rose-200/60 rounded bg-white shadow-sm overflow-hidden hover:bg-rose-50 transition-colors px-2.5 py-1 text-rose-600 font-medium text-xs whitespace-nowrap" onClick={() => handleBulkReset(tncUsers, 'TNC')}>
                <span className="mr-1.5">⚠️</span> Reset All TNC Data
              </button>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(tncUsers, 'TNC', 1, 'Phase 1 (Guests)', 'This will permanently delete all guests and invitations for TNC.')}>
                Reset All P1 (Guests)
              </Button>
              <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(tncUsers, 'TNC', 2, 'Phase 2 (Invitations)', 'This will delete generated invitations for TNC, but keep the guest list intact.')}>
                Reset All P2 (Invitations)
              </Button>
              <Button variant="ghost" size="sm" className="text-wine border border-wine/20 hover:bg-wine/5 whitespace-nowrap text-xs py-1 px-2 h-auto bg-white shadow-sm" onClick={() => handleBulkPhaseReset(tncUsers, 'TNC', 3, 'Phase 3 (RSVPs)', 'This will reset all RSVP statuses to "Pending" for TNC.')}>
                Reset All P3 (RSVPs)
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-ivory-line px-5 sm:px-6">
            {tncUsers.map(renderUserItem)}
          </ul>
        </Card>
      )}

      <Modal 
        open={confirmState.open} 
        onClose={() => setConfirmState({ ...confirmState, open: false })} 
        title={confirmState.title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmState({ ...confirmState, open: false })}>Cancel</Button>
            <Button 
              variant={confirmState.isDanger ? 'primary' : 'primary'} 
              className={confirmState.isDanger ? 'bg-rose-600 hover:bg-rose-700 text-white' : ''}
              onClick={() => {
                confirmState.action?.()
                setConfirmState({ ...confirmState, open: false })
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink/70 leading-relaxed">{confirmState.message}</p>
      </Modal>
    </div>
  )
}

function PhasesTable({ users, onRefresh, phaseVisibility }) {
  const { showToast } = useToast()
  const brides = users.filter((u) => u.role === 'bride')
  const grooms = users.filter((u) => u.role === 'groom')
  const admin = users.find((u) => u.role === 'admin')
  
  const [confirmState, setConfirmState] = useState({ open: false, title: '', message: '', action: null, isDanger: false })

  const handleGlobalRsvpToggle = async () => {
    if (!admin) return
    const newValue = !(admin.can_send_rsvps !== false)
    try {
      await updateUserPermissions(admin.id, { can_send_rsvps: newValue })
      showToast(`Public RSVP Form is now ${newValue ? 'OPEN' : 'CLOSED'}`)
      onRefresh()
    } catch (err) {
      showToast(`Failed to update global setting: ${err.message}`, 'error')
    }
  }

  const handleGlobalPhaseVisibilityToggle = async (phase) => {
    const field = `phase_${phase}_visible`
    const newValue = !phaseVisibility[field]
    try {
      await setGlobalPhaseVisibility({ [field]: newValue })
      showToast(`Phase ${phase} is now ${newValue ? 'VISIBLE' : 'HIDDEN'} on Bride/Groom Dashboards`)
      onRefresh()
    } catch (err) {
      showToast(`Failed to update visibility: ${err.message}`, 'error')
    }
  }

  const handleToggle = (u, field) => {
    const newValue = !u[field]
    
    let featureName = 'Feature'
    if (field === 'can_add_invitees') featureName = 'Add Invitees'
    if (field === 'can_send_invitations') featureName = 'Send Invitations'
    if (field === 'can_send_rsvps') featureName = 'Send RSVPs'
    
    if (newValue === false) {
      setConfirmState({
        open: true,
        title: `Lock ${featureName}`,
        message: `Are you sure you want to lock the "${featureName}" feature for ${u.display_name}? They will instantly lose access to this feature.`,
        isDanger: true,
        action: async () => {
          await performToggle(u.id, field, newValue, u.display_name, featureName)
        }
      })
      return
    }

    performToggle(u.id, field, newValue, u.display_name, featureName)
  }

  const performToggle = async (userId, field, newValue, displayName, featureName) => {
    try {
      await updateUserPermissions(userId, { [field]: newValue })
      showToast(`${featureName} for ${displayName} is now ${newValue ? 'Enabled' : 'Disabled'}`)
      onRefresh()
    } catch (err) {
      showToast(`Failed to update permissions: ${err.message}`, 'error')
    }
  }

  const handleBulkToggle = (usersList, roleLabel, field, newValue) => {
    let featureName = 'Feature'
    if (field === 'can_add_invitees') featureName = 'Add Invitees'
    if (field === 'can_send_invitations') featureName = 'Send Invitations'
    if (field === 'can_send_rsvps') featureName = 'Send RSVPs'
    
    setConfirmState({
      open: true,
      title: `Bulk ${newValue ? 'Unlock' : 'Lock'} ${featureName}`,
      message: `Are you sure you want to ${newValue ? 'unlock' : 'lock'} the "${featureName}" feature for ALL ${roleLabel}s?`,
      isDanger: !newValue,
      action: async () => {
        try {
          for (const u of usersList) {
            await updateUserPermissions(u.id, { [field]: newValue })
          }
          showToast(`Successfully updated ${featureName} for all ${roleLabel}s`)
          onRefresh()
        } catch (err) {
          showToast(`Failed bulk update: ${err.message}`, 'error')
        }
      }
    })
  }

  const renderUserItem = (u) => (
    <li key={u.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-medium truncate max-w-[150px] xl:max-w-[200px] block" title={u.display_name}>{u.display_name}</span>
        <span className="font-mono text-[10px] text-ink/45 bg-ivory-line/30 px-1.5 py-0.5 rounded shrink-0">{u.username}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3 xl:gap-4">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input 
            type="checkbox" 
            checked={u.can_add_invitees !== false} 
            onChange={() => handleToggle(u, 'can_add_invitees')}
            className="rounded border-ivory-line text-emerald focus:ring-emerald cursor-pointer shrink-0"
          />
          <span className="text-xs text-ink/70 whitespace-nowrap">Add Invitees</span>
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input 
            type="checkbox" 
            checked={u.can_send_invitations !== false} 
            onChange={() => handleToggle(u, 'can_send_invitations')}
            className="rounded border-ivory-line text-emerald focus:ring-emerald cursor-pointer shrink-0"
          />
          <span className="text-xs text-ink/70 whitespace-nowrap">Send Invites</span>
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input 
            type="checkbox" 
            checked={u.can_send_rsvps !== false} 
            onChange={() => handleToggle(u, 'can_send_rsvps')}
            className="rounded border-ivory-line text-emerald focus:ring-emerald cursor-pointer shrink-0"
          />
          <span className="text-xs text-ink/70 whitespace-nowrap">Send RSVPs</span>
        </label>
      </div>
    </li>
  )

  return (
    <>
      <Card className="p-5 sm:p-6 mb-6">
        <h2 className="font-display text-xl font-semibold text-emerald-deep mb-2">Global Settings</h2>
        <p className="text-sm text-ink/60 mb-5">These settings affect the entire platform.</p>
        <div className="flex items-center justify-between p-4 border border-ivory-line rounded-lg bg-ivory-soft/30">
          <div>
            <p className="font-medium text-emerald-deep">Accept Public RSVPs</p>
            <p className="text-xs text-ink/60 mt-1">If closed, guests will not be able to submit their RSVP response via the shared link.</p>
          </div>
          {admin && (
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" className="sr-only peer" checked={admin.can_send_rsvps !== false} onChange={handleGlobalRsvpToggle} />
              <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald"></div>
            </label>
          )}
        </div>
        <div className="flex items-center justify-between p-4 border border-ivory-line rounded-lg bg-ivory-soft/30 mt-3">
          <div>
            <p className="font-medium text-emerald-deep">Phase 1: Planning Visibility</p>
            <p className="text-xs text-ink/60 mt-1">If hidden, brides/grooms will not see the Address Book and Planning sections.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" className="sr-only peer" checked={phaseVisibility?.phase_1_visible !== false} onChange={() => handleGlobalPhaseVisibilityToggle(1)} />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald"></div>
          </label>
        </div>
        <div className="flex items-center justify-between p-4 border border-ivory-line rounded-lg bg-ivory-soft/30 mt-3">
          <div>
            <p className="font-medium text-emerald-deep">Phase 2 & 3: Invitations & Confirmations Visibility</p>
            <p className="text-xs text-ink/60 mt-1">If hidden, brides/grooms will not see the Send Invitations sections.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" className="sr-only peer" checked={phaseVisibility?.phase_2_visible !== false} onChange={() => handleGlobalPhaseVisibilityToggle(2)} />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald"></div>
          </label>
        </div>
        <div className="flex items-center justify-between p-4 border border-ivory-line rounded-lg bg-ivory-soft/30 mt-3">
          <div>
            <p className="font-medium text-emerald-deep">Phase 4: RSVPs Visibility</p>
            <p className="text-xs text-ink/60 mt-1">If hidden, brides/grooms will not see the RSVP status on their dashboard.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" className="sr-only peer" checked={phaseVisibility?.phase_3_visible !== false} onChange={() => handleGlobalPhaseVisibilityToggle(3)} />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald"></div>
          </label>
        </div>
      </Card>
      
      <div className="grid lg:grid-cols-2 gap-5">
      <Card className="p-0 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-ivory-line bg-ivory-soft/50">
          <div className="flex flex-col gap-3">
            <h2 className="font-display text-xl font-semibold text-emerald-deep flex items-center gap-2">
              Bride Accounts <Badge tone="neutral">{brides.length}</Badge>
            </h2>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <div className="flex items-center border border-ivory-line rounded bg-white shadow-sm overflow-hidden whitespace-nowrap shrink-0">
                <span className="px-2 py-1 text-ink/70 font-medium border-r border-ivory-line bg-ivory-soft">Add Invitees:</span>
                <button className="px-2 py-1 hover:bg-emerald-soft text-emerald-deep font-medium transition-colors" onClick={() => handleBulkToggle(brides, 'Bride', 'can_add_invitees', true)}>Unlock</button>
                <div className="w-px h-4 bg-ivory-line"></div>
                <button className="px-2 py-1 hover:bg-rose-50 text-rose-600 font-medium transition-colors" onClick={() => handleBulkToggle(brides, 'Bride', 'can_add_invitees', false)}>Lock</button>
              </div>
              <div className="flex items-center border border-ivory-line rounded bg-white shadow-sm overflow-hidden whitespace-nowrap shrink-0">
                <span className="px-2 py-1 text-ink/70 font-medium border-r border-ivory-line bg-ivory-soft">Send Invites:</span>
                <button className="px-2 py-1 hover:bg-emerald-soft text-emerald-deep font-medium transition-colors" onClick={() => handleBulkToggle(brides, 'Bride', 'can_send_invitations', true)}>Unlock</button>
                <div className="w-px h-4 bg-ivory-line"></div>
                <button className="px-2 py-1 hover:bg-rose-50 text-rose-600 font-medium transition-colors" onClick={() => handleBulkToggle(brides, 'Bride', 'can_send_invitations', false)}>Lock</button>
              </div>
              <div className="flex items-center border border-ivory-line rounded bg-white shadow-sm overflow-hidden whitespace-nowrap shrink-0">
                <span className="px-2 py-1 text-ink/70 font-medium border-r border-ivory-line bg-ivory-soft">Send RSVPs:</span>
                <button className="px-2 py-1 hover:bg-emerald-soft text-emerald-deep font-medium transition-colors" onClick={() => handleBulkToggle(brides, 'Bride', 'can_send_rsvps', true)}>Unlock</button>
                <div className="w-px h-4 bg-ivory-line"></div>
                <button className="px-2 py-1 hover:bg-rose-50 text-rose-600 font-medium transition-colors" onClick={() => handleBulkToggle(brides, 'Bride', 'can_send_rsvps', false)}>Lock</button>
              </div>
            </div>
          </div>
        </div>
        <ul className="divide-y divide-ivory-line px-5 sm:px-6">
          {brides.map(renderUserItem)}
        </ul>
      </Card>
      <Card className="p-0 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-ivory-line bg-ivory-soft/50">
          <div className="flex flex-col gap-3">
            <h2 className="font-display text-xl font-semibold text-emerald-deep flex items-center gap-2">
              Groom Accounts <Badge tone="neutral">{grooms.length}</Badge>
            </h2>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <div className="flex items-center border border-ivory-line rounded bg-white shadow-sm overflow-hidden whitespace-nowrap shrink-0">
                <span className="px-2 py-1 text-ink/70 font-medium border-r border-ivory-line bg-ivory-soft">Add Invitees:</span>
                <button className="px-2 py-1 hover:bg-emerald-soft text-emerald-deep font-medium transition-colors" onClick={() => handleBulkToggle(grooms, 'Groom', 'can_add_invitees', true)}>Unlock</button>
                <div className="w-px h-4 bg-ivory-line"></div>
                <button className="px-2 py-1 hover:bg-rose-50 text-rose-600 font-medium transition-colors" onClick={() => handleBulkToggle(grooms, 'Groom', 'can_add_invitees', false)}>Lock</button>
              </div>
              <div className="flex items-center border border-ivory-line rounded bg-white shadow-sm overflow-hidden whitespace-nowrap shrink-0">
                <span className="px-2 py-1 text-ink/70 font-medium border-r border-ivory-line bg-ivory-soft">Send Invites:</span>
                <button className="px-2 py-1 hover:bg-emerald-soft text-emerald-deep font-medium transition-colors" onClick={() => handleBulkToggle(grooms, 'Groom', 'can_send_invitations', true)}>Unlock</button>
                <div className="w-px h-4 bg-ivory-line"></div>
                <button className="px-2 py-1 hover:bg-rose-50 text-rose-600 font-medium transition-colors" onClick={() => handleBulkToggle(grooms, 'Groom', 'can_send_invitations', false)}>Lock</button>
              </div>
              <div className="flex items-center border border-ivory-line rounded bg-white shadow-sm overflow-hidden whitespace-nowrap shrink-0">
                <span className="px-2 py-1 text-ink/70 font-medium border-r border-ivory-line bg-ivory-soft">Send RSVPs:</span>
                <button className="px-2 py-1 hover:bg-emerald-soft text-emerald-deep font-medium transition-colors" onClick={() => handleBulkToggle(grooms, 'Groom', 'can_send_rsvps', true)}>Unlock</button>
                <div className="w-px h-4 bg-ivory-line"></div>
                <button className="px-2 py-1 hover:bg-rose-50 text-rose-600 font-medium transition-colors" onClick={() => handleBulkToggle(grooms, 'Groom', 'can_send_rsvps', false)}>Lock</button>
              </div>
            </div>
          </div>
        </div>
        <ul className="divide-y divide-ivory-line px-5 sm:px-6">
          {grooms.map(renderUserItem)}
        </ul>
      </Card>

      <Modal 
        open={confirmState.open} 
        onClose={() => setConfirmState({ ...confirmState, open: false })} 
        title={confirmState.title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmState({ ...confirmState, open: false })}>Cancel</Button>
            <Button 
              variant={confirmState.isDanger ? 'primary' : 'primary'} 
              className={confirmState.isDanger ? 'bg-rose-600 hover:bg-rose-700 text-white' : ''}
              onClick={() => {
                confirmState.action?.()
                setConfirmState({ ...confirmState, open: false })
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink/70 leading-relaxed">{confirmState.message}</p>
      </Modal>
    </div>
    </>
  )
}

function TemplateEditor() {
  const { showToast } = useToast()
  const [value, setValue] = useState(getTemplate())

  const save = () => {
    setTemplate(value)
    showToast('Invitation template updated for all bride/groom accounts.')
  }

  const reset = () => {
    setValue(DEFAULT_TEMPLATE)
    setTemplate(DEFAULT_TEMPLATE)
    showToast('Template reset to default.', 'info')
  }

  return (
    <Card className="p-5 sm:p-6 max-w-2xl">
      <h2 className="font-display text-xl font-semibold text-emerald-deep mb-2">WhatsApp Message Template</h2>
      <p className="text-sm text-ink/60 mb-4">
        Available placeholders: <code className="font-mono text-xs bg-ivory-soft px-1.5 py-0.5 rounded">{'{{recipient_name}}'}</code>{' '}
        <code className="font-mono text-xs bg-ivory-soft px-1.5 py-0.5 rounded">{'{{family_members}}'}</code>{' '}
        <code className="font-mono text-xs bg-ivory-soft px-1.5 py-0.5 rounded">{'{{events}}'}</code>{' '}
        <code className="font-mono text-xs bg-ivory-soft px-1.5 py-0.5 rounded">{'{{bride_name}}'}</code>{' '}
        <code className="font-mono text-xs bg-ivory-soft px-1.5 py-0.5 rounded">{'{{groom_name}}'}</code>
      </p>
      <Field label="Template">
        <textarea
          className="w-full min-h-[280px] text-sm rounded-lg border border-ivory-line p-3 focus:border-gold focus:ring-1 focus:ring-gold outline-none font-body"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
      <div className="flex gap-3 mt-4">
        <Button onClick={save}>Save Template</Button>
        <Button variant="ghost" onClick={reset}>Reset to Default</Button>
      </div>
    </Card>
  )
}
