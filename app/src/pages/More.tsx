import { Anchor, NavLink, Stack, Title } from '@mantine/core'
import { IconChevronRight } from '@tabler/icons-react'
import { Link } from 'react-router'
import { InstallCard } from '../components/InstallCard'
import { secondaryNav } from '../nav'

export function More() {
  return (
    <Stack gap="xs" maw={640}>
      <Title order={2}>More</Title>
      <InstallCard />
      {secondaryNav.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            component={Link}
            to={item.to}
            label={item.label}
            leftSection={<Icon size={22} stroke={1.6} />}
            rightSection={<IconChevronRight size={16} />}
          />
        )
      })}
      <Anchor component={Link} to="/privacy" size="sm" c="dimmed" mt="md" px="sm">
        Privacy
      </Anchor>
    </Stack>
  )
}
