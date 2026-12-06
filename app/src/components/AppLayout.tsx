import { ActionIcon, Anchor, AppShell, Box, Group, NavLink, Text, UnstyledButton, Image, Divider } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { IconSearch } from '@tabler/icons-react'
import { NavLink as RouterNavLink, Outlet, useLocation } from 'react-router'
import { FeedbackButton } from '../features/feedback/FeedbackButton'
import { AccountMenu, AuthErrorAlert } from './AccountMenu'
import { UpdatePrompt } from './UpdatePrompt'
import { moreNav, primaryNav, secondaryNav, type NavItem } from '../nav'
import classes from './AppLayout.module.css'

function isActive(pathname: string, to: string) {
  // Issues belong to a printer, so keep the Printers tab lit on issue pages.
  if (to === '/printers' && pathname.startsWith('/issues/')) return true
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`)
}

function SidebarLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const Icon = item.icon
  return (
    <NavLink
      component={RouterNavLink}
      to={item.to}
      label={item.label}
      leftSection={<Icon size={20} stroke={1.6} />}
      active={isActive(pathname, item.to)}
    />
  )
}

export function AppLayout() {
  const { pathname } = useLocation()
  const isMobile = useMediaQuery('(max-width: 48em)', true)
  const onMorePage =
    pathname === moreNav.to || secondaryNav.some((item) => isActive(pathname, item.to))

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: true } }}
      footer={{ height: 64, collapsed: !isMobile }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
            <Image src="/icons/logo.svg" alt="" w={32} h={32} />
            <Text fw={500} truncate>
              ITECH 3D Printing Lab
            </Text>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <ActionIcon
              component={RouterNavLink}
              to="/search"
              variant={pathname === '/search' ? 'light' : 'subtle'}
              color={pathname === '/search' ? undefined : 'gray'}
              size={44}
              aria-label="Search the log"
            >
              <IconSearch size={22} stroke={1.6} />
            </ActionIcon>
            <AccountMenu />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        {primaryNav.map((item) => (
          <SidebarLink key={item.to} item={item} pathname={pathname} />
        ))}
        <Divider my="xs" />
        {secondaryNav.map((item) => (
          <SidebarLink key={item.to} item={item} pathname={pathname} />
        ))}
        <Anchor component={RouterNavLink} to="/privacy" size="sm" c="dimmed" mt="auto" p="sm">
          Privacy
        </Anchor>
      </AppShell.Navbar>

      <AppShell.Main>
        <AuthErrorAlert />
        <Outlet />
        {/* Room to scroll the last item out from under the feedback button. */}
        <Box h={64} />
        <FeedbackButton />
        <UpdatePrompt />
      </AppShell.Main>

      <AppShell.Footer className={classes.tabBar}>
        {[...primaryNav, moreNav].map((item) => {
          const Icon = item.icon
          const active = item === moreNav ? onMorePage : isActive(pathname, item.to)
          return (
            <UnstyledButton
              key={item.to}
              component={RouterNavLink}
              to={item.to}
              className={classes.tab}
              data-active={active || undefined}
            >
              <Icon size={24} stroke={1.6} />
              <span>{item.label}</span>
            </UnstyledButton>
          )
        })}
      </AppShell.Footer>
    </AppShell>
  )
}
