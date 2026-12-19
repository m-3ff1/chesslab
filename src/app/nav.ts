import { LayoutGrid, Swords, Microscope, Library, ClipboardCheck, GitBranch, BookMarked, Puzzle, Target, Crown, NotebookPen, LineChart, GraduationCap, Settings, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}
export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { label: null, items: [{ to: '/', label: 'Today', icon: LayoutGrid }] },
  {
    label: 'Play and analyse',
    items: [
      { to: '/play', label: 'Play', icon: Swords },
      { to: '/analysis', label: 'Analysis', icon: Microscope },
    ],
  },
  {
    label: 'Your games',
    items: [
      { to: '/library', label: 'Library', icon: Library },
      { to: '/review', label: 'Game review', icon: ClipboardCheck },
      { to: '/explorer', label: 'Opening explorer', icon: GitBranch },
    ],
  },
  {
    label: 'Train',
    items: [
      { to: '/training', label: 'Training plan', icon: Target },
      { to: '/puzzles', label: 'Puzzles', icon: Puzzle },
      { to: '/repertoire', label: 'Repertoire', icon: BookMarked },
      { to: '/endgames', label: 'Endgames', icon: Crown },
    ],
  },
  {
    label: 'Learn',
    items: [
      { to: '/studies', label: 'Studies', icon: NotebookPen },
      { to: '/academy', label: 'Academy', icon: GraduationCap },
    ],
  },
  {
    label: 'You',
    items: [
      { to: '/performance', label: 'Performance', icon: LineChart },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const MOBILE_TABS = ['/', '/play', '/analysis', '/puzzles', '/training'];
