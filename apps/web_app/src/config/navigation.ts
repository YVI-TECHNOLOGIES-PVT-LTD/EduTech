import { LandingResolver } from '@/services/LandingResolver';
import {
  LayoutDashboard,
  FileText,
  PlusCircle,
  FolderCheck,
  CreditCard,
  CheckCircle2,
  User,
  Users,
  ClipboardList,
  GraduationCap,
  Settings,
  PhoneCall,
  Calendar,
  CalendarCheck,
  CalendarDays,
  UserCheck,
  UserRoundCog,
  UsersRound,
  Presentation,
  BarChart3,
  Sparkles,
  Receipt,
  Scale,
  Clock,
  CheckSquare,
  BookOpen,
  NotebookPen,
  Activity,
  Award,
  HelpCircle,
  UserPlus,
  MessageSquare,
  MessagesSquare,
  Megaphone,
  ShieldCheck,
  Layers,
  Coins,
  Bell,
  TrendingUp,
  Compass,
  LifeBuoy,
  Building2,
  Wallet,
  Files,
} from 'lucide-react';

export interface NavigationItem {
  id: string;
  title: string;
  url: string;
  icon?: any;
  badge?: string;
  items?: NavigationItem[];
  children?: NavigationItem[];
  roles?: string[];
  permission?: string;
  permissions?: string[];
}

export interface NavigationGroup {
  id: string;
  title: string;
  contextLabel?: string;
  items: NavigationItem[];
  roles?: string[];
  permission?: string;
}

export const PARENT_NAVIGATION: NavigationGroup[] = [
  {
    id: 'parent_main',
    title: 'Admissions Portal',
    contextLabel: 'ADMISSION PORTAL',
    items: [
      {
        id: 'p_dashboard',
        title: 'Dashboard',
        url: '/app/parent/dashboard',
        icon: LayoutDashboard,
      },
      { id: 'p_my', title: 'My Applications', url: '/app/admissions/my', icon: FileText },
      {
        id: 'p_docs',
        title: 'Document Center',
        url: '/app/admissions/documents',
        icon: FolderCheck,
      },
      { id: 'p_fees', title: 'Fee Payment', url: '/app/admissions/fees', icon: CreditCard },
      {
        id: 'p_status',
        title: 'Admission Status',
        url: '/app/admissions/status',
        icon: CheckCircle2,
      },
      {
        id: 'p_helpdesk',
        title: 'Help Desk',
        url: '/app/parent/helpdesk',
        icon: HelpCircle,
      },
    ],
  },
];

export const POST_ADMISSION_PARENT_NAVIGATION: NavigationGroup[] = [
  {
    id: 'parent_main_menu',
    title: 'MAIN MENU',
    contextLabel: 'PARENT PORTAL',
    items: [
      {
        id: 'p_enrolled_dashboard',
        title: 'Dashboard',
        url: '/app/parent/dashboard',
        icon: LayoutDashboard,
      },
      {
        id: 'parent_children',
        title: 'My Children',
        url: '/app/parent/children',
        icon: Users,
      },
      {
        id: 'parent_timetable',
        title: 'Timetable',
        url: '/app/parent/timetable',
        icon: Clock,
      },
      {
        id: 'parent_classroom',
        title: 'Hybrid Classroom',
        url: '/app/parent/classroom',
        icon: Layers,
      },
      {
        id: 'parent_learning_activities',
        title: 'Learning Activities',
        url: '/app/parent/learning-activities',
        icon: ClipboardList,
      },
      {
        id: 'parent_academic_progress',
        title: 'Academic Progress',
        url: '/app/parent/academic-progress',
        icon: TrendingUp,
      },
      {
        id: 'parent_subjects',
        title: 'Subjects & Curriculum',
        url: '/app/parent/subjects',
        icon: BookOpen,
      },
      {
        id: 'parent_learning_resources',
        title: 'Learning Resources',
        url: '/app/parent/learning-resources',
        icon: Layers,
      },
      {
        id: 'parent_academic_calendar',
        title: 'Academic Calendar',
        url: '/app/parent/academic-calendar',
        icon: Calendar,
      },
    ],
  },
  {
    id: 'parent_student_info',
    title: 'STUDENT INFORMATION',
    items: [
      {
        id: 'parent_documents',
        title: 'Documents Centre',
        url: '/app/parent/documents',
        icon: FolderCheck,
      },
      {
        id: 'parent_notifications',
        title: 'Notifications',
        url: '/app/parent/notifications',
        icon: Bell,
      },
      {
        id: 'parent_communication',
        title: 'Communication',
        url: '/app/parent/communication',
        icon: MessageSquare,
      },
      {
        id: 'parent_helpdesk',
        title: 'Help Desk',
        url: '/app/parent/helpdesk',
        icon: HelpCircle,
      },
    ],
  },
  {
    id: 'parent_finance_admissions',
    title: 'FINANCE & ADMISSIONS',
    items: [
      {
        id: 'parent_fees',
        title: 'Fees & Payments',
        url: '/app/fees/my',
        icon: CreditCard,
      },
      {
        id: 'parent_admissions',
        title: 'Admissions Desk',
        url: '/app/admissions/my',
        icon: ClipboardList,
      },
    ],
  },
  {
    id: 'parent_account',
    title: 'ACCOUNT',
    items: [
      {
        id: 'parent_profile',
        title: 'My Profile',
        url: '/app/parent/profile',
        icon: User,
      },
      {
        id: 'parent_settings',
        title: 'Settings',
        url: '/app/parent/settings',
        icon: Settings,
      },
    ],
  },
];

export const FRONT_OFFICE_NAVIGATION: NavigationGroup[] = [
  {
    id: 'front_office_main',
    title: 'OVERVIEW',
    contextLabel: 'FRONT OFFICE DESK',
    items: [
      {
        id: 'fo_dashboard',
        title: 'Front Office Dashboard',
        url: '/app/front-office/dashboard',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 'front_office_admissions',
    title: 'ADMISSION LIFECYCLE',
    items: [
      {
        id: 'fo_admissions',
        title: 'Admissions Desk',
        icon: ClipboardList,
        url: '/app/admissions/applications',
        items: [
          {
            id: 'fo_enquiries',
            title: 'Enquiries & Leads',
            url: '/app/admissions/inquiries',
            icon: PhoneCall,
            items: [
              {
                id: 'fo_enq_sub',
                title: 'Enquiries Desk',
                url: '/app/admissions/inquiries',
                icon: HelpCircle,
              },
              {
                id: 'fo_leads_sub',
                title: 'Leads Pipeline',
                url: '/app/front-office/leads',
                icon: UserPlus,
              },
              {
                id: 'fo_counsel_sub',
                title: 'Counselling Desk',
                url: '/app/front-office/counselling',
                icon: MessageSquare,
              },
              {
                id: 'fo_visits_sub',
                title: 'Campus Visits',
                url: '/app/front-office/visits',
                icon: Calendar,
              },
            ],
          },
          {
            id: 'fo_apps',
            title: 'Applications',
            url: '/app/front-office/applications',
            icon: FileText,
            items: [
              {
                id: 'fo_apps_all_sub',
                title: 'All Applications',
                url: '/app/front-office/applications',
                icon: FileText,
              },
              {
                id: 'fo_apps_review_sub',
                title: 'Review Queue',
                url: '/app/admissions/review',
                icon: CheckSquare,
              },
            ],
          },
          {
            id: 'fo_verif',
            title: 'Document Verification',
            url: '/app/front-office/verification',
            icon: ShieldCheck,
            items: [
              {
                id: 'fo_verif_queue_sub',
                title: 'Pending Verification',
                url: '/app/front-office/verification',
                icon: CheckCircle2,
              },
              {
                id: 'fo_verif_docs_sub',
                title: 'Verified Documents',
                url: '/app/admissions/queues?status=verified',
                icon: FolderCheck,
              },
            ],
          },
          {
            id: 'fo_exams',
            title: 'Entrance Exams',
            url: '/app/admissions/exams',
            icon: GraduationCap,
            items: [
              {
                id: 'fo_exams_queue_sub',
                title: 'Exam Queue',
                url: '/app/admissions/exams',
                icon: GraduationCap,
              },
              {
                id: 'fo_exams_eval_sub',
                title: 'Evaluation Desk',
                url: '/app/admissions/entrance-assessment',
                icon: BookOpen,
              },
              {
                id: 'fo_exams_rules_sub',
                title: 'Assessment Rules',
                url: '/app/admissions/assessment-monitor',
                icon: Activity,
              },
              {
                id: 'fo_exams_analytics_sub',
                title: 'Assessment Analytics',
                url: '/app/admissions/exams?tab=analytics',
                icon: BarChart3,
              },
            ],
          },
          {
            id: 'fo_decisions',
            title: 'Admission Decision',
            url: '/app/admissions/decisions',
            icon: Scale,
            items: [
              {
                id: 'fo_decisions_desk_sub',
                title: 'Decision Desk',
                url: '/app/admissions/decisions',
                icon: Scale,
              },
              {
                id: 'fo_decisions_approved_sub',
                title: 'Approved Admissions',
                url: '/app/front-office/decisions?status=approved',
                icon: CheckCircle2,
              },
              {
                id: 'fo_decisions_waitlist_sub',
                title: 'Waitlisted',
                url: '/app/admissions/decisions?status=waitlisted',
                icon: Clock,
              },
              {
                id: 'fo_decisions_rejected_sub',
                title: 'Rejected',
                url: '/app/admissions/decisions?status=rejected',
                icon: Scale,
              },
              {
                id: 'fo_decisions_enroll_sub',
                title: 'Enrollment',
                url: '/app/admissions/enrollment',
                icon: UserCheck,
              },
            ],
          },
          {
            id: 'fo_fees',
            title: 'Fee Collection',
            url: '/app/front-office/fees',
            icon: Receipt,
            items: [
              {
                id: 'fo_fees_desk_sub',
                title: 'Fee Collection',
                url: '/app/front-office/fees',
                icon: Receipt,
              },
              {
                id: 'fo_fees_pending_sub',
                title: 'Pending Payments',
                url: '/app/front-office/fees?payment_status=pending',
                icon: Clock,
              },
              {
                id: 'fo_fees_history_sub',
                title: 'Payment History',
                url: '/app/front-office/fees?payment_status=paid',
                icon: CreditCard,
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'front_office_people',
    title: 'PEOPLE & ENROLLMENT',
    items: [
      {
        id: 'fo_students',
        title: 'Students Directory',
        url: '/app/people/students',
        icon: GraduationCap,
      },
    ],
  },
  {
    id: 'front_office_comm',
    title: 'COMMUNICATION & TICKETS',
    items: [
      {
        id: 'fo_communication_group',
        title: 'Communication',
        icon: MessagesSquare,
        url: '/app/communication/feeds',
        items: [
          {
            id: 'fo_comm_feeds',
            title: 'Feeds & Announcements',
            url: '/app/communication/feeds',
            icon: MessagesSquare,
          },
        ],
      },
      {
        id: 'fo_helpdesk',
        title: 'Helpdesk Tickets',
        url: '/app/communication/helpdesk',
        icon: LifeBuoy,
      },
      { id: 'fo_settings', title: 'Settings', url: '/app/settings', icon: Settings },
    ],
  },
];

export const FINANCE_NAVIGATION: NavigationGroup[] = [
  {
    id: 'finance_overview',
    title: 'OVERVIEW',
    contextLabel: 'ERP FINANCE',
    items: [
      {
        id: 'fin_dashboard',
        title: 'Finance Dashboard',
        url: '/app/finance/dashboard',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 'finance_operations',
    title: 'FINANCE OPERATIONS',
    items: [
      {
        id: 'fin_structures',
        title: 'Fee Structure Management',
        url: '/app/finance/structures',
        icon: Layers,
      },
      {
        id: 'fin_configuration',
        title: 'Finance Configuration',
        url: '/app/finance/configuration',
        icon: ShieldCheck,
      },
      {
        id: 'fin_assignments',
        title: 'Student Fee Assignments',
        url: '/app/finance/assignments',
        icon: UserCheck,
      },
      {
        id: 'fin_demands',
        title: 'Demand Management',
        url: '/app/finance/demands',
        icon: FileText,
      },
      {
        id: 'fin_ledger',
        title: 'Student Fee Ledger',
        url: '/app/finance/ledger',
        icon: BookOpen,
      },
      {
        id: 'fin_payments',
        title: 'Payment Entry & Verification',
        url: '/app/finance/payments',
        icon: CreditCard,
      },
      {
        id: 'fin_receipts',
        title: 'Receipt Center',
        url: '/app/finance/receipts',
        icon: Receipt,
      },
      {
        id: 'fin_scholarships',
        title: 'Scholarships & Concessions',
        url: '/app/finance/scholarships',
        icon: Award,
      },
      {
        id: 'fin_receivables',
        title: 'Receivables & Collections',
        url: '/app/finance/receivables',
        icon: Coins,
      },
      {
        id: 'fin_accounting',
        title: 'General Ledger & Accounting',
        url: '/app/finance/accounting',
        icon: BookOpen,
      },
      {
        id: 'fin_reconciliation',
        title: 'Payment Reconciliation',
        url: '/app/finance/reconciliation',
        icon: Scale,
      },
      {
        id: 'fin_planning',
        title: 'Budgeting & Financial Planning',
        url: '/app/finance/planning',
        icon: TrendingUp,
      },
      {
        id: 'fin_operations',
        title: 'Operations & Insights',
        url: '/app/finance/operations',
        icon: Compass,
      },
    ],
  },
  {
    id: 'finance_reports_group',
    title: 'REPORTS',
    items: [
      {
        id: 'fin_reports',
        title: 'Finance Reports & Intelligence',
        url: '/app/finance/reports',
        icon: BarChart3,
      },
      {
        id: 'fin_audit',
        title: 'Finance Audit & Compliance',
        url: '/app/finance/audit',
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: 'finance_support',
    title: 'SUPPORT',
    items: [
      {
        id: 'fin_helpdesk',
        title: 'Helpdesk Tickets',
        url: '/app/communication/helpdesk',
        icon: LifeBuoy,
      },
      {
        id: 'fin_notifications',
        title: 'Finance Notifications',
        url: '/app/finance/notifications',
        icon: Bell,
      },
      { id: 'fin_profile', title: 'My Profile', url: '/app/profile', icon: User },
      { id: 'fin_settings', title: 'Settings', url: '/app/settings', icon: Settings },
    ],
  },
];

export const ADMIN_NAVIGATION: NavigationGroup[] = [
  {
    id: 'admin_overview',
    title: 'OVERVIEW',
    contextLabel: 'ENTERPRISE ERP',
    items: [
      {
        id: 'adm_dashboard',
        title: 'Admin Dashboard',
        url: '/app/admin/dashboard',
        icon: LayoutDashboard,
      },
      { id: 'adm_exec', title: 'Executive Overview', url: '/app/executive', icon: BarChart3 },
    ],
  },
  {
    id: 'admin_admissions',
    title: 'ADMISSION LIFECYCLE',
    items: [
      {
        id: 'adm_admissions_desk',
        title: 'Admissions Desk',
        icon: ClipboardList,
        url: '/app/admissions/applications',
        items: [
          {
            id: 'adm_adm_applications',
            title: 'Applications Management',
            url: '/app/admissions/applications',
            icon: FileText,
          },
          {
            id: 'adm_adm_inquiries',
            title: 'Inquiries & Leads',
            url: '/app/admissions/inquiries',
            icon: PhoneCall,
          },
          {
            id: 'adm_adm_counselling',
            title: 'Counselling Desk',
            url: '/app/admissions/counselling',
            icon: MessageSquare,
          },
          {
            id: 'adm_adm_review',
            title: 'Application Review',
            url: '/app/admissions/review',
            icon: CheckSquare,
          },
          {
            id: 'adm_adm_verification',
            title: 'Document Verification',
            url: '/app/admissions/verification',
            icon: ShieldCheck,
          },
          {
            id: 'adm_adm_exams',
            title: 'Entrance Assessment',
            url: '/app/admissions/exams',
            icon: GraduationCap,
          },
          {
            id: 'adm_adm_decisions',
            title: 'Admission Decisions',
            url: '/app/admissions/decisions',
            icon: CheckCircle2,
          },
          {
            id: 'adm_adm_offers',
            title: 'Offer Letters & Merit',
            url: '/app/admissions/offers',
            icon: Award,
          },
          {
            id: 'adm_adm_enrollment',
            title: 'Enrollment Conversion',
            url: '/app/admissions/enrollment',
            icon: UserPlus,
          },
          {
            id: 'adm_adm_reports',
            title: 'Admissions Intelligence',
            url: '/app/admissions/reports',
            icon: BarChart3,
          },
        ],
      },
    ],
  },
  {
    id: 'admin_people',
    title: 'PEOPLE MANAGEMENT',
    items: [
      { id: 'adm_people', title: 'People Directory', url: '/app/people', icon: Users },
      { id: 'adm_students', title: 'Students', url: '/app/people/students', icon: GraduationCap },
      { id: 'adm_staff', title: 'Staff Directory', url: '/app/people/staff', icon: UserRoundCog },
      {
        id: 'adm_classroom_directory',
        title: 'Classroom Directory',
        url: '/app/admin/classroom-directory',
        icon: Presentation,
      },
    ],
  },
  {
    id: 'admin_academic',
    title: 'ACADEMIC MANAGEMENT',
    items: [
      {
        id: 'adm_academic_group',
        title: 'Academic Management',
        icon: GraduationCap,
        url: '#',
        items: [
          {
            id: 'adm_acad_dash',
            title: 'Academic Overview',
            url: '/app/academic/dashboard',
            icon: LayoutDashboard,
          },
          {
            id: 'adm_acad_structure',
            title: 'Years & Structure',
            url: '/app/academic/structure',
            icon: Calendar,
          },
          {
            id: 'adm_acad_classes',
            title: 'Grades & Sections',
            url: '/app/academic/classes',
            icon: Layers,
          },
          {
            id: 'adm_acad_teacher_allocation',
            title: 'Teacher Allocation',
            url: '/app/academic/teacher-allocation',
            icon: UserCheck,
          },
          {
            id: 'adm_acad_subjects',
            title: 'Subjects & Catalog',
            url: '/app/academic/subjects',
            icon: BookOpen,
          },
          {
            id: 'adm_acad_faculty',
            title: 'Faculty Scheduling & Workload',
            url: '/app/academic/faculty',
            icon: UserCheck,
          },
          {
            id: 'adm_acad_timetable',
            title: 'Timetable Master',
            url: '/app/academic/timetable',
            icon: Clock,
          },
          {
            id: 'adm_acad_calendar',
            title: 'Academic Calendar & Terms',
            url: '/app/academic/calendar',
            icon: Calendar,
          },
          {
            id: 'adm_acad_curriculum',
            title: 'Curriculum & Syllabus',
            url: '/app/academic/curriculum',
            icon: FileText,
          },
          {
            id: 'adm_acad_lesson_planning',
            title: 'AI Lesson Planning',
            url: '/app/academic/lesson-planning',
            icon: Sparkles,
          },
          {
            id: 'adm_acad_resources',
            title: 'Digital Resource Library',
            url: '/app/academic/resources',
            icon: FolderCheck,
          },
          {
            id: 'adm_acad_readiness',
            title: 'Readiness & Publishing',
            url: '/app/academic/readiness',
            icon: CheckCircle2,
          },
        ],
      },
      {
        id: 'adm_classroom',
        title: 'Hybrid Classroom Oversight',
        url: '/app/admin/classroom',
        icon: Layers,
      },
      {
        id: 'adm_learning_activities',
        title: 'Learning Activities Oversight',
        url: '/app/admin/learning-activities',
        icon: ClipboardList,
      },
      {
        id: 'adm_ai_oversight',
        title: 'AI Oversight & Metrics',
        url: '/app/admin/ai-oversight',
        icon: Sparkles,
      },
    ],
  },
  {
    id: 'admin_finance',
    title: 'FINANCE OPERATIONS',
    items: [
      {
        id: 'adm_finance',
        title: 'Finance Command Center',
        url: '/app/finance/dashboard',
        icon: Receipt,
      },
      {
        id: 'adm_finance_structures',
        title: 'Fee Structure Management',
        url: '/app/finance/structures',
        icon: Layers,
      },
      {
        id: 'adm_finance_assignments',
        title: 'Student Fee Assignments',
        url: '/app/finance/assignments',
        icon: UserCheck,
      },
      {
        id: 'adm_finance_config',
        title: 'Finance Configuration',
        url: '/app/finance/configuration',
        icon: ShieldCheck,
      },
      {
        id: 'adm_finance_scholarships',
        title: 'Scholarships & Concessions',
        url: '/app/finance/scholarships',
        icon: Award,
      },
      {
        id: 'adm_finance_receivables',
        title: 'Receivables & Collections',
        url: '/app/finance/receivables',
        icon: Coins,
      },
      {
        id: 'adm_finance_notifications',
        title: 'Finance Notifications',
        url: '/app/finance/notifications',
        icon: Bell,
      },
      {
        id: 'adm_finance_reconciliation',
        title: 'Finance Reconciliation',
        url: '/app/finance/reconciliation',
        icon: Scale,
      },
      {
        id: 'adm_finance_accounting',
        title: 'General Ledger & Accounting',
        url: '/app/finance/accounting',
        icon: BookOpen,
      },
      {
        id: 'adm_finance_reports',
        title: 'Finance Reports & Intelligence',
        url: '/app/finance/reports',
        icon: FileText,
      },
      {
        id: 'adm_finance_planning',
        title: 'Budgeting & Financial Planning',
        url: '/app/finance/planning',
        icon: TrendingUp,
      },
      {
        id: 'adm_finance_audit',
        title: 'Finance Audit & Compliance',
        url: '/app/finance/audit',
        icon: ShieldCheck,
      },
      {
        id: 'adm_finance_operations',
        title: 'Finance Operations & Insights',
        url: '/app/finance/operations',
        icon: Compass,
      },
    ],
  },
  {
    id: 'admin_system',
    title: 'SYSTEM & OPERATIONS',
    items: [
      { id: 'adm_bulk', title: 'Bulk Operations', url: '/app/admin/bulk', icon: Settings },
      { id: 'adm_import', title: 'Import History', url: '/app/import/history', icon: FileText },
      {
        id: 'adm_communication_group',
        title: 'Communication',
        icon: MessagesSquare,
        url: '/app/communication/feeds',
        items: [
          {
            id: 'adm_comm_feeds',
            title: 'Feeds & Announcements',
            url: '/app/communication/feeds',
            icon: MessagesSquare,
          },
          {
            id: 'adm_comm_escalation',
            title: 'Ticket Escalation Rules',
            url: '/app/communication/escalation',
            icon: ShieldCheck,
          },
        ],
      },
      {
        id: 'adm_helpdesk',
        title: 'Helpdesk Tickets',
        url: '/app/communication/helpdesk',
        icon: LifeBuoy,
      },
      { id: 'adm_settings', title: 'Settings', url: '/app/settings', icon: Settings },
    ],
  },
];

export const HR_NAVIGATION: NavigationGroup[] = [
  {
    id: 'hr_main',
    title: 'HR & PERSONNEL',
    contextLabel: 'HUMAN RESOURCES',
    items: [
      {
        id: 'hr_dashboard',
        title: 'HR Dashboard',
        url: '/app/people/staff',
        icon: LayoutDashboard,
      },
      {
        id: 'hr_people',
        title: 'People Directory',
        url: '/app/people',
        icon: Users,
      },
      {
        id: 'hr_staff',
        title: 'Staff Directory',
        url: '/app/people/staff',
        icon: UserRoundCog,
      },
      {
        id: 'hr_students',
        title: 'Students Directory',
        url: '/app/people/students',
        icon: GraduationCap,
      },
    ],
  },
  {
    id: 'hr_communication',
    title: 'COMMUNICATION & TICKETS',
    items: [
      {
        id: 'hr_comm_feeds',
        title: 'Feeds & Announcements',
        url: '/app/communication/feeds',
        icon: MessagesSquare,
      },
      {
        id: 'hr_helpdesk',
        title: 'Helpdesk Tickets',
        url: '/app/communication/helpdesk',
        icon: LifeBuoy,
      },
    ],
  },
  {
    id: 'hr_account',
    title: 'ACCOUNT',
    items: [
      {
        id: 'hr_profile',
        title: 'My Profile',
        url: '/app/profile',
        icon: User,
      },
      {
        id: 'hr_settings',
        title: 'Settings',
        url: '/app/settings',
        icon: Settings,
      },
    ],
  },
];

export const GENERAL_NAVIGATION: NavigationGroup[] = [
  {
    id: 'general_main',
    title: 'Workspace',
    contextLabel: 'EDUTRACK ERP',
    items: [
      { id: 'gen_dashboard', title: 'Dashboard', url: '/app/dashboard', icon: LayoutDashboard },
      {
        id: 'gen_communication_group',
        title: 'Communication',
        icon: MessageSquare,
        url: '/app/communication/feeds',
        items: [
          {
            id: 'gen_comm_feeds',
            title: 'Feeds & Announcements',
            url: '/app/communication/feeds',
            icon: MessageSquare,
          },
        ],
      },
      {
        id: 'gen_helpdesk',
        title: 'Helpdesk Tickets',
        url: '/app/communication/helpdesk',
        icon: LifeBuoy,
      },
      { id: 'gen_profile', title: 'My Profile', url: '/app/profile', icon: User },
      { id: 'gen_settings', title: 'Settings', url: '/app/settings', icon: Settings },
    ],
  },
];

export const SUPER_ADMIN_NAVIGATION: NavigationGroup[] = [
  {
    id: 'super_admin_overview',
    title: 'OVERVIEW',
    contextLabel: 'SYSTEM COMMAND',
    items: [
      {
        id: 'sa_dashboard',
        title: 'Enterprise Dashboard',
        url: '/app/super-admin/dashboard',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: 'super_admin_institutions',
    title: 'INSTITUTIONS & ACADEMICS',
    items: [
      {
        id: 'sa_organizations',
        title: 'Multi-Campus Directory',
        url: '/app/super-admin/organizations',
        icon: Building2,
      },
      {
        id: 'sa_academic_overview',
        title: 'Academic Oversight',
        url: '/app/super-admin/academic-overview',
        icon: GraduationCap,
      },
    ],
  },
  {
    id: 'super_admin_governance',
    title: 'SECURITY & SETTINGS',
    items: [
      {
        id: 'sa_audit_logs',
        title: 'Security & Audit Logs',
        url: '/app/super-admin/audit',
        icon: ShieldCheck,
      },
      {
        id: 'sa_settings',
        title: 'System Settings',
        url: '/app/super-admin/settings',
        icon: Settings,
      },
    ],
  },
];

export const STUDENT_NAVIGATION: NavigationGroup[] = [
  {
    id: 'student_workspace',
    title: 'STUDENT WORKSPACE',
    contextLabel: 'STUDENT PORTAL',
    items: [
      {
        id: 'stu_dashboard',
        title: 'Dashboard',
        url: '/app/student/dashboard',
        icon: LayoutDashboard,
      },
      {
        id: 'stu_classroom',
        title: 'Hybrid Classroom',
        url: '/app/student/classroom',
        icon: Layers,
      },
      {
        id: 'stu_learning_activities',
        title: 'Learning Activities',
        url: '/app/student/learning-activities',
        icon: ClipboardList,
      },
      {
        id: 'stu_ai_assistant',
        title: 'AI Study Assistant',
        url: '/app/student/ai-study-assistant',
        icon: Sparkles,
      },
    ],
  },
  {
    id: 'student_account',
    title: 'ACCOUNT',
    items: [
      {
        id: 'stu_profile',
        title: 'My Profile',
        url: '/app/profile',
        icon: User,
      },
    ],
  },
];

export const TEACHER_NAVIGATION: NavigationGroup[] = [
  {
    id: 'teacher_instruction',
    title: 'TEACHING WORKSPACE',
    contextLabel: 'TEACHING & LEARNING',
    items: [
      {
        id: 't_dashboard',
        title: 'Teacher Dashboard',
        url: '/app/teacher/dashboard',
        icon: LayoutDashboard,
      },
      {
        id: 't_classroom',
        title: 'Hybrid Classroom',
        url: '/app/teacher/classroom',
        icon: Layers,
      },
      {
        id: 't_learning_activities',
        title: 'Learning Activities',
        url: '/app/teacher/learning-activities',
        icon: ClipboardList,
      },
      {
        id: 't_ai_copilot',
        title: 'AI Teacher Copilot',
        url: '/app/teacher/ai-copilot',
        icon: Sparkles,
      },
    ],
  },
  {
    id: 'teacher_classroom_group',
    title: 'CLASSES & CURRICULUM',
    items: [
      {
        id: 't_classes',
        title: 'My Classes & Sections',
        url: '/app/teacher/classes',
        icon: Presentation,
      },
      {
        id: 't_timetable',
        title: 'My Schedule / Timetable',
        url: '/app/teacher/timetable',
        icon: CalendarDays,
      },
      {
        id: 't_subjects',
        title: 'My Subjects',
        url: '/app/teacher/subjects',
        icon: BookOpen,
      },
      {
        id: 't_curriculum',
        title: 'Curriculum & Syllabus',
        url: '/app/teacher/curriculum',
        icon: FileText,
      },
      {
        id: 't_lesson_plans',
        title: 'My Lesson Plans',
        url: '/app/teacher/lesson-plans',
        icon: NotebookPen,
      },
    ],
  },
  {
    id: 'teacher_resources_group',
    title: 'WORKLOAD & RESOURCES',
    items: [
      {
        id: 't_workload',
        title: 'Teaching Workload',
        url: '/app/teacher/workload',
        icon: BarChart3,
      },
      {
        id: 't_resources',
        title: 'Digital Resources',
        url: '/app/academic/resources',
        icon: FolderCheck,
      },
    ],
  },
];

export function getNavigationForUser(
  roles: string[] = [],
  isPostAdmission: boolean = false,
): NavigationGroup[] {
  const normalizedRoles = roles.map((r) => LandingResolver.normalizeRole(r)).filter(Boolean);

  // 1. Super Admin Priority
  if (normalizedRoles.includes('SUPERADMIN') || normalizedRoles.includes('SUPER_ADMIN')) {
    return SUPER_ADMIN_NAVIGATION;
  }

  // 2. Teacher Priority
  if (normalizedRoles.includes('TEACHER') || normalizedRoles.includes('FACULTY')) {
    return TEACHER_NAVIGATION;
  }

  // 3. Finance Priority
  if (
    normalizedRoles.includes('FINANCE') ||
    normalizedRoles.includes('FINANCE_OFFICER') ||
    normalizedRoles.includes('ACCOUNTANT') ||
    normalizedRoles.includes('FINANCE_MANAGER') ||
    normalizedRoles.includes('BURSAR')
  ) {
    return FINANCE_NAVIGATION;
  }

  // 4. Front Office Priority
  if (
    normalizedRoles.includes('FRONT_OFFICE') ||
    normalizedRoles.includes('FO') ||
    normalizedRoles.includes('RECEPTIONIST') ||
    normalizedRoles.includes('STAFF') ||
    normalizedRoles.includes('ADMISSION_OFFICER') ||
    normalizedRoles.includes('ADMISSIONS_OFFICER') ||
    normalizedRoles.includes('COUNSELLOR') ||
    normalizedRoles.includes('COUNSELOR') ||
    normalizedRoles.includes('FRONT_OFFICE_STAFF') ||
    normalizedRoles.includes('EXAM_CELL') ||
    normalizedRoles.includes('EXAM_CELL_ADMIN')
  ) {
    return FRONT_OFFICE_NAVIGATION;
  }

  // 5. Admin Priority
  if (
    normalizedRoles.includes('ADMIN') ||
    normalizedRoles.includes('ORG_ADMIN') ||
    normalizedRoles.includes('HOI') ||
    normalizedRoles.includes('PRINCIPAL') ||
    normalizedRoles.includes('HEAD_OF_INSTITUTE')
  ) {
    return ADMIN_NAVIGATION;
  }

  // 6. HR Persona Priority
  if (
    normalizedRoles.includes('HR') ||
    normalizedRoles.includes('HR_MANAGER') ||
    normalizedRoles.includes('HR_OFFICER') ||
    normalizedRoles.includes('TALENT') ||
    normalizedRoles.includes('PERSONNEL')
  ) {
    return HR_NAVIGATION;
  }

  // 7. Parent Priority
  if (normalizedRoles.includes('PARENT') || normalizedRoles.includes('GUARDIAN')) {
    if (isPostAdmission || normalizedRoles.includes('ENROLLED_PARENT')) {
      return POST_ADMISSION_PARENT_NAVIGATION;
    }
    return PARENT_NAVIGATION;
  }

  // 8. Student Priority
  if (normalizedRoles.includes('STUDENT')) {
    return STUDENT_NAVIGATION;
  }

  return GENERAL_NAVIGATION;
}

export interface FlatNavigationItem {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  icon?: any;
  category: string;
  parentTitle?: string;
}

export function filterNavigationTree(groups: NavigationGroup[], query: string): NavigationGroup[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return groups;

  const filterItems = (items: NavigationItem[]): NavigationItem[] => {
    return items
      .map((item) => {
        const itemMatches = item.title.toLowerCase().includes(trimmed);
        const children = item.items || item.children;
        const matchingChildren = children ? filterItems(children) : [];

        if (itemMatches) {
          return {
            ...item,
            items: matchingChildren.length > 0 ? matchingChildren : children,
          };
        }

        if (matchingChildren.length > 0) {
          return {
            ...item,
            items: matchingChildren,
          };
        }

        return null;
      })
      .filter(Boolean) as NavigationItem[];
  };

  return groups
    .map((group) => ({
      ...group,
      items: filterItems(group.items),
    }))
    .filter((group) => group.items.length > 0);
}

export function searchNavigationItems(
  groups: NavigationGroup[],
  query: string,
): FlatNavigationItem[] {
  const trimmed = query.trim().toLowerCase();
  const flatItems: FlatNavigationItem[] = [];

  const traverse = (item: NavigationItem, category: string, parentTitle?: string) => {
    if (item.url && item.url !== '#') {
      flatItems.push({
        id: item.id,
        title: item.title,
        subtitle: parentTitle ? `${parentTitle} • ${category}` : category,
        url: item.url,
        icon: item.icon,
        category,
        parentTitle,
      });
    }

    const children = item.items || item.children;
    if (children && children.length > 0) {
      children.forEach((child) => traverse(child, category, item.title));
    }
  };

  groups.forEach((group) => {
    group.items.forEach((item) => traverse(item, group.title));
  });

  const seen = new Set<string>();
  const uniqueItems = flatItems.filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });

  if (!trimmed) {
    return uniqueItems;
  }

  return uniqueItems.filter(
    (item) =>
      item.title.toLowerCase().includes(trimmed) ||
      item.subtitle.toLowerCase().includes(trimmed) ||
      item.category.toLowerCase().includes(trimmed) ||
      item.parentTitle?.toLowerCase().includes(trimmed) ||
      item.url.toLowerCase().includes(trimmed),
  );
}
