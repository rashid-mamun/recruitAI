import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { loginPath } from '@/services/api';
import { ConfirmProvider, Loading, Toaster } from '@/ui';

const Shell = lazy(() => import('@/app/Shell'));
const TodayPage = lazy(() => import('@/pages/TodayPage'));
const RolesPage = lazy(() => import('@/pages/RolesPage'));
const RolePage = lazy(() => import('@/pages/RolePage'));
const CandidatesPage = lazy(() => import('@/pages/CandidatesPage'));
const CandidatePage = lazy(() => import('@/pages/CandidatePage'));
const InterviewsPage = lazy(() => import('@/pages/InterviewsPage'));
const InterviewPage = lazy(() => import('@/pages/InterviewPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const ContactPage = lazy(() => import('@/pages/ContactPage'));
const TermsPage = lazy(() => import('@/pages/TermsPage'));
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage'));
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const InvitePage = lazy(() => import('@/pages/InvitePage'));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('@/pages/VerifyEmailPage'));
const CareersPage = lazy(() => import('@/pages/CareersPage'));
const ApplyPage = lazy(() => import('@/pages/ApplyPage'));
const BookPage = lazy(() => import('@/pages/BookPage'));
const OfferPage = lazy(() => import('@/pages/OfferPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

const PageLoading = () => (
    <div className="full-page">
        <Loading rows={3} />
    </div>
);

/** Pages for signed-in people. Others sign in first and then come back here. */
function SignedIn() {
    const { user } = useAuth();
    return user ? <Shell /> : <Navigate to={loginPath()} replace />;
}

/** Interviewers only have their own interviews, so other pages lead them to Today. */
function NotForInterviewers() {
    const { isInterviewer } = useAuth();
    return isInterviewer ? <Navigate to="/today" replace /> : <Outlet />;
}

/** Addresses from before the redesign that may still be in someone's bookmarks. */
function MovedTo({ path }: { path: string }) {
    const { search } = useLocation();
    return <Navigate to={path + search} replace />;
}

function Pages() {
    const { user, isLoading } = useAuth();
    if (isLoading) return <PageLoading />;
    return (
        <Routes>
            <Route path="/" element={user ? <Navigate to="/today" replace /> : <LandingPage />} />
            <Route path="/home" element={<LandingPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/invite" element={<InvitePage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/careers/:slug" element={<CareersPage />} />
            <Route path="/careers/:slug/:jobId" element={<ApplyPage />} />
            <Route path="/book" element={<BookPage />} />
            <Route path="/offer" element={<OfferPage />} />
            <Route element={<SignedIn />}>
                <Route path="/today" element={<TodayPage />} />
                <Route path="/interviews" element={<InterviewsPage />} />
                <Route path="/interviews/:interviewId" element={<InterviewPage />} />
                <Route path="/candidates/:candidateId" element={<CandidatePage />} />
                <Route path="/settings/:topic?" element={<SettingsPage />} />
                <Route element={<NotForInterviewers />}>
                    <Route path="/jobs" element={<RolesPage />} />
                    <Route path="/jobs/:jobId" element={<RolePage />} />
                    <Route path="/jobs/:jobId/candidates" element={<MovedTo path=".." />} />
                    <Route path="/candidates" element={<CandidatesPage />} />
                    <Route path="/reports" element={<ReportsPage />} />
                    <Route path="/analytics" element={<MovedTo path="/reports" />} />
                </Route>
            </Route>
            <Route path="*" element={<NotFoundPage />} />
        </Routes>
    );
}

export default function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <ConfirmProvider>
                    <Suspense fallback={<PageLoading />}>
                        <Pages />
                    </Suspense>
                </ConfirmProvider>
            </AuthProvider>
            <Toaster />
        </BrowserRouter>
    );
}
