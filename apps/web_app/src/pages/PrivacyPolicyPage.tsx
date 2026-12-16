import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Printer,
  ChevronRight,
  AlertTriangle,
  FileText,
  Trash2,
  Mail,
  Lock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface PolicySection {
  id: string;
  number: string;
  title: string;
}

const POLICY_SECTIONS: PolicySection[] = [
  { id: 'introduction', number: '1', title: 'Introduction' },
  { id: 'about-edulyfe', number: '2', title: 'About EduLyfe' },
  { id: 'information-we-collect', number: '3', title: 'Information We Collect' },
  { id: 'how-we-use-information', number: '4', title: 'How We Use Information' },
  { id: 'student-parent-protection', number: '5', title: 'Student and Parent Data Protection' },
  { id: 'information-sharing', number: '6', title: 'Information Sharing and Authorized Access' },
  { id: 'data-storage-security', number: '7', title: 'Data Storage and Security' },
  { id: 'third-party-services', number: '8', title: 'Third-Party Services and Integrations' },
  { id: 'data-retention', number: '9', title: 'Data Retention' },
  { id: 'user-rights', number: '10', title: 'User Rights and Data Access' },
  { id: 'account-deletion', number: '11', title: 'Account Deletion' },
  { id: 'childrens-privacy', number: '12', title: "Children's Privacy" },
  { id: 'cookies', number: '13', title: 'Cookies and Similar Technologies' },
  { id: 'policy-changes', number: '14', title: 'Changes to This Policy' },
  { id: 'contact-enquiries', number: '15', title: 'Contact and Privacy Enquiries' },
];

export const PrivacyPolicyPage: React.FC = () => {
  const [activeSection, setActiveSection] = useState<string>('introduction');

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="bg-background text-foreground min-h-screen print:bg-white print:text-black">
      {/* Hero Banner */}
      <section className="bg-[#042A2B] text-white border-b border-white/10 py-12 sm:py-16 print:bg-white print:text-black print:border-b print:border-slate-300 print:py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-950/80 border border-[#E7B76A]/30 text-[#E7B76A] text-xs font-bold uppercase tracking-wider print:hidden">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>EduLyfe ERP Privacy Governance</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Privacy Policy</h1>
              <p className="text-sm sm:text-base text-emerald-100/85 leading-relaxed print:text-slate-700">
                How EduLyfe collects, uses, protects, and retains personal, academic, and
                institutional data across web and mobile portals.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-emerald-100/75 print:text-slate-600">
                <Badge
                  variant="secondary"
                  className="bg-white/10 text-white border-white/15 hover:bg-white/15 print:bg-slate-100 print:text-slate-900"
                >
                  Last Updated: December 16, 2026
                </Badge>
                <span>Applies to: EduLyfe Web ERP &amp; EduLyfe Mobile App</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 print:hidden">
              <Button
                type="button"
                variant="outline"
                onClick={() => window.print()}
                className="bg-white/10 text-white border-white/20 hover:bg-white/20 rounded-xl gap-2 text-xs font-bold"
              >
                <Printer className="w-4 h-4" />
                <span>Print Policy</span>
              </Button>
              <Link to="/account-deletion">
                <Button
                  type="button"
                  className="bg-[#E7B76A] text-[#042A2B] hover:bg-[#e7b76a]/90 rounded-xl gap-2 text-xs font-extrabold"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Account Deletion</span>
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content + Sticky TOC */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Table of Contents */}
          <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6 print:hidden">
            <Card className="p-5 rounded-2xl border-border bg-card shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-3">
                <FileText className="w-4 h-4 text-[#063F40] dark:text-[#E7B76A]" />
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                  Table of Contents
                </h2>
              </div>
              <nav
                aria-label="Privacy policy sections"
                className="space-y-1 max-h-[65vh] overflow-y-auto pr-1"
              >
                {POLICY_SECTIONS.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToSection(sec.id)}
                    className={`w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      activeSection === sec.id
                        ? 'bg-[#063F40] text-white dark:bg-[#E7B76A] dark:text-[#042A2B]'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    <span className="truncate">
                      {sec.number}. {sec.title}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  </button>
                ))}
              </nav>
            </Card>
          </aside>

          {/* Policy Body */}
          <article className="lg:col-span-8 xl:col-span-9 space-y-8 leading-relaxed text-sm sm:text-[15px] text-foreground/90">
            {/* Legal Review Notice Banner */}
            <Card className="p-5 rounded-2xl border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 text-foreground space-y-2">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-extrabold text-xs uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Items Pending Legal &amp; Institutional Confirmation</span>
              </div>
              <p className="text-xs sm:text-sm text-amber-950/90 dark:text-amber-100/85">
                Sections marked with <strong>[Legal/Business Confirmation Required]</strong>{' '}
                identify jurisdiction-specific legal registrations, designated privacy officer
                details, and institutional retention schedules that must be confirmed by your
                organization&apos;s legal counsel before final regulatory publication.
              </p>
            </Card>

            <section id="introduction" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                1. Introduction
              </h2>
              <p>
                This Privacy Policy describes how <strong>EduLyfe</strong> (&ldquo;EduLyfe&rdquo;,
                &ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;the Platform&rdquo;) handles
                information collected through the EduLyfe web application, parent/student portals,
                staff/administrative portals, and the EduLyfe mobile application.
              </p>
              <p>
                Educational institutions (&ldquo;Institutions&rdquo; or &ldquo;Organizations&rdquo;)
                use EduLyfe to manage admissions, student records, academics, attendance, fee
                administration, and school-parent communication. When you use EduLyfe through your
                school or institution, your institution acts as the primary controller of
                educational and administrative records, while EduLyfe processes data on its behalf.
              </p>
            </section>

            <section id="about-edulyfe" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                2. About EduLyfe
              </h2>
              <p>
                EduLyfe is an enterprise education management (ERP) platform connecting parents,
                students, teachers, and school administrators across web and Android mobile
                interfaces.
              </p>
              <p className="text-xs sm:text-sm bg-muted/60 p-4 rounded-xl border border-border">
                <strong>[Legal/Business Confirmation Required]:</strong> Insert the full legal
                entity name, corporate registration number, and registered office address of the
                EduLyfe operator and/or deploying institution prior to public app store publication.
              </p>
            </section>

            <section id="information-we-collect" className="scroll-mt-24 space-y-4">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                3. Information We Collect
              </h2>
              <p>
                Depending on your role (Parent/Guardian, Student, Teacher/Staff, or Administrator)
                and the modules enabled by your institution, EduLyfe collects and processes:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  {
                    title: 'Account & Profile Information',
                    body: 'Full name, email address, mobile phone number, assigned organizational role(s), profile avatar, and account status.',
                  },
                  {
                    title: 'Student & Parent Information',
                    body: 'Student admission numbers, date of birth, gender, nationality, parent/guardian contact details, and family relationship links.',
                  },
                  {
                    title: 'Academic Records',
                    body: 'Class and section enrollments, roll numbers, timetables, learning activities, submissions, assessment marks, and progress cards.',
                  },
                  {
                    title: 'Attendance Records',
                    body: 'Classroom session attendance statuses, dates, and participation logs recorded by authorized faculty.',
                  },
                  {
                    title: 'Fee & Transaction Information',
                    body: 'Fee structures, assigned student charges, scholarship concessions, payment orders, transaction references, receipts, and adjustment records.',
                  },
                  {
                    title: 'Uploaded Documents',
                    body: 'Admission documents, student dossier attachments, learning activity submissions, and helpdesk ticket attachments.',
                  },
                  {
                    title: 'Device & Technical Information',
                    body: 'Device operating system, app version, push notification tokens, IP address, request correlation IDs, and error diagnostics.',
                  },
                ].map((item) => (
                  <Card
                    key={item.title}
                    className="p-4 rounded-xl border-border bg-card space-y-1.5"
                  >
                    <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">{item.body}</p>
                  </Card>
                ))}
              </div>
            </section>

            <section id="how-we-use-information" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                4. How We Use Information
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  Authenticate users and enforce role-based and tenant-isolated access control.
                </li>
                <li>
                  Process admission enquiries, applications, document verification, and enrollment.
                </li>
                <li>
                  Deliver academic timetables, learning materials, assessments, and progress
                  reports.
                </li>
                <li>Record and communicate student attendance and classroom updates.</li>
                <li>
                  Generate fee demands, record payments, issue receipts, and maintain audit ledgers.
                </li>
                <li>Send essential school announcements, alerts, and helpdesk responses.</li>
                <li>
                  Maintain platform security, prevent unauthorized access, and troubleshoot issues.
                </li>
              </ul>
            </section>

            <section id="student-parent-protection" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                5. Student and Parent Data Protection
              </h2>
              <p>
                EduLyfe enforces strict multi-tenant isolation by organization and role-based access
                control. Parents and guardians may view records only for students explicitly linked
                to their guardian profile. Students, teachers, and staff are restricted to records
                within their authorized scope.
              </p>
              <p>
                Sensitive account credentials are never stored in plain text, and individual parent
                or student accounts cannot access unrelated families&apos; records.
              </p>
            </section>

            <section id="information-sharing" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                6. Information Sharing and Authorized Access
              </h2>
              <p>We do not sell personal data. Information is shared only with:</p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Authorized Institutional Personnel:</strong> Administrators, teachers, and
                  finance/admission staff within your institution according to their assigned roles.
                </li>
                <li>
                  <strong>Linked Family Members:</strong> Authorized parents/guardians linked to a
                  student&apos;s enrollment record.
                </li>
                <li>
                  <strong>Infrastructure &amp; Payment Providers:</strong> Service providers
                  necessary to host the application, process fee payments, or deliver notifications.
                </li>
                <li>
                  <strong>Legal &amp; Regulatory Authorities:</strong> Where disclosure is required
                  by applicable law, court order, or statutory education/tax regulations.
                </li>
              </ul>
            </section>

            <section id="data-storage-security" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                7. Data Storage and Security
              </h2>
              <p>
                EduLyfe uses encrypted transport (HTTPS/TLS) between client applications and backend
                APIs, secure token-based session management, and role-based authorization checks on
                every protected API endpoint.
              </p>
              <p className="text-xs sm:text-sm bg-muted/60 p-4 rounded-xl border border-border">
                <strong>[Legal/Business Confirmation Required]:</strong> Confirm and document
                hosting region(s), backup encryption standards, and whether any third-party security
                audits or certifications apply before making specific compliance representations.
              </p>
            </section>

            <section id="third-party-services" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                8. Third-Party Services and Integrations
              </h2>
              <p>
                Depending on institutional configuration, EduLyfe integrates with third-party
                infrastructure for authentication, database/object storage, payment processing (such
                as Razorpay where enabled), and push notifications (such as Expo/Firebase Messaging
                on Android).
              </p>
              <p className="text-xs sm:text-sm bg-muted/60 p-4 rounded-xl border border-border">
                <strong>[Legal/Business Confirmation Required]:</strong> Maintain an approved
                sub-processor register listing exact third-party providers, purposes, and links to
                their privacy policies.
              </p>
            </section>

            <section id="data-retention" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                9. Data Retention
              </h2>
              <p>
                Account login access and personal profile preferences are distinguished from
                institutional and statutory records:
              </p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Active Account Data:</strong> Retained while your account remains active
                  with your institution.
                </li>
                <li>
                  <strong>Academic, Attendance &amp; Examination Records:</strong> Retained by the
                  institution in accordance with applicable education board and statutory archiving
                  rules, even after portal login access is deactivated.
                </li>
                <li>
                  <strong>Fee &amp; Financial Audit Records:</strong> Payment transactions,
                  receipts, ledgers, and scholarship records are retained to satisfy financial
                  audit, accounting, and tax obligations.
                </li>
              </ul>
              <p className="text-xs sm:text-sm bg-muted/60 p-4 rounded-xl border border-border">
                <strong>[Legal/Business Confirmation Required]:</strong> Specify exact statutory
                retention durations (in years) applicable in your operating jurisdiction(s).
              </p>
            </section>

            <section id="user-rights" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                10. User Rights and Data Access
              </h2>
              <p>
                Subject to applicable law and institutional verification, you may request access to
                your profile information, correction of inaccurate contact details, or deactivation
                and deletion of your portal account.
              </p>
              <p className="text-xs sm:text-sm bg-muted/60 p-4 rounded-xl border border-border">
                <strong>[Legal/Business Confirmation Required]:</strong> Confirm which statutory
                frameworks (for example, India DPDP Act, GDPR, or local education privacy laws)
                govern your deployment before publishing formal statutory rights claims.
              </p>
            </section>

            <section id="account-deletion" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                11. Account Deletion
              </h2>
              <p>
                You can submit a formal account deletion request at any time through our dedicated{' '}
                <Link
                  to="/account-deletion"
                  className="font-bold text-[#063F40] dark:text-[#E7B76A] underline"
                >
                  Account Deletion page
                </Link>
                . Submitting a request initiates an auditable administrative review rather than an
                immediate destructive purge, ensuring linked family accounts, ongoing student
                enrollments, and statutory financial/academic records are safeguarded.
              </p>
            </section>

            <section id="childrens-privacy" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                12. Children&apos;s Privacy
              </h2>
              <p>
                Student records on EduLyfe are created and managed by authorized educational
                institutions and linked parents/guardians. Student portal accounts are provisioned
                under institutional oversight and are not open to unverified public self-signup.
              </p>
            </section>

            <section id="cookies" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                13. Cookies and Similar Technologies
              </h2>
              <p>
                The EduLyfe web application uses browser storage and session tokens strictly
                necessary for authentication, tenant context, theme/language preferences, and
                accessibility settings. Mobile applications use encrypted device storage for session
                tokens.
              </p>
            </section>

            <section id="policy-changes" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                14. Changes to This Policy
              </h2>
              <p>
                We may update this Privacy Policy from time to time to reflect operational,
                technical, or legal changes. Any updates will be posted on this page with an updated
                &ldquo;Last Updated&rdquo; date.
              </p>
            </section>

            <section id="contact-enquiries" className="scroll-mt-24 space-y-3">
              <h2 className="text-xl font-extrabold text-foreground border-b border-border pb-2">
                15. Contact and Privacy Enquiries
              </h2>
              <Card className="p-5 rounded-2xl border-border bg-card space-y-3">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <Mail className="w-4 h-4 text-[#063F40] dark:text-[#E7B76A]" />
                  <span>Privacy &amp; Support Contact</span>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  For privacy enquiries, data correction requests, or questions about account
                  deletion, please contact support at{' '}
                  <a href="mailto:info@yvitech.com" className="font-bold text-foreground underline">
                    info@yvitech.com
                  </a>{' '}
                  or visit the{' '}
                  <Link to="/contact" className="font-bold text-foreground underline">
                    Contact Support
                  </Link>{' '}
                  page.
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 rounded-xl border border-amber-500/30">
                  <strong>[Legal/Business Confirmation Required]:</strong> Designate a formal Data
                  Protection Officer / Grievance Officer name, dedicated privacy email, and response
                  SLA.
                </p>
              </Card>
            </section>

            <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-4 print:hidden">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Lock className="w-3.5 h-3.5" />
                <span>EduLyfe ERP Privacy Governance</span>
              </div>
              <Link to="/account-deletion">
                <Button variant="outline" className="rounded-xl text-xs font-bold gap-2">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Go to Account Deletion</span>
                </Button>
              </Link>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
};

export default PrivacyPolicyPage;
