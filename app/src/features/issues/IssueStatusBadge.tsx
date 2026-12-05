import { Badge, type BadgeProps } from '@mantine/core'
import { IconAlertCircle, IconCircleCheck } from '@tabler/icons-react'
import type { IssueStatus } from './api'

export function IssueStatusBadge({ status, ...props }: { status: IssueStatus } & BadgeProps) {
  const open = status === 'open'
  const Icon = open ? IconAlertCircle : IconCircleCheck
  return (
    <Badge
      color={open ? 'orange' : 'green'}
      variant="light"
      leftSection={<Icon size={14} stroke={1.8} />}
      style={{ flexShrink: 0 }}
      {...props}
    >
      {open ? 'Open' : 'Resolved'}
    </Badge>
  )
}
