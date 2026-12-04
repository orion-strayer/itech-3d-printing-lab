import {
  IconBook,
  IconCalendarEvent,
  IconDots,
  IconHome,
  IconListCheck,
  IconPackage,
  IconPrinter,
  IconQuestionMark,
  IconSpeakerphone,
  type Icon,
} from '@tabler/icons-react'

export type NavItem = { to: string; label: string; icon: Icon }

/** Bottom tab bar on phones; top of the sidebar on laptops. See context/navigation.md. */
export const primaryNav: NavItem[] = [
  { to: '/', label: 'Home', icon: IconHome },
  { to: '/printers', label: 'Printers', icon: IconPrinter },
  { to: '/book', label: 'Book', icon: IconCalendarEvent },
  { to: '/learn', label: 'Learn', icon: IconBook },
]

/** Listed on the More page on phones; below the primary items in the sidebar on laptops. */
export const secondaryNav: NavItem[] = [
  { to: '/announcements', label: 'Announcements', icon: IconSpeakerphone },
  { to: '/faq', label: 'FAQ & lab rules', icon: IconQuestionMark },
  { to: '/wishlist', label: 'Order wishlist', icon: IconListCheck },
  { to: '/inventory', label: 'Inventory', icon: IconPackage },
]

export const moreNav: NavItem = { to: '/more', label: 'More', icon: IconDots }
