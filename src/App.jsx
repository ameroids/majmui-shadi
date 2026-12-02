import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import ProtectedRoute from './components/ProtectedRoute'
import LoginPage from './pages/LoginPage'
import BrideGroomDashboard from './pages/BrideGroomDashboard'
import AddInviteePage from './pages/AddInviteePage'
import SendInvitationPage from './pages/SendInvitationPage'
import SendConfirmationPage from './pages/SendConfirmationPage'
import AdminDashboard from './pages/AdminDashboard'
import TNCDashboard from './pages/TNCDashboard'
import TNCInvitationsPage from './pages/TNCInvitationsPage'
import TNCEventReportsPage from './pages/TNCEventReportsPage'
import TNCIndividualReportsPage from './pages/TNCIndividualReportsPage'
import TNCRsvpReportsPage from './pages/TNCRsvpReportsPage'
import TNCExtraThaalsPage from './pages/TNCExtraThaalsPage'
import ConfirmationPage from './pages/ConfirmationPage'
import RSVPPage from './pages/RSVPPage'
import SendRsvpPage from './pages/SendRsvpPage'
import PrintRosterPage from './pages/PrintRosterPage'

import AccountsDashboard from './pages/AccountsDashboard'
import LegalPage from './pages/LegalPage'
import InvitationSplash from './components/InvitationSplash'
import RSVPSplash from './components/RSVPSplash'

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/" element={<LoginPage />} />
            <Route path="/terms" element={<LegalPage initialTab="terms" />} />
            <Route path="/privacy" element={<LegalPage initialTab="privacy" />} />
            <Route path="/confirm/:id" element={<><InvitationSplash /><ConfirmationPage /></>} />
            <Route path="/rsvp/:id" element={<><RSVPSplash /><RSVPPage /></>} />

            <Route path="/dashboard" element={
              <ProtectedRoute roles={['bride', 'groom']}><BrideGroomDashboard /></ProtectedRoute>
            } />
            <Route path="/dashboard/add-invitee" element={
              <ProtectedRoute roles={['bride', 'groom']}><AddInviteePage /></ProtectedRoute>
            } />
            <Route path="/dashboard/send-invitation" element={
              <ProtectedRoute roles={['bride', 'groom']}><SendInvitationPage /></ProtectedRoute>
            } />
            <Route path="/dashboard/send-confirmation" element={
              <ProtectedRoute roles={['bride', 'groom']}><SendConfirmationPage /></ProtectedRoute>
            } />
            <Route path="/dashboard/print-roster" element={
              <ProtectedRoute roles={['bride', 'groom']}><PrintRosterPage /></ProtectedRoute>
            } />
            <Route path="/dashboard/send-rsvp" element={
              <ProtectedRoute roles={['bride', 'groom']}><SendRsvpPage /></ProtectedRoute>
            } />

            <Route path="/admin" element={
              <ProtectedRoute roles={['admin']}><AdminDashboard tab="overview" /></ProtectedRoute>
            } />
            <Route path="/admin/families" element={
              <ProtectedRoute roles={['admin']}><AdminDashboard tab="families" /></ProtectedRoute>
            } />
            <Route path="/admin/invitations" element={
              <ProtectedRoute roles={['admin']}><AdminDashboard tab="invitations" /></ProtectedRoute>
            } />
            <Route path="/admin/users" element={
              <ProtectedRoute roles={['admin']}><AdminDashboard tab="users" /></ProtectedRoute>
            } />
            <Route path="/admin/phases" element={
              <ProtectedRoute roles={['admin']}><AdminDashboard tab="phases" /></ProtectedRoute>
            } />
            <Route path="/admin/template" element={
              <ProtectedRoute roles={['admin']}><AdminDashboard tab="template" /></ProtectedRoute>
            } />

            <Route path="/tnc" element={
              <ProtectedRoute roles={['tnc', 'admin']}><TNCDashboard /></ProtectedRoute>
            } />
            <Route path="/tnc/invitations" element={
              <ProtectedRoute roles={['tnc', 'admin']}><TNCInvitationsPage /></ProtectedRoute>
            } />
            <Route path="/tnc/reports" element={
              <ProtectedRoute roles={['tnc', 'admin']}><TNCEventReportsPage /></ProtectedRoute>
            } />
            <Route path="/tnc/individual" element={
              <ProtectedRoute roles={['tnc', 'admin']}><TNCIndividualReportsPage /></ProtectedRoute>
            } />
            <Route path="/tnc/rsvp" element={
              <ProtectedRoute roles={['tnc', 'admin']}><TNCRsvpReportsPage /></ProtectedRoute>
            } />
            <Route path="/tnc/thaals" element={
              <ProtectedRoute roles={['tnc', 'admin']}><TNCExtraThaalsPage /></ProtectedRoute>
            } />

            <Route path="/accounts" element={
              <ProtectedRoute roles={['accounts', 'admin']}><AccountsDashboard /></ProtectedRoute>
            } />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  )
}
